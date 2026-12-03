/**
 * Índice do consumo de tokens, lido das transcrições em ~/.claude/projects.
 *
 * São quase 2 GB de .jsonl: ler tudo a cada volta travaria o servidor. O índice é
 * incremental — guarda, por arquivo, até onde já leu, o mtime e o tamanho, e em
 * cada volta lê só os bytes novos. Dentro do pedaço lido, só a linha que contém
 * `"usage"` chega ao JSON.parse.
 *
 * Do que foi lido ficam só agregados: por sessão, por modelo e dia, e os tokens de
 * cada minuto das últimas 24 h (para os blocos de 5 h e a série por minuto).
 */
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import type { Dirent } from 'node:fs'
import type { ResumoSessaoUso, TokensUso, UsoState } from '../types/state'
// Com extensão: o Node 24 importa este arquivo direto (sem Vite) no teste do índice.
import {
  DIA_MS, HORA_MS, JANELA_MODELOS_DIAS, MINUTO_MS, blocoAtual, diaDe, excedente, iso, maior,
  nomeProjeto, numero, rankingModelos, serieMinutos, somarEm, totalDe, type Contagem,
} from './usoCalculo.ts'

const RAIZ = path.join(os.homedir(), '.claude', 'projects')
/** Arquivo sem escrita há mais que isso fica fora do índice. */
const IDADE_MAX_ARQUIVO_MS = 30 * DIA_MS
/**
 * Minutos guardados. A cadeia de blocos de 5 h depende de onde o primeiro bloco
 * começou; em 24 h quase sempre há um intervalo ocioso de 5 h que a acerta.
 */
const RETENCAO_MINUTOS_MS = 24 * HORA_MS
const HISTORICO_MAX = 20
const PEDACO_BYTES = 4 * 1024 * 1024
/** De quanto em quanto tempo a primeira varredura avisa o progresso. */
const AVISO_PROGRESSO_MS = 2000
export const INTERVALO_INDICE_MS = 30_000

const MARCA_USO = Buffer.from('"usage"')
const MARCA_ASSISTENTE = Buffer.from('"type":"assistant"')
const NOVA_LINHA = 0x0a

interface Origem {
  arquivo: string
  /** Sessão de quem o arquivo é — vale quando a linha não traz `sessionId`. */
  sessao: string
  /** Transcrição principal (não é de subagent). */
  principal: boolean
  /** agentId do subagent (o nome do arquivo sem `agent-` e `.jsonl`); null na principal. */
  agente: string | null
}

interface EstadoArquivo { offset: number; mtime: number; tamanho: number }

interface Sessao {
  projeto: string
  projetoDoPrincipal: boolean
  inicio: number
  fim: number
  tokens: TokensUso
  mensagens: number
  porModelo: Map<string, number>
  /** Tokens da transcrição principal. */
  doPrincipal: number
  /** agentId → tokens do subagent. */
  porAgente: Map<string, number>
}

export interface Relatorio { ms: number; arquivos: number; bytes: number; sessoes: number }

// ------------------------------------------------------------- estado do índice

const arquivos = new Map<string, EstadoArquivo>()
/**
 * Maior consumo já visto de cada par `message.id|requestId`. A mesma mensagem se
 * repete em várias linhas, e nos subagents as primeiras trazem `output_tokens`
 * parcial: o par conta uma vez só, com o maior valor, somando apenas a diferença.
 */
const vistos = new Map<string, TokensUso>()
const sessoes = new Map<string, Sessao>()
/** modelo → início do dia (UTC, ms) → contagem. */
const porModeloDia = new Map<string, Map<number, Contagem>>()
/** início do minuto (ms) → contagem. */
const porMinuto = new Map<number, Contagem>()
let pronto = false
let progresso = { lidos: 0, total: 0 }
let atualizadoEm = 0
let limiteMinutos = 0
let emCurso: Promise<Relatorio> | null = null

const pausa = () => new Promise<void>((r) => setImmediate(r))

// --------------------------------------------------------------------- agregação

