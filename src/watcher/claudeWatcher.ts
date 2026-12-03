/**
 * Plugin Vite que lê o estado do time direto das fontes locais do Claude Code
 * e empurra snapshots pelo WebSocket.
 *
 * Três fontes, todas em ~/.claude:
 *   1. `claude agents --json --all`                          → sessões vivas
 *   2. projects/<slug>/<sessionId>/subagents/*.meta.json      → papel de cada especialista
 *      + o .jsonl irmão                                      → o que ele está fazendo agora
 *   3. tasks/<sessionId>/*.json, ou o TodoWrite do transcript → lista de tarefas (tarefas.ts)
 *
 * E o consumo de tokens de todas as transcrições, num índice incremental (uso.ts),
 * que vai numa mensagem própria, `USO`.
 */
import type { Plugin, ViteDevServer } from 'vite'
import { WebSocketServer, WebSocket } from 'ws'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import readline from 'node:readline'
import type { OfficeAgent, OfficeState, OfficeService, AgentStatus, EntradaTranscript, AcaoAgente } from '../types/state'
import { classificar, departamentosDo, publico, type DepartamentoConfig } from './departamentos'
import { acharLogo, TIPOS_IMAGEM } from './logo'
import { lerTarefas } from './tarefas'
import { iniciarIndiceUso, resumoUso } from './uso'
import { describeTool, type UsoFerramenta } from './ferramentas'
import {
  MAX_POR_AGENTE, acoesDoTranscript, agregarArquivos, arquivosAtivos, encerrarVolta, iniciarVolta, juntarAcoes,
  type FonteAcoes,
} from './acoes'

const CLAUDE_HOME = path.join(os.homedir(), '.claude')
const POLL_MS = 1500
/** Transcript tocado há menos que isso = especialista trabalhando agora. */
const ACTIVE_MS = 25_000
/** Só lemos o fim do transcript — eles passam de 800KB. */
const TAIL_BYTES = 64 * 1024

/** Papéis fixos do time, na ordem em que sentam no escritório. */
const ROLES: { role: string; name: string; gender: 'male' | 'female' }[] = [
  { role: 'orquestrador', name: 'Orquestrador', gender: 'male' },
  { role: 'arquiteto', name: 'Arquiteto', gender: 'female' },
  { role: 'dev', name: 'Dev', gender: 'male' },
  { role: 'qa', name: 'QA', gender: 'female' },
]

// ---------------------------------------------------------------- utilidades

/** Lê só o fim do arquivo e devolve as linhas JSON completas. */
async function tailJsonl(file: string): Promise<any[]> {
  let fd: fsp.FileHandle | undefined
  try {
    const stat = await fsp.stat(file)
    fd = await fsp.open(file, 'r')
    const start = Math.max(0, stat.size - TAIL_BYTES)
    const len = stat.size - start
    const buf = Buffer.alloc(len)
    await fd.read(buf, 0, len, start)
    let text = buf.toString('utf8')
    // Se cortamos no meio de uma linha, descarta o pedaço inicial quebrado.
    if (start > 0) text = text.slice(text.indexOf('\n') + 1)
    return text
      .split('\n')
      .filter(Boolean)
      .map((l) => { try { return JSON.parse(l) } catch { return null } })
      .filter(Boolean)
  } catch {
    return []
  } finally {
    await fd?.close().catch(() => {})
  }
}

/** Última chamada de ferramenta encontrada no transcript. */
function lastToolUse(lines: any[]): (UsoFerramenta & { at: string }) | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const j = lines[i]
    if (j?.type !== 'assistant') continue
    const content = j.message?.content
    if (!Array.isArray(content)) continue
    for (let k = content.length - 1; k >= 0; k--) {
      const c = content[k]
      if (c?.type === 'tool_use') return { ...describeTool(c.name, c.input), at: j.timestamp }
    }
  }
  return null
}

