export type Esforco = 'low' | 'medium' | 'high' | 'xhigh'
export type TipoEtapa = 'mecanica' | 'implementar' | 'arriscada' | 'revisar' | 'planejar'
export type Papel = 'implementador' | 'revisor' | 'auditor' | 'estagiario'
export type ProvedorAgente = 'codex' | 'claude' | 'grok'
export type EstadoDemanda = 'rascunho' | 'aceita' | 'recusada'
export type EstadoEspera = 'em-espera' | 'ouvindo'

export interface Carimbo {
  provedor: ProvedorAgente
  modelo: string
  esforco: Esforco
}

export interface Pasta {
  nome: string
  caminho: string
}

export interface Manifesto {
  pastas: Pasta[]
  skills: string[]
}

export interface Demanda {
  id: string
  titulo: string
  pedido: string
  criterio: string | null
  pasta: string | null
  caminhoFalado: string | null
  pastaPendente: boolean
  tipo: TipoEtapa
  skill: string | null
  estado: EstadoDemanda
  pergunta: string | null
  criadaEm: string
}

/** carimbada → executando → auditando → aprovada | reprovada. Falha e cancelamento encerram em qualquer ponto. */
export type EstadoEtapa = 'carimbada' | 'executando' | 'auditando' | 'aprovada' | 'reprovada' | 'falhou' | 'cancelada'

export interface Etapa {
  id: string
  demandaId: string
  tipo: TipoEtapa
  titulo: string
  dono: Papel
  estado: EstadoEtapa
  carimbo: Carimbo
  carimboAuditoria: Carimbo
  escrita: string[]
  /** Resposta final de quem fez, cortada no fim. */
  relato: string | null
  /** Parecer do auditor, cortado no fim. */
  parecer: string | null
  erro: string | null
  iniciadaEm: string | null
  terminadaEm: string | null
}

export interface EventoTrilha {
  id: string
  demandaId: string
  em: string
  tipo: 'rascunho' | 'pergunta' | 'carimbo' | 'aceite' | 'recusa' | 'execucao' | 'auditoria' | 'veredito' | 'falha' | 'cancelamento'
  autor: string
  texto: string
}

export interface PlannerSnapshot {
  espera: EstadoEspera
  atalho: 'Ctrl+Alt+Espaço'
  microfone: 'fechado' | 'aberto'
  manifesto: Manifesto
  demandas: Demanda[]
  etapas: Etapa[]
  trilha: EventoTrilha[]
  /** O servidor acorda os agentes no aceite. Só o servidor sabe; o quadro puro não preenche. */
  despacho?: boolean
}

export const plannerVazio: PlannerSnapshot = {
  espera: 'em-espera',
  atalho: 'Ctrl+Alt+Espaço',
  microfone: 'fechado',
  manifesto: { pastas: [], skills: [] },
  demandas: [],
  etapas: [],
  trilha: [],
}
