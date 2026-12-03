import { carimbar, carimboEstagiario, donoDe } from './router.ts'
import { confirmar, interpretar, resolverPasta } from './intern.ts'
import type { Demanda, EstadoEspera, Etapa, EventoTrilha, Manifesto, Pasta, PlannerSnapshot } from './types.ts'

const FINAIS: Etapa['estado'][] = ['aprovada', 'reprovada', 'falhou', 'cancelada']
export const etapaEncerrada = (etapa: Etapa) => FINAIS.includes(etapa.estado)

/** O que o despachante pode mudar numa etapa. */
export type MudancaEtapa = Partial<Pick<Etapa, 'estado' | 'relato' | 'parecer' | 'erro' | 'iniciadaEm' | 'terminadaEm'>>

const MAX_DEMANDAS = 64
const MAX_TRILHA = 512
const MAX_PASTAS = 32
const MAX_SKILLS = 64

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw new Error('invalid-manifest')
  return valor as Record<string, unknown>
}

function nomeCurto(valor: unknown, max: number): string {
  if (typeof valor !== 'string') throw new Error('invalid-manifest')
  const texto = valor.trim()
  if (!texto || texto.length > max || /[\u0000-\u001f]/.test(texto)) throw new Error('invalid-manifest')
  return texto
}

export class PlannerBoard {
  private seq = 0
  private espera: EstadoEspera = 'em-espera'
  private manifesto: Manifesto = { pastas: [], skills: [] }
  private demandas: Demanda[] = []
  private etapas: PlannerSnapshot['etapas'] = []
  private trilha: EventoTrilha[] = []

  snapshot(): PlannerSnapshot {
    return {
      espera: this.espera,
      atalho: 'Ctrl+Alt+Espaço',
      microfone: this.espera === 'ouvindo' ? 'aberto' : 'fechado',
      manifesto: { pastas: this.manifesto.pastas.map((pasta) => ({ ...pasta })), skills: [...this.manifesto.skills] },
      demandas: this.demandas.map((demanda) => ({ ...demanda })),
      etapas: this.etapas.map((etapa) => this.copiaEtapa(etapa)),
      trilha: this.trilha.map((evento) => ({ ...evento })),
    }
  }

  definirEspera(estado: unknown) {
    if (estado !== 'em-espera' && estado !== 'ouvindo') throw new Error('invalid-command')
    this.espera = estado
  }

  definirManifesto(entrada: unknown) {
    const corpo = objeto(entrada)
    if (!Array.isArray(corpo.pastas) || corpo.pastas.length > MAX_PASTAS || !Array.isArray(corpo.skills) || corpo.skills.length > MAX_SKILLS) throw new Error('invalid-manifest')
    const pastas: Pasta[] = corpo.pastas.map((item) => {
      const pasta = objeto(item)
      return { nome: nomeCurto(pasta.nome, 80), caminho: nomeCurto(pasta.caminho, 260) }
    })
    const nomes = new Set(pastas.map((pasta) => pasta.nome.toLowerCase()))
    if (nomes.size !== pastas.length) throw new Error('invalid-manifest')
    const skills = corpo.skills.map((skill) => nomeCurto(skill, 80))
    if (new Set(skills.map((skill) => skill.toLowerCase())).size !== skills.length) throw new Error('invalid-manifest')
    this.manifesto = { pastas, skills }
    for (const demanda of this.demandas) {
      if (demanda.estado !== 'rascunho' || !demanda.pastaPendente) continue
      const lido = interpretar(demanda.pedido, this.manifesto)
      if (lido.pasta && !lido.pastaPendente) {
        demanda.pasta = lido.pasta
        demanda.pastaPendente = false
        demanda.pergunta = null
        demanda.caminhoFalado = null
        demanda.skill = lido.skill
      }
    }
  }

  ouvir(texto: string): { fala: string; demanda: Demanda } {
    const aberta = [...this.demandas].reverse().find((demanda) => demanda.estado === 'rascunho' && demanda.pergunta)
    if (aberta) return this.responderPasta(aberta, texto)
    if (this.demandas.length >= MAX_DEMANDAS) throw new Error('capacity')
    const lido = interpretar(texto, this.manifesto)
    const agora = new Date().toISOString()
    const demanda: Demanda = {
      id: `dem-${++this.seq}`,
      titulo: lido.titulo,
      pedido: lido.pedido,
      criterio: lido.criterio,
      pasta: lido.pasta,
      caminhoFalado: lido.caminhoFalado,
      pastaPendente: lido.pastaPendente,
      tipo: lido.tipo,
      skill: lido.skill,
      estado: 'rascunho',
      pergunta: lido.pergunta,
      criadaEm: agora,
    }
    this.demandas.push(demanda)
    const estagiario = carimboEstagiario(Boolean(lido.pergunta))
    this.anotar(demanda.id, lido.pergunta ? 'pergunta' : 'rascunho', 'estagiario', `${estagiario.modelo} · ${estagiario.esforco} · ${lido.pergunta ?? lido.titulo}`)
    return { fala: confirmar(demanda.titulo, demanda.pasta, demanda.tipo, demanda.pergunta), demanda: { ...demanda } }
  }

