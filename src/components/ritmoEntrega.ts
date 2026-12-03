// Estimativa de entrega: tarefas que faltam ÷ ritmo de conclusão observado.
import type { OfficeTask } from '@/types/state'
import type { AmostraEntrega } from '@/store/useOfficeStore'

/** Menos que isso de observação não dá ritmo que preste. */
const OBSERVACAO_MIN_MS = 60_000
const HORA_MS = 3_600_000

export interface Estimativa {
  feitas: number
  total: number
  /** Tarefas por hora desde a base; null enquanto não dá para medir. */
  ritmoPorHora: number | null
  /** Quanto falta para a última tarefa; 0 se já acabou; null = calculando. */
  faltaMs: number | null
  /** Instante de onde o ritmo é medido. */
  baseEm: number | null
}

interface Marco { t: number; feitas: number }

/** Quando a lista nasceu (com nada feito), se o watcher souber. */
function criacao(desde: string | null, agora: number): Marco | null {
  const t = desde ? Date.parse(desde) : NaN
  return Number.isFinite(t) && t <= agora ? { t, feitas: 0 } : null
}

/** O marco mais antigo conhecido: a criação da lista ou a primeira amostra do painel. */
function baseDoRitmo(amostras: AmostraEntrega[], desde: string | null, agora: number): Marco | null {
  const candidatos = [criacao(desde, agora), amostras[0] ?? null].filter((m): m is Marco => m !== null)
  return candidatos.sort((a, b) => a.t - b.t)[0] ?? null
}

export function estimarEntrega(
  tarefas: OfficeTask[],
  amostras: AmostraEntrega[],
  desde: string | null,
  agora: number,
): Estimativa {
  const total = tarefas.length
  const feitas = tarefas.filter((t) => t.status === 'completed').length
  const restantes = total - feitas
  const base = baseDoRitmo(amostras, desde, agora)
  if (!restantes) return { feitas, total, ritmoPorHora: null, faltaMs: 0, baseEm: base?.t ?? null }

  const decorrido = base ? agora - base.t : 0
  const concluidas = base ? feitas - base.feitas : 0
  if (!base || decorrido < OBSERVACAO_MIN_MS || concluidas <= 0) {
    return { feitas, total, ritmoPorHora: null, faltaMs: null, baseEm: base?.t ?? null }
  }
  const porMs = concluidas / decorrido
  return { feitas, total, ritmoPorHora: porMs * HORA_MS, faltaMs: restantes / porMs, baseEm: base.t }
}

/**
 * Concluídas ao longo do tempo: a criação (0), cada amostra e o valor de agora.
 * Entre a criação e a primeira amostra o painel não estava olhando — o trecho vai
 * reto (a média, a mesma do ritmo), não em degrau, que diria "acabou tudo agora".
 */
export function pontosEntrega(
  amostras: AmostraEntrega[],
  desde: string | null,
  agora: number,
): { t: number; v: number; direto?: boolean }[] {
  const nascimento = criacao(desde, agora)
  const inicio = nascimento && (!amostras.length || nascimento.t < amostras[0].t) ? [{ t: nascimento.t, v: 0 }] : []
  const meio = amostras.map((a, i) => ({ t: a.t, v: a.feitas, direto: i === 0 && inicio.length > 0 }))
  const todos = [...inicio, ...meio]
  const ultimo = todos[todos.length - 1]
  return ultimo ? [...todos, { t: agora, v: ultimo.v }] : []
}