/** Terminou = a última fala do agente foi texto, sem chamar mais ferramenta. */
function endedWithText(lines: any[]): boolean {
  for (let i = lines.length - 1; i >= 0; i--) {
    const j = lines[i]
    if (j?.type !== 'assistant') continue
    const content = j.message?.content
    if (!Array.isArray(content)) continue
    const hasTool = content.some((c: any) => c?.type === 'tool_use')
    const hasText = content.some((c: any) => c?.type === 'text' && c.text?.trim())
    return !hasTool && hasText
  }
  return false
}

// ------------------------------------------------------------------- leitura

/** Acha o diretório de projeto que contém o transcript desta sessão. */
async function findProjectDir(sessionId: string): Promise<string | null> {
  const root = path.join(CLAUDE_HOME, 'projects')
  let entries: string[]
  try { entries = await fsp.readdir(root) } catch { return null }
  for (const e of entries) {
    const dir = path.join(root, e)
    if (fs.existsSync(path.join(dir, `${sessionId}.jsonl`))) return dir
  }
  return null
}

interface Subagentes {
  /** papel → o especialista mais recente daquele papel, com as ações de todas as vezes que foi chamado. */
  agentes: Map<string, OfficeAgent>
  /** As ações de cada transcrição de subagent — a origem do mapa de arquivos. */
  fontes: FonteAcoes[]
}

/** Lê os subagents desta sessão: papel, o que faz agora, há quanto tempo e o que já fez. */
async function readSubagents(
  projDir: string,
  sessionId: string,
  cwd: string,
  departamentoDe: (alvo?: string) => string | null,
): Promise<Subagentes> {
  const out = new Map<string, OfficeAgent>()
  const fontes: FonteAcoes[] = []
  const acoesPorPapel = new Map<string, AcaoAgente[][]>()
  const idsPorPapel = new Map<string, string[]>()
  const dir = path.join(projDir, sessionId, 'subagents')
  let files: string[]
  try { files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.meta.json')) } catch { return { agentes: out, fontes } }

  for (const metaFile of files) {
    let meta: any
    try { meta = JSON.parse(await fsp.readFile(path.join(dir, metaFile), 'utf8')) } catch { continue }

    const role = String(meta.agentType || '').toLowerCase()
    const jsonl = path.join(dir, metaFile.replace('.meta.json', '.jsonl'))

    let mtime = 0
    try { mtime = (await fsp.stat(jsonl)).mtimeMs } catch { continue }

    const lines = await tailJsonl(jsonl)
    const last = lastToolUse(lines)
    const fresh = Date.now() - mtime < ACTIVE_MS

    // As ações contam mesmo quando esta não é a chamada mais recente do papel.
    const acoes = acoesDoTranscript(jsonl, lines, cwd, departamentoDe)
    const agentId = metaFile.replace('agent-', '').replace('.meta.json', '')
    fontes.push({ agente: role, acoes })
    acoesPorPapel.set(role, [...(acoesPorPapel.get(role) ?? []), acoes])
    idsPorPapel.set(role, [...(idsPorPapel.get(role) ?? []), agentId])

    let status: AgentStatus = 'idle'
    if (fresh) status = 'working'
    else if (endedWithText(lines)) status = 'done'

    const prev = out.get(role)
    // Mesmo papel disparado mais de uma vez na demanda: fica o mais recente.
    if (prev && (prev.since ?? '') > new Date(mtime).toISOString()) continue

    out.set(role, {
      id: role,
      role,
      name: role,
      status,
      desk: { col: 1, row: 1 },
      tool: last?.tool,
      detail: last?.detail,
      acao: last?.acao,
      departamento: departamentoDe(last?.alvo),
      since: last?.at ?? new Date(mtime).toISOString(),
      description: meta.description,
      agentId,
    })
  }
  const agentes = new Map([...out].map(([role, a]) => [role, {
    ...a, acoes: juntarAcoes(acoesPorPapel.get(role) ?? []), agentIds: idsPorPapel.get(role) ?? [],
  }]))
  return { agentes, fontes }
}


// ------------------------------------------------------------------ serviços

const REGISTRO = path.join(CLAUDE_HOME, 'projetos.json')
/**
 * Rota que entrega o logo de um projeto — o navegador não lê o disco. A chave é o
 * projeto do registro, ou `~<sessão>` para o logo achado sozinho na pasta da sessão.
 */
const ROTA_LOGO = '/projeto-logo/'
const PREFIXO_SESSAO = '~'

function expandirTil(p: string): string {
  return p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p
}

/** O registro como objeto; qualquer outra coisa (arquivo ausente, `null`, lista) vira vazio. */
async function lerRegistro(): Promise<Record<string, any>> {
  try {
    const j = JSON.parse(await fsp.readFile(REGISTRO, 'utf8'))
    return j && typeof j === 'object' && !Array.isArray(j) ? j : {}
  } catch {
    return {}
  }
}

/**
 * Arquivo do logo de um projeto, se o registro tiver um.
 * Só sai daqui o que a pessoa listou em projetos.json: a requisição escolhe o
 * projeto, nunca o caminho.
 */
function caminhoDoLogo(registro: Record<string, any>, chave: string): string | null {
  if (chave.startsWith('_') || !Object.hasOwn(registro, chave)) return null
  const logo = registro[chave]?.logo
  if (typeof logo !== 'string') return null
  const arquivo = expandirTil(logo)
  return TIPOS_IMAGEM[path.extname(arquivo).toLowerCase()] && fs.existsSync(arquivo) ? arquivo : null
}

/** URL de um arquivo de logo com a data dele: trocar a imagem muda a URL e fura o cache. */
async function versionar(chave: string, arquivo: string | null): Promise<string | null> {
  if (!arquivo) return null
  try {
    const { mtimeMs } = await fsp.stat(arquivo)
    return `${ROTA_LOGO}${encodeURIComponent(chave)}?v=${Math.round(mtimeMs)}`
  } catch {
    return null
  }
}

function urlDoLogo(registro: Record<string, any>, chave: string): Promise<string | null> {
  return versionar(chave, caminhoDoLogo(registro, chave))
}

/** Logo achado na pasta de uma sessão viva — a requisição escolhe a sessão, nunca o caminho. */
async function logoDaSessao(sessionId: string): Promise<string | null> {
  const sessao = (await lerSessoes()).find((s) => s.sessionId === sessionId)
  return typeof sessao?.cwd === 'string' ? acharLogo(sessao.cwd) : null
}

/** Porta escutando em localhost? */
function portaNoAr(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: '127.0.0.1' })
    const fim = (ok: boolean) => { sock.destroy(); resolve(ok) }
    sock.setTimeout(600)
    sock.once('connect', () => fim(true))
    sock.once('error', () => fim(false))
    sock.once('timeout', () => fim(false))
  })
}

