import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { MudancaEtapa, PlannerBoard } from './board.ts'
import { binarios, comandoAgente, cortarFim, modoDe, promptAuditoria, promptExecucao, veredito, type Binario, type Comando } from './comandos.ts'
import type { Etapa, EventoTrilha, ProvedorAgente } from './types.ts'

export interface Resultado { codigo: number | null; saida: string; erro: string }
/** Roda um comando até o fim ou até o sinal abortar. Injetável para teste. */
export type Executor = (comando: Comando, sinal: AbortSignal) => Promise<Resultado>

export interface OpcoesDespachante {
  executar?: Executor
  bins?: Record<ProvedorAgente, Binario>
  tmp?: string
  /** Quantas etapas andam ao mesmo tempo. Na mesma pasta, só uma. */
  simultaneas?: number
  /** Limite de cada fase, execução ou auditoria. */
  limiteMs?: number
}

const LIMITE_SAIDA = 512 * 1024
const LIMITE_DIFF = 40_000
const TRINTA_MIN = 30 * 60_000

function acumular(atual: string, pedaco: string): string {
  const junto = atual + pedaco
  return junto.length > LIMITE_SAIDA ? junto.slice(junto.length - LIMITE_SAIDA) : junto
}

const vivos = new Set<number>()
const GRACA_MS = 3000

/** Mata a árvore inteira: CLI de agente sobe filhos, e matar só o pai deixa órfão. */
function matar(pid: number | undefined, sincrono = false) {
  if (!pid) return
  if (process.platform !== 'win32') { try { process.kill(pid, 'SIGKILL') } catch { /* já saiu */ } return }
  const args = ['/pid', String(pid), '/T', '/F']
  if (sincrono) spawnSync('taskkill', args, { windowsHide: true, stdio: 'ignore' })
  else spawn('taskkill', args, { windowsHide: true, stdio: 'ignore' }).on('error', () => {})
}

// Vite morto por Ctrl+C ou terminal fechado não passa pelo close do servidor. Aqui só cabe código síncrono.
process.once('exit', () => { for (const pid of vivos) matar(pid, true) })

function apagar(caminhos: string[]) {
  for (const caminho of caminhos) try { rmSync(caminho, { force: true }) } catch { /* preso no Windows; o tmp limpa depois */ }
}