  aceitar(id: string) {
    const demanda = this.pegar(id)
    if (demanda.estado !== 'rascunho') throw new Error('not-draft')
    if (demanda.pastaPendente || demanda.pergunta || !demanda.pasta) throw new Error('pending-folder')
    const pasta = this.manifesto.pastas.find((item) => item.nome === demanda.pasta)
    if (!pasta) throw new Error('pending-folder')
    const par = carimbar(demanda.tipo)
    demanda.estado = 'aceita'
    demanda.pergunta = null
    this.etapas.push({
      id: `eta-${++this.seq}`,
      demandaId: demanda.id,
      tipo: demanda.tipo,
      titulo: demanda.titulo,
      dono: donoDe(demanda.tipo),
      estado: 'carimbada',
      carimbo: par.faz,
      carimboAuditoria: par.audita,
      escrita: [pasta.caminho],
      relato: null,
      parecer: null,
      erro: null,
      iniciadaEm: null,
      terminadaEm: null,
    })
    this.anotar(demanda.id, 'aceite', 'você', 'Aceite da demanda')
    this.anotar(demanda.id, 'carimbo', 'roteador', `${par.faz.provedor} ${par.faz.modelo} · ${par.faz.esforco}`)
    this.anotar(demanda.id, 'carimbo', 'roteador', `auditoria ${par.audita.provedor} ${par.audita.modelo} · ${par.audita.esforco}`)
  }

  recusar(id: string) {
    const demanda = this.pegar(id)
    if (demanda.estado !== 'rascunho') throw new Error('not-draft')
    demanda.estado = 'recusada'
    demanda.pergunta = null
    this.anotar(demanda.id, 'recusa', 'você', 'Rascunho recusado')
  }

  /** Etapas aceitas que ainda não saíram para um agente. */
  etapasNaFila(): Etapa[] {
    return this.etapas.filter((etapa) => etapa.estado === 'carimbada').map((etapa) => this.copiaEtapa(etapa))
  }

  etapa(id: string): Etapa | null {
    const etapa = this.etapas.find((item) => item.id === id)
    return etapa ? this.copiaEtapa(etapa) : null
  }

  demandaDa(etapa: Etapa): Demanda {
    return { ...this.pegar(etapa.demandaId) }
  }

  skills(): string[] {
    return [...this.manifesto.skills]
  }

  /** Só o despachante chama. Etapa encerrada não volta a andar. */
  atualizarEtapa(id: string, mudanca: MudancaEtapa, evento?: { tipo: EventoTrilha['tipo']; autor: string; texto: string }) {
    const etapa = this.etapas.find((item) => item.id === id)
    if (!etapa || etapaEncerrada(etapa)) return false
    Object.assign(etapa, mudanca)
    if (evento) this.anotar(etapa.demandaId, evento.tipo, evento.autor, evento.texto)
    return true
  }

  cancelar(id: string) {
    const etapa = this.etapas.find((item) => item.id === id)
    if (!etapa) throw new Error('unknown-step')
    if (etapaEncerrada(etapa)) throw new Error('step-finished')
    etapa.estado = 'cancelada'
    etapa.terminadaEm = new Date().toISOString()
    this.anotar(etapa.demandaId, 'cancelamento', 'você', 'Etapa cancelada')
  }

  private copiaEtapa(etapa: Etapa): Etapa {
    return { ...etapa, carimbo: { ...etapa.carimbo }, carimboAuditoria: { ...etapa.carimboAuditoria }, escrita: [...etapa.escrita] }
  }

  private responderPasta(demanda: Demanda, texto: string): { fala: string; demanda: Demanda } {
    const lido = resolverPasta(texto, this.manifesto)
    if (!lido.pasta) {
      demanda.pergunta = lido.pergunta
      demanda.caminhoFalado = lido.caminhoFalado
      const estagiario = carimboEstagiario(true)
      this.anotar(demanda.id, 'pergunta', 'estagiario', `${estagiario.modelo} · ${estagiario.esforco} · ${lido.pergunta}`)
      return { fala: lido.pergunta, demanda: { ...demanda } }
    }
    demanda.pasta = lido.pasta
    demanda.pastaPendente = false
    demanda.pergunta = null
    demanda.caminhoFalado = null
    this.anotar(demanda.id, 'rascunho', 'estagiario', `Pasta ${lido.pasta}`)
    return { fala: confirmar(demanda.titulo, demanda.pasta, demanda.tipo, null), demanda: { ...demanda } }
  }

  private pegar(id: string): Demanda {
    const demanda = this.demandas.find((item) => item.id === id)
    if (!demanda) throw new Error('unknown-demand')
    return demanda
  }

  private anotar(demandaId: string, tipo: EventoTrilha['tipo'], autor: string, texto: string) {
    this.trilha.push({ id: `evt-${++this.seq}`, demandaId, em: new Date().toISOString(), tipo, autor, texto })
    if (this.trilha.length > MAX_TRILHA) this.trilha.splice(0, this.trilha.length - MAX_TRILHA)
  }
}

export function comandoPlanner(board: PlannerBoard, entrada: Record<string, unknown>) {
  switch (entrada.action) {
    case 'ouvir': return board.ouvir(typeof entrada.texto === 'string' ? entrada.texto : '')
    case 'aceitar': board.aceitar(String(entrada.id ?? '')); return { ok: true }
    case 'recusar': board.recusar(String(entrada.id ?? '')); return { ok: true }
    case 'cancelar': board.cancelar(String(entrada.id ?? '')); return { ok: true }
    case 'manifesto': board.definirManifesto(entrada); return { ok: true }
    case 'espera': board.definirEspera(entrada.estado); return { ok: true }
    case 'snapshot': return board.snapshot()
    default: throw new Error('invalid-command')
  }
}