function somarSessao(
  id: string, cwd: unknown, origem: Origem, t: number, modelo: string, tokens: TokensUso, mensagens: number,
): void {
  let s = sessoes.get(id)
  if (!s) {
    s = {
      projeto: nomeProjeto(cwd), projetoDoPrincipal: origem.principal, inicio: t, fim: t,
      tokens: { entrada: 0, saida: 0, cacheEscrito: 0, cacheLido: 0 }, mensagens: 0, porModelo: new Map(),
      doPrincipal: 0, porAgente: new Map(),
    }
    sessoes.set(id, s)
  } else if (cwd && (!s.projeto || (origem.principal && !s.projetoDoPrincipal))) {
    // O subagent pode rodar numa worktree; o nome do projeto vem da conversa principal.
    s.projeto = nomeProjeto(cwd)
    s.projetoDoPrincipal = origem.principal
  }
  s.inicio = Math.min(s.inicio, t)
  s.fim = Math.max(s.fim, t)
  s.tokens.entrada += tokens.entrada
  s.tokens.saida += tokens.saida
  s.tokens.cacheEscrito += tokens.cacheEscrito
  s.tokens.cacheLido += tokens.cacheLido
  s.mensagens += mensagens
  s.porModelo.set(modelo, (s.porModelo.get(modelo) ?? 0) + totalDe(tokens))
  if (origem.agente) s.porAgente.set(origem.agente, (s.porAgente.get(origem.agente) ?? 0) + totalDe(tokens))
  else s.doPrincipal += totalDe(tokens)
}

function somarModelo(modelo: string, t: number, total: number, mensagens: number): void {
  let dias = porModeloDia.get(modelo)
  if (!dias) { dias = new Map(); porModeloDia.set(modelo, dias) }
  somarEm(dias, diaDe(t), total, mensagens)
}

/** Quanto a linha soma de novo: tudo, se o par é inédito; só o excedente, se repetido. */
function novidade(chave: string | null, lido: TokensUso): { tokens: TokensUso; mensagens: number } | null {
  const antes = chave ? vistos.get(chave) : undefined
  if (!antes) {
    if (chave) vistos.set(chave, lido)
    return { tokens: lido, mensagens: 1 }
  }
  const extra = excedente(lido, antes)
  if (!totalDe(extra)) return null
  vistos.set(chave!, maior(lido, antes))
  return { tokens: extra, mensagens: 0 }
}

/** Uma linha que passou pelo filtro de substring: conta se for consumo de verdade. */
function registrar(linha: string, origem: Origem): void {
  let j: any
  try { j = JSON.parse(linha) } catch { return }
  const msg = j?.message
  const u = msg?.usage
  if (j?.type !== 'assistant' || !u) return
  const modelo = typeof msg.model === 'string' ? msg.model : ''
  // `<synthetic>` são avisos do próprio Claude Code, sem consumo.
  if (!modelo || modelo.startsWith('<')) return
  const t = Date.parse(j.timestamp)
  if (!Number.isFinite(t)) return

  const lido: TokensUso = {
    entrada: numero(u.input_tokens),
    saida: numero(u.output_tokens),
    cacheEscrito: numero(u.cache_creation_input_tokens),
    cacheLido: numero(u.cache_read_input_tokens),
  }
  const chave = msg.id || j.requestId ? `${msg.id ?? ''}|${j.requestId ?? ''}` : null
  const novo = novidade(chave, lido)
  if (!novo) return

  const total = totalDe(novo.tokens)
  const id = typeof j.sessionId === 'string' && j.sessionId ? j.sessionId : origem.sessao
  somarSessao(id, j.cwd, origem, t, modelo, novo.tokens, novo.mensagens)
  somarModelo(modelo, t, total, novo.mensagens)
  if (t >= limiteMinutos) somarEm(porMinuto, Math.floor(t / MINUTO_MS) * MINUTO_MS, total, novo.mensagens)
}

/** Procura `"usage"` direto nos bytes; só a linha que tem a marca vira texto. */
function varrerPedaco(buf: Buffer, origem: Origem): void {
  let i = buf.indexOf(MARCA_USO)
  while (i >= 0) {
    const ini = buf.lastIndexOf(NOVA_LINHA, i) + 1
    const nl = buf.indexOf(NOVA_LINHA, i)
    const fim = nl < 0 ? buf.length : nl
    const linha = buf.subarray(ini, fim)
    if (linha.indexOf(MARCA_ASSISTENTE) >= 0) registrar(linha.toString('utf8'), origem)
    if (nl < 0) break
    i = buf.indexOf(MARCA_USO, fim)
  }
}