interface Projeto {
  servicos: OfficeService[]
  logo: string | null
  departamentos: DepartamentoConfig[]
  ideias: string[]
}

/** Só as strings não vazias de uma lista do registro. */
function textos(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : []
}

/** Acha o projeto do registro que contém este cwd: portas, logo, departamentos e ideias do CEO. */
async function lerProjeto(registro: Record<string, any>, cwd: string): Promise<Projeto> {
  for (const [chave, proj] of Object.entries<any>(registro)) {
    if (chave.startsWith('_') || !Array.isArray(proj?.servicos)) continue
    const pertence = proj.servicos.some((sv: any) => typeof sv?.dir === 'string' && expandirTil(sv.dir) === cwd)
    if (!pertence) continue
    const servicos = await Promise.all(
      proj.servicos
        .filter((sv: any) => typeof sv.porta === 'number')
        .map(async (sv: any) => ({ label: sv.label, port: sv.porta, up: await portaNoAr(sv.porta) })),
    )
    return {
      servicos,
      logo: await urlDoLogo(registro, chave),
      departamentos: departamentosDo(proj),
      ideias: textos(proj.ideias),
    }
  }
  return { servicos: [], logo: null, departamentos: departamentosDo(null), ideias: [] }
}


/**
 * Sessões vivas, lidas de ~/.claude/sessions.
 *
 * Antes isto rodava `claude agents --json` a cada 1,5s. Cada chamada dispara o
 * binário do Claude Code (centenas de MB) e o servidor ficava tão ocupado que
 * as imagens do escritório demoravam a ser servidas — a sala aparecia preta por
 * dezenas de segundos. Os mesmos dados estão nos arquivos de sessão, de graça.
 */