export function executorProcesso(limiteMs = TRINTA_MIN): Executor {
  return (comando, sinal) => new Promise<Resultado>((resolve) => {
    const temporarios = [...comando.arquivos.map((arquivo) => arquivo.caminho), ...(comando.respostaEm ? [comando.respostaEm] : [])]
    if (sinal.aborted) { resolve({ codigo: null, saida: '', erro: 'cancelada' }); return }
    let filho: ChildProcess
    try {
      for (const caminho of temporarios) mkdirSync(path.dirname(caminho), { recursive: true })
      for (const arquivo of comando.arquivos) writeFileSync(arquivo.caminho, arquivo.conteudo, 'utf8')
      filho = spawn(comando.arquivo, comando.args, { cwd: comando.cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (falha) {
      apagar(temporarios)
      resolve({ codigo: null, saida: '', erro: `não subiu: ${falha instanceof Error ? falha.message : 'falha'}` })
      return
    }
    if (filho.pid) vivos.add(filho.pid)
    let saida = '', erro = '', terminou = false, motivo = '', graca: ReturnType<typeof setTimeout> | undefined
    const fim = (codigo: number | null) => {
      if (terminou) return
      terminou = true
      clearTimeout(relogio)
      clearTimeout(graca)
      if (filho.pid) vivos.delete(filho.pid)
      sinal.removeEventListener('abort', abortar)
      let resposta = ''
      if (comando.respostaEm) try { resposta = readFileSync(comando.respostaEm, 'utf8') } catch { /* a CLI não gravou */ }
      apagar(temporarios)
      resolve({ codigo: motivo ? null : codigo, saida: resposta.trim() || saida, erro: motivo ? `${erro}\n${motivo}` : erro })
    }
    // Parar espera a árvore morrer de fato, com teto, para a pasta não ser liberada com alguém ainda escrevendo.
    const parar = (razao: string) => {
      if (motivo || terminou) return
      motivo = razao
      matar(filho.pid)
      graca = setTimeout(() => fim(null), GRACA_MS)
    }
    const abortar = () => parar('cancelada')
    const relogio = setTimeout(() => parar('tempo-esgotado'), limiteMs)
    filho.stdout!.setEncoding('utf8').on('data', (pedaco: string) => { saida = acumular(saida, pedaco) })
    filho.stderr!.setEncoding('utf8').on('data', (pedaco: string) => { erro = acumular(erro, pedaco) })
    filho.on('error', (falha) => { motivo ||= `não subiu: ${falha.message}`; fim(null) })
    filho.on('close', (codigo) => fim(codigo))
    // Neto que herdou o stdout segura o close depois que o pai saiu. O exit basta, com uma folga para o resto da saída chegar.
    filho.on('exit', (codigo) => { clearTimeout(graca); graca = setTimeout(() => fim(codigo), GRACA_MS) })
    filho.stdin!.on('error', () => {})
    filho.stdin!.end(comando.stdin ?? '')
    sinal.addEventListener('abort', abortar, { once: true })
  })
}

/** Mesma pasta escrita de jeitos diferentes vira uma chave só. */
export function chavePasta(caminho: string): string {
  return path.resolve(caminho).replace(/[\\/]+$/, '').toLowerCase()
}

interface FotoGit { base: string; novos: Set<string> }

export class Despachante {
  private readonly ativas = new Map<string, AbortController>()
  private readonly pastas = new Set<string>()
  private readonly executar: Executor
  private readonly bins: Record<ProvedorAgente, Binario>
  private readonly tmp: string
  private readonly simultaneas: number
  private readonly board: PlannerBoard
  private readonly mudou: () => void
  private encerrado = false

  constructor(board: PlannerBoard, mudou: () => void, opcoes: OpcoesDespachante = {}) {
    this.board = board
    this.mudou = mudou
    this.executar = opcoes.executar ?? executorProcesso(opcoes.limiteMs)
    this.bins = opcoes.bins ?? binarios()
    this.tmp = opcoes.tmp ?? path.join(os.tmpdir(), 'agent-office')
    this.simultaneas = opcoes.simultaneas ?? 2
  }

  /** Chamar depois de todo comando do planner: sobe o que foi aceito e derruba o que foi cancelado. */
  sincronizar() {
    if (this.encerrado) return
    for (const [id, controle] of this.ativas) if (this.board.etapa(id)?.estado === 'cancelada') controle.abort()
    for (const etapa of this.board.etapasNaFila()) {
      if (this.ativas.size >= this.simultaneas) break
      const pasta = chavePasta(etapa.escrita[0])
      if (this.ativas.has(etapa.id) || this.pastas.has(pasta)) continue
      void this.rodar(etapa, pasta)
    }
  }

  encerrar() {
    this.encerrado = true
    for (const controle of this.ativas.values()) controle.abort()
  }

  get ocupadas(): number { return this.ativas.size }

  private async rodar(etapa: Etapa, pasta: string) {
    const controle = new AbortController()
    const sinal = controle.signal
    this.ativas.set(etapa.id, controle)
    this.pastas.add(pasta)
    const { carimbo, carimboAuditoria: auditor } = etapa
    const cwd = etapa.escrita[0]
    const modo = modoDe(etapa)
    try {
      const demanda = this.board.demandaDa(etapa)
      const skills = this.board.skills()
      this.mudar(etapa.id, { estado: 'executando', iniciadaEm: new Date().toISOString() }, 'execucao', `${carimbo.provedor} ${carimbo.modelo}`, `Começou · ${carimbo.esforco}`)
      const foto = modo === 'escrita' ? await this.fotoGit(cwd, sinal) : null
      if (sinal.aborted) return
      const feito = await this.executar(comandoAgente(carimbo, modo, cwd, promptExecucao(demanda, etapa, skills), this.bins, this.tmp, `${etapa.id}-faz`), sinal)
      if (sinal.aborted) return
      if (feito.codigo !== 0) { this.falhar(etapa.id, `${carimbo.provedor} saiu com código ${feito.codigo ?? '—'}`, feito); return }
      const relato = cortarFim(feito.saida)
      this.mudar(etapa.id, { estado: 'auditando', relato }, 'auditoria', `${auditor.provedor} ${auditor.modelo}`, `Auditando · ${auditor.esforco}`)
      // Escrita fora de repositório: o auditor abre os arquivos. Leitura: nada mudou por definição.
      const diff = foto ? await this.diffDesde(cwd, foto, sinal) : modo === 'escrita' ? null : ''
      if (sinal.aborted) return
      const auditoria = await this.executar(comandoAgente(auditor, 'leitura', cwd, promptAuditoria(demanda, etapa, skills, relato, diff), this.bins, this.tmp, `${etapa.id}-audita`), sinal)
      if (sinal.aborted) return
      if (auditoria.codigo !== 0) { this.falhar(etapa.id, `${auditor.provedor} saiu com código ${auditoria.codigo ?? '—'}`, auditoria); return }
      const lido = veredito(auditoria.saida)
      this.mudar(etapa.id, { estado: lido ?? 'reprovada', parecer: cortarFim(auditoria.saida), terminadaEm: new Date().toISOString() }, 'veredito', `${auditor.provedor} ${auditor.modelo}`,
        lido === 'aprovada' ? 'Aprovada' : lido === 'reprovada' ? 'Reprovada' : 'Reprovada: o auditor não deu veredito')
    } catch (falha) {
      if (!sinal.aborted) this.falhar(etapa.id, falha instanceof Error ? falha.message : 'falha', null)
    } finally {
      this.ativas.delete(etapa.id)
      this.pastas.delete(pasta)
      this.mudou()
      this.sincronizar()
    }
  }

  private mudar(id: string, mudanca: MudancaEtapa, tipo: EventoTrilha['tipo'], autor: string, texto: string) {
    if (this.board.atualizarEtapa(id, mudanca, { tipo, autor, texto })) this.mudou()
  }

  private falhar(id: string, motivo: string, resultado: Resultado | null) {
    const detalhe = resultado ? cortarFim(`${resultado.erro}\n${resultado.saida}`, 1500) : ''
    this.mudar(id, { estado: 'falhou', erro: detalhe ? `${motivo}\n${detalhe}` : motivo, terminadaEm: new Date().toISOString() }, 'falha', 'despachante', motivo)
  }

  private async git(cwd: string, args: string[], sinal: AbortSignal): Promise<string | null> {
    const feito = await this.executar({ arquivo: 'git', args: ['-C', cwd, ...args], cwd, stdin: null, respostaEm: null, arquivos: [] }, sinal)
    return feito.codigo === 0 ? feito.saida : null
  }

  /** Marca o estado antes de quem faz começar, sem mexer no índice nem na árvore. */
  private async fotoGit(cwd: string, sinal: AbortSignal): Promise<FotoGit | null> {
    if ((await this.git(cwd, ['rev-parse', '--is-inside-work-tree'], sinal))?.trim() !== 'true') return null
    const base = (await this.git(cwd, ['stash', 'create'], sinal))?.trim() || 'HEAD'
    const novos = await this.git(cwd, ['ls-files', '--others', '--exclude-standard', '--', '.'], sinal)
    return { base, novos: new Set((novos ?? '').split(/\r?\n/).filter(Boolean)) }
  }

  /** Só o que mudou nesta etapa: o diff contra a foto e os arquivos novos que não estavam lá. */
  private async diffDesde(cwd: string, foto: FotoGit, sinal: AbortSignal): Promise<string> {
    const diff = (await this.git(cwd, ['diff', foto.base, '--', '.'], sinal)) ?? ''
    const depois = (await this.git(cwd, ['ls-files', '--others', '--exclude-standard', '--', '.'], sinal)) ?? ''
    const novos = depois.split(/\r?\n/).filter((arquivo) => arquivo && !foto.novos.has(arquivo))
    const texto = [diff.trim(), novos.length ? `Arquivos novos: ${novos.join(', ')}` : ''].filter(Boolean).join('\n\n')
    return texto.length > LIMITE_DIFF ? `${texto.slice(0, LIMITE_DIFF)}\n… (diff cortado)` : texto
  }
}