// ----------------------------------------------------------------------- leitura

/**
 * Lê de `offset` até `tamanho`, em pedaços, e devolve até onde há linha completa.
 * A linha pela metade no fim fica para a próxima volta.
 */
async function lerDesde(origem: Origem, offset: number, tamanho: number): Promise<number> {
  let fd: fsp.FileHandle | undefined
  try {
    fd = await fsp.open(origem.arquivo, 'r')
    let pos = offset
    let consumido = offset
    let sobra: Buffer | null = null
    while (pos < tamanho) {
      const len = Math.min(PEDACO_BYTES, tamanho - pos)
      const pedaco = Buffer.allocUnsafe(len)
      const { bytesRead } = await fd.read(pedaco, 0, len, pos)
      if (!bytesRead) break
      pos += bytesRead
      const lido = pedaco.subarray(0, bytesRead)
      const buf: Buffer = sobra ? Buffer.concat([sobra, lido]) : lido
      const corte = buf.lastIndexOf(NOVA_LINHA)
      if (corte < 0) { sobra = buf; continue }
      varrerPedaco(buf.subarray(0, corte), origem)
      consumido = pos - buf.length + corte + 1
      // Copia o resto para o pedaço grande poder ser liberado.
      sobra = corte + 1 < buf.length ? Buffer.from(buf.subarray(corte + 1)) : null
      await pausa()
    }
    return consumido
  } catch {
    return offset // arquivo sumiu ou está travado — tenta na próxima volta
  } finally {
    await fd?.close().catch(() => {})
  }
}

async function listarArquivos(): Promise<Origem[]> {
  const origens: Origem[] = []
  let projetos: string[]
  try { projetos = await fsp.readdir(RAIZ) } catch { return origens }
  for (const p of projetos) {
    const dir = path.join(RAIZ, p)
    let itens: Dirent[]
    try { itens = await fsp.readdir(dir, { withFileTypes: true }) } catch { continue }
    for (const it of itens) {
      if (it.isFile() && it.name.endsWith('.jsonl')) {
        origens.push({
          arquivo: path.join(dir, it.name), sessao: it.name.slice(0, -'.jsonl'.length), principal: true, agente: null,
        })
        continue
      }
      if (!it.isDirectory()) continue
      const sub = path.join(dir, it.name, 'subagents')
      let nomes: string[]
      try { nomes = await fsp.readdir(sub) } catch { continue }
      for (const n of nomes) {
        if (!n.endsWith('.jsonl')) continue
        const agente = n.replace(/^agent-/, '').slice(0, -'.jsonl'.length)
        origens.push({ arquivo: path.join(sub, n), sessao: it.name, principal: false, agente })
      }
    }
  }
  return origens
}

interface Candidato { origem: Origem; mtime: number; tamanho: number }

/** Só os arquivos tocados nos últimos 30 dias, do mais novo para o mais velho. */
async function candidatos(origens: Origem[], agora: number): Promise<Candidato[]> {
  const lista: Candidato[] = []
  for (const origem of origens) {
    try {
      const st = await fsp.stat(origem.arquivo)
      if (agora - st.mtimeMs <= IDADE_MAX_ARQUIVO_MS) lista.push({ origem, mtime: st.mtimeMs, tamanho: st.size })
    } catch { /* sumiu entre o readdir e o stat */ }
  }
  return lista.sort((a, b) => b.mtime - a.mtime)
}

/** Devolve quantos bytes leu. */
async function atualizarArquivo({ origem, mtime, tamanho }: Candidato): Promise<number> {
  const antes = arquivos.get(origem.arquivo)
  if (antes && antes.mtime === mtime && antes.tamanho === tamanho) return 0
  // Encolheu = foi reescrito: relê do começo; a deduplicação impede contar duas vezes.
  const offset = antes && tamanho >= antes.offset ? antes.offset : 0
  const novo = await lerDesde(origem, offset, tamanho)
  arquivos.set(origem.arquivo, { offset: novo, mtime, tamanho })
  return Math.max(0, novo - offset)
}

