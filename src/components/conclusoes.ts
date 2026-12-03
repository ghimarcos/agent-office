// O que acabou de ser concluído entre dois snapshots da mesma sessão: tarefas que
// viraram "completed" e especialistas que passaram de trabalhando para concluído.
// Cada conclusão sai com hora e, quando dá para saber, com quem concluiu — é o que o
// registro da sessão guarda e o Painel lista por agente.
import type { AgentStatus, OfficeAgent, OfficeState } from '@/types/state'

export interface Conclusao {
  id: string
  /** ISO do snapshot em que foi vista. */
  at: string
  titulo: string
  texto: string
  /** Fechou a última tarefa da lista: é a entrega final. */
  final: boolean
  /** OfficeAgent.id de quem concluiu; null quando a tarefa fechou sem dar para saber por quem. */
  agente: string | null
  agenteNome: string | null
}

const TAMANHO_MAX = 90
const TRABALHANDO: AgentStatus[] = ['working', 'delivering']
/** Ferramentas que mexem na lista de tarefas. */
const FERRAMENTAS_DE_TAREFA = new Set(['TodoWrite', 'TaskUpdate', 'TaskCreate'])
/** Quem mexeu na lista há menos que isso foi quem fechou a tarefa. */
const JANELA_AUTORIA_MS = 30_000

const resumir = (s: string) => (s.length > TAMANHO_MAX ? s.slice(0, TAMANHO_MAX - 1) + '…' : s)

/** O agente cuja mexida mais recente na lista de tarefas cabe na janela, se houver. */
function quemFechou(agora: OfficeState): OfficeAgent | null {
  const limite = Date.parse(agora.updatedAt) - JANELA_AUTORIA_MS
  let melhor: { agente: OfficeAgent; t: number } | null = null
  for (const agente of agora.agents) {
    for (const acao of agente.acoes ?? []) {
      if (!FERRAMENTAS_DE_TAREFA.has(acao.tool)) continue
      const t = Date.parse(acao.at)
      if (t >= limite && (!melhor || t > melhor.t)) melhor = { agente, t }
    }
  }
  return melhor?.agente ?? null
}

/** Só conta a tarefa que já existia e ainda não estava feita. */
function tarefasFechadas(antes: OfficeState, agora: OfficeState): Conclusao[] {
  const estavaFeita = new Map(antes.tasks.map((t) => [t.id, t.status === 'completed']))
  const autor = quemFechou(agora)
  const saida = agora.tasks
    .filter((t) => t.status === 'completed' && estavaFeita.get(t.id) === false)
    .map((t): Conclusao => ({
      id: `tarefa:${t.id}:${agora.updatedAt}`, at: agora.updatedAt, titulo: 'Tarefa concluída', texto: resumir(t.subject),
      final: false, agente: autor?.id ?? null, agenteNome: autor?.name ?? null,
    }))
  const todasFeitas = agora.tasks.length > 0 && agora.tasks.every((t) => t.status === 'completed')
  if (!saida.length || !todasFeitas) return saida
  const ultima = saida[saida.length - 1]
  return [...saida.slice(0, -1), { ...ultima, titulo: 'Entrega final concluída! 🎉', final: true }]
}

function agentesConcluidos(antes: OfficeState, agora: OfficeState): Conclusao[] {
  const statusAntes = new Map(antes.agents.map((a) => [a.id, a.status]))
  return agora.agents
    .filter((a) => {
      const estava = statusAntes.get(a.id)
      return a.status === 'done' && estava !== undefined && TRABALHANDO.includes(estava)
    })
    .map((a): Conclusao => ({
      id: `agente:${a.id}:${agora.updatedAt}`, at: agora.updatedAt, titulo: `${a.name} concluiu`,
      texto: resumir(a.description || a.detail || 'o trabalho delegado'), final: false, agente: a.id, agenteNome: a.name,
    }))
}

export function detectarConclusoes(antes: OfficeState, agora: OfficeState): Conclusao[] {
  return [...tarefasFechadas(antes, agora), ...agentesConcluidos(antes, agora)]
}

export interface ConclusoesDoDia {
  total: number
  finais: number
  ultima: Conclusao | null
}

/** Quantas conclusões a sessão teve hoje (dia local) e quantas foram entregas finais. */
export function conclusoesDeHoje(lista: Conclusao[], agora: number): ConclusoesDoDia {
  const hoje = new Date(agora).toDateString()
  const deHoje = lista.filter((c) => new Date(c.at).toDateString() === hoje)
  return { total: deHoje.length, finais: deHoje.filter((c) => c.final).length, ultima: deHoje[deHoje.length - 1] ?? null }
}