async function lerSessoes(): Promise<any[]> {
  const dir = path.join(CLAUDE_HOME, 'sessions')
  let arquivos: string[]
  try { arquivos = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')) } catch { return [] }

  const vivas: any[] = []
  for (const f of arquivos) {
    let j: any
    try { j = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8')) } catch { continue }
    if (!j?.sessionId || !j?.pid) continue
    // Processo morto deixa o arquivo para trás; o sinal 0 só testa a existência.
    try { process.kill(j.pid, 0) } catch { continue }
    vivas.push(j)
  }
  return vivas
}

// ------------------------------------------------------------------ snapshot

async function buildSnapshot(): Promise<OfficeState[]> {
  iniciarVolta()
  const live = await lerSessoes()
  const states: OfficeState[] = []
  const registro = await lerRegistro()
  const nomeCeo = textos([registro._ceo?.nome])[0]?.trim() ?? 'CEO'

  for (const s of live) {
    const projeto = await lerProjeto(registro, s.cwd || '')
    const departamentoDe = (alvo?: string) => classificar(alvo, s.cwd || '', projeto.departamentos)
    const projDir = await findProjectDir(s.sessionId)
    const mainFile = projDir ? path.join(projDir, `${s.sessionId}.jsonl`) : null

    let branch: string | null = null
    let mainTool: ReturnType<typeof lastToolUse> = null
    let mainFresh = false
    let lines: any[] = []
    let acoesPrincipais: AcaoAgente[] = []
    if (mainFile) {
      lines = await tailJsonl(mainFile)
      const b = lines.findLast((l: any) => l.gitBranch)?.gitBranch
      branch = b && b !== 'HEAD' ? b : null
      mainTool = lastToolUse(lines)
      acoesPrincipais = acoesDoTranscript(mainFile, lines, s.cwd || '', departamentoDe)
      try { mainFresh = Date.now() - (await fsp.stat(mainFile)).mtimeMs < ACTIVE_MS } catch {}
    }

    const lidos: Subagentes = projDir
      ? await readSubagents(projDir, s.sessionId, s.cwd || '', departamentoDe)
      : { agentes: new Map(), fontes: [] }
    const subs = lidos.agentes

    // Sessão headless (as do painel) NÃO escreve `status` no arquivo de sessão —
    // só as interativas escrevem. Confiar nesse campo deixava o Orquestrador
    // eternamente "aguardando" enquanto ele trabalhava. O sinal honesto é o
    // transcript ter sido tocado agora há pouco.
    const busy = mainFresh || s.status === 'busy' || s.state === 'running'

    const agents: OfficeAgent[] = ROLES.map((r, i) => {
      const desk = { col: (i % 2) + 1, row: Math.floor(i / 2) + 1 }
      if (r.role === 'orquestrador') {
        return {
          id: r.role, role: r.role, name: r.name, gender: r.gender, desk,
          status: (mainFresh ? 'working' : busy ? 'checkpoint' : 'idle') as AgentStatus,
          tool: mainTool?.tool, detail: mainTool?.detail, since: mainTool?.at,
          acao: mainTool?.acao, departamento: departamentoDe(mainTool?.alvo),
          acoes: acoesPrincipais.slice(-MAX_POR_AGENTE),
        }
      }
      const found = subs.get(r.role)
      return found
        ? { ...found, name: r.name, gender: r.gender, desk }
        : { id: r.role, role: r.role, name: r.name, gender: r.gender, desk, status: 'idle' as AgentStatus, acoes: [] }
    })

    // Especialistas fora do time padrão (Explore, general-purpose...) entram depois.
    let extra = ROLES.length
    for (const [role, a] of subs) {
      if (ROLES.some((r) => r.role === role)) continue
      agents.push({
        ...a,
        name: role.charAt(0).toUpperCase() + role.slice(1),
        gender: extra % 2 === 0 ? 'male' : 'female',
        desk: { col: (extra % 2) + 1, row: Math.floor(extra / 2) + 1 },
      })
      extra++
    }

    const { tarefas, desde } = await lerTarefas(s.sessionId, lines)

    states.push({
      sessionId: s.sessionId,
      project: path.basename(s.cwd || ''),
      cwd: s.cwd || '',
      branch,
      status: busy ? 'running' : 'idle',
      agents,
      tasks: tarefas,
      tarefasDesde: desde,
      services: projeto.servicos,
      // Sem logo no registro, vale o que estiver na pasta do projeto.
      logo: projeto.logo ?? await versionar(PREFIXO_SESSAO + s.sessionId, await acharLogo(s.cwd || '')),
      departamentos: projeto.departamentos.map(publico),
      ceo: { nome: nomeCeo, ideias: projeto.ideias },
      arquivos: agregarArquivos([{ agente: 'orquestrador', acoes: acoesPrincipais }, ...lidos.fontes]),
      ativos: arquivosAtivos(agents),
      updatedAt: new Date().toISOString(),
    })
  }
  encerrarVolta()
  return states
}


// ---------------------------------------------------------------- transcript

/**
 * Lê o transcript inteiro guardando apenas as linhas do próprio agente.
 *
 * O `tailJsonl` não serve aqui: ele pega os últimos 64KB, e um único
 * `tool_result` de um arquivo Java grande ocupa essa janela sozinho — a lista
 * encolhia para duas ou três entradas conforme o especialista lia arquivos.
 * O resultado é memorizado por mtime, porque o painel repete a leitura a cada 2s.
 */
const cacheTranscript = new Map<string, { mtime: number; linhas: any[] }>()

async function lerLinhasDoAgente(arquivo: string): Promise<any[]> {
  let mtime = 0
  try { mtime = (await fsp.stat(arquivo)).mtimeMs } catch { return [] }

  const cache = cacheTranscript.get(arquivo)
  if (cache?.mtime === mtime) return cache.linhas

  const linhas: any[] = []
  const rl = readline.createInterface({
    input: fs.createReadStream(arquivo, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  })
  let i = 0
  for await (const l of rl) {
    const idx = i++
    if (!l) continue
    // Só interessam a primeira linha (o prompt delegado) e as falas do agente.
    // O teste de substring evita gastar JSON.parse nos tool_result gigantes.
    if (idx !== 0 && !l.includes('"type":"assistant"')) continue
    let j: any
    try { j = JSON.parse(l) } catch { continue }
    if (idx === 0 || j.type === 'assistant') linhas.push(j)
  }

  cacheTranscript.set(arquivo, { mtime, linhas })
  return linhas
}



/** Transcript completo de um especialista, para o painel que abre no clique. */
async function lerTranscript(agentId: string): Promise<EntradaTranscript[]> {
  const root = path.join(CLAUDE_HOME, 'projects')
  let alvo: string | null = null
  let dirs: string[]
  try { dirs = await fsp.readdir(root) } catch { return [] }

  busca: for (const d of dirs) {
    const projDir = path.join(root, d)
    let sessoes: string[]
    try { sessoes = await fsp.readdir(projDir) } catch { continue }
    for (const sid of sessoes) {
      const f = path.join(projDir, sid, 'subagents', `agent-${agentId}.jsonl`)
      if (fs.existsSync(f)) { alvo = f; break busca }
    }
  }
  if (!alvo) return []

  const linhas = await lerLinhasDoAgente(alvo)
  const saida: EntradaTranscript[] = []

  // A primeira linha do arquivo é o prompt que o orquestrador delegou.
  const primeira = linhas[0]
  if (primeira?.type === 'user') {
    const c = primeira.message?.content
    const txt = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x: any) => x.text ?? '').join('') : ''
    if (txt) saida.push({ tipo: 'prompt', texto: txt, at: primeira.timestamp })
  }

  for (const j of linhas) {
    if (j.type !== 'assistant') continue
    for (const c of j.message?.content ?? []) {
      if (c.type === 'thinking' && c.thinking) {
        saida.push({ tipo: 'pensando', texto: c.thinking, at: j.timestamp })
      } else if (c.type === 'text' && c.text?.trim()) {
        saida.push({ tipo: 'texto', texto: c.text, at: j.timestamp })
      } else if (c.type === 'tool_use') {
        const { tool, detail } = describeTool(c.name, c.input)
        saida.push({
          tipo: 'ferramenta',
          texto: tool,
          detalhe: detail || JSON.stringify(c.input ?? {}).slice(0, 300),
          at: j.timestamp,
        })
      }
    }
  }
  return saida.slice(-400)
}

// -------------------------------------------------------------- plugin Vite

export function claudeWatcher(): Plugin {
  let wss: WebSocketServer | undefined
  let timer: NodeJS.Timeout | undefined
  let lastJson = ''
  /** Sessões do último snapshot — o consumo delas vai no `USO`. */
  let idsVivos: string[] = []

  return {
    name: 'claude-watcher',
    configureServer(server: ViteDevServer) {
      wss = new WebSocketServer({ noServer: true })

      server.middlewares.use(ROTA_LOGO, async (req, res) => {
        const naoAchou = () => {
          res.statusCode = 404
          res.end()
        }
        try {
          const chave = decodeURIComponent((req.url ?? '').slice(1).split('?')[0])
          const arquivo = chave.startsWith(PREFIXO_SESSAO)
            ? await logoDaSessao(chave.slice(PREFIXO_SESSAO.length))
            : caminhoDoLogo(await lerRegistro(), chave)
          if (!arquivo) return naoAchou()
          res.setHeader('Content-Type', TIPOS_IMAGEM[path.extname(arquivo).toLowerCase()])
          res.setHeader('Cache-Control', 'no-cache')
          const leitura = fs.createReadStream(arquivo)
          leitura.on('error', () => (res.headersSent ? res.destroy() : naoAchou()))
          res.on('close', () => leitura.destroy())
          leitura.pipe(res)
        } catch {
          naoAchou() // URL com escape inválido
        }
      })

      server.httpServer?.on('upgrade', (req, socket, head) => {
        if (!req.url?.startsWith('/ws')) return
        wss!.handleUpgrade(req, socket as any, head, (ws) => wss!.emit('connection', ws, req))
      })

      const broadcast = (payload: string) => {
        for (const c of wss!.clients) {
          if (c.readyState === WebSocket.OPEN) c.send(payload)
        }
      }

      const mensagemUso = () => JSON.stringify({ type: 'USO', uso: resumoUso(idsVivos) })

      wss.on('connection', (ws) => {
        if (lastJson) ws.send(lastJson)
        ws.send(mensagemUso())

        ws.on('message', async (raw) => {
          let msg: any
          try { msg = JSON.parse(String(raw)) } catch { return }
          if (msg.type === 'TRANSCRIPT') {
            const entradas = await lerTranscript(String(msg.agentId))
            ws.send(JSON.stringify({ type: 'TRANSCRIPT', agentId: msg.agentId, entradas }))
          }
        })
      })

      // Uma volta lenta (porta de serviço fora do ar espera 600 ms) não pode encavalar com
      // a próxima: as duas dividem a memória de ações e uma apagaria o que a outra lê.
      let emVolta = false
      const tick = async () => {
        if (emVolta) return
        emVolta = true
        try {
          const sessions = await buildSnapshot()
          const json = JSON.stringify({ type: 'SNAPSHOT', sessions })
          if (json !== lastJson) { lastJson = json; broadcast(json) }
          // Sessão nova ou encerrada: o consumo dela entra (ou sai) já, sem esperar o índice.
          const ids = sessions.map((s) => s.sessionId)
          if (ids.join() !== idsVivos.join()) { idsVivos = ids; broadcast(mensagemUso()) }
        } catch (e) {
          server.config.logger.warn(`[agent-office] falha ao ler estado: ${e}`)
        } finally {
          emVolta = false
        }
      }

      tick()
      timer = setInterval(tick, POLL_MS)
      const pararUso = iniciarIndiceUso(
        () => broadcast(mensagemUso()),
        (e) => server.config.logger.warn(`[agent-office] falha ao indexar o consumo: ${e}`),
      )
      server.httpServer?.on('close', () => { clearInterval(timer); pararUso(); wss?.close() })
    },
  }
}