function podar(agora: number): void {
  for (const m of porMinuto.keys()) if (m < agora - RETENCAO_MINUTOS_MS) porMinuto.delete(m)
  const diaLimite = diaDe(agora) - JANELA_MODELOS_DIAS * DIA_MS
  for (const dias of porModeloDia.values()) {
    for (const d of dias.keys()) if (d < diaLimite) dias.delete(d)
  }
}

async function varrerTudo(aoProgresso?: () => void): Promise<Relatorio> {
  const inicio = Date.now()
  limiteMinutos = inicio - RETENCAO_MINUTOS_MS
  const lista = await candidatos(await listarArquivos(), inicio)
  progresso = { lidos: 0, total: lista.length }
  let bytes = 0
  let ultimoAviso = inicio
  for (const c of lista) {
    bytes += await atualizarArquivo(c)
    progresso = { lidos: progresso.lidos + 1, total: progresso.total }
    if (!pronto && aoProgresso && Date.now() - ultimoAviso >= AVISO_PROGRESSO_MS) {
      ultimoAviso = Date.now()
      aoProgresso()
    }
  }
  podar(Date.now())
  pronto = true
  atualizadoEm = Date.now()
  return { ms: atualizadoEm - inicio, arquivos: lista.length, bytes, sessoes: sessoes.size }
}

/** Uma volta do índice. Chamadas sobrepostas esperam a mesma volta. */
export function atualizarIndice(aoProgresso?: () => void): Promise<Relatorio> {
  emCurso ??= varrerTudo(aoProgresso).finally(() => { emCurso = null })
  return emCurso
}

// ------------------------------------------------------------------------ resumo

/** `comAgentes` só nas sessões vivas: o histórico não precisa e pesaria a mensagem. */
function resumir(sessionId: string, s: Sessao, comAgentes = false): ResumoSessaoUso {
  let modeloPrincipal: string | null = null
  let topo = -1
  for (const [m, n] of s.porModelo) if (n > topo) { topo = n; modeloPrincipal = m }
  const resumo: ResumoSessaoUso = {
    sessionId, projeto: s.projeto, inicio: iso(s.inicio), fim: iso(s.fim),
    tokens: { ...s.tokens }, total: totalDe(s.tokens), mensagens: s.mensagens, modeloPrincipal,
  }
  if (!comAgentes) return resumo
  return { ...resumo, porAgente: { principal: s.doPrincipal, subagents: Object.fromEntries(s.porAgente) } }
}

/** O que vai para a tela: histórico, sessões vivas, modelos, bloco atual e série. */
export function resumoUso(idsVivos: readonly string[], agora = Date.now()): UsoState {
  // Pela hora de início, que é a data que a lista mostra.
  const historico = [...sessoes.entries()]
    .sort((a, b) => b[1].inicio - a[1].inicio)
    .slice(0, HISTORICO_MAX)
    .map(([id, s]) => resumir(id, s))
  const vivas: Record<string, ResumoSessaoUso> = {}
  for (const id of idsVivos) {
    const s = sessoes.get(id)
    if (s) vivas[id] = resumir(id, s, true)
  }
  return {
    indexando: !pronto,
    progresso: { ...progresso },
    atualizadoEm: atualizadoEm ? iso(atualizadoEm) : null,
    historico,
    sessoes: vivas,
    modelos: rankingModelos(porModeloDia, agora),
    bloco: blocoAtual(porMinuto, agora),
    serie: serieMinutos(porMinuto, atualizadoEm || agora),
  }
}

/**
 * Liga o índice: a primeira varredura roda em segundo plano (cedendo o laço de
 * eventos a cada pedaço) e depois uma volta a cada 30 s. Devolve o desligamento.
 */
export function iniciarIndiceUso(aoAtualizar: () => void, aoErro: (e: unknown) => void): () => void {
  let timer: NodeJS.Timeout | undefined
  let parado = false
  const volta = async () => {
    try { await atualizarIndice(aoAtualizar) } catch (e) { aoErro(e) }
    if (!parado) aoAtualizar()
  }
  volta().finally(() => { if (!parado) timer = setInterval(volta, INTERVALO_INDICE_MS) })
  return () => { parado = true; clearInterval(timer) }
}
