import { useOfficeStore, type AmostraEntrega } from '@/store/useOfficeStore'
import type { OfficeState } from '@/types/state'
import { estimarEntrega, type Estimativa } from './ritmoEntrega'
import { decimal, duracao, hora, porcento } from './formato'
import { useAgora } from './hooks'

const PASSO_MS = 5000
const SEM_AMOSTRAS: AmostraEntrega[] = []

function Previsao({ e, agora }: { e: Estimativa; agora: number }) {
  if (e.faltaMs === 0) return <div className="eta">Todas as tarefas concluídas ✓</div>
  if (e.faltaMs === null) return <div className="eta">Entrega final: <strong>calculando…</strong></div>
  return (
    <div className="eta">
      Entrega final em <strong>~{duracao(e.faltaMs)}</strong>
      <span className="eta-hora">por volta das {hora(agora + e.faltaMs)}</span>
    </div>
  )
}

function Nota({ e }: { e: Estimativa }) {
  const desde = e.baseEm ? ` desde ${hora(e.baseEm)}` : ''
  if (e.faltaMs === 0) return null
  if (e.ritmoPorHora === null) {
    return <p className="nota">Estimativa: o ritmo aparece depois da primeira tarefa concluída{desde}.</p>
  }
  return (
    <p className="nota">
      Estimativa: tarefas que faltam ÷ ritmo observado ({decimal(e.ritmoPorHora)} tarefas/h{desde}).
    </p>
  )
}

export function Entrega({ sessao }: { sessao: OfficeState | null }) {
  const amostras = useOfficeStore((s) => (sessao ? s.amostras[sessao.sessionId] : undefined)) ?? SEM_AMOSTRAS
  const agora = useAgora(PASSO_MS)
  const tarefas = sessao?.tasks ?? []

  if (!tarefas.length) {
    return (
      <>
        <h2>Entrega</h2>
        <p className="vazio">Sem tarefas registradas nesta sessão.</p>
      </>
    )
  }

  const e = estimarEntrega(tarefas, amostras, sessao?.tarefasDesde ?? null, agora)
  const fracao = e.total ? e.feitas / e.total : 0
  return (
    <>
      <h2>Entrega</h2>
      <div className="cartao">
        <div className="linha-valor">
          <span><strong>{e.feitas} de {e.total}</strong> tarefas concluídas</span>
          <span className="secundario">{porcento(fracao)}</span>
        </div>
        <div className="medidor tarefas" role="progressbar" aria-valuemin={0} aria-valuemax={e.total} aria-valuenow={e.feitas}>
          <i style={{ width: porcento(fracao) }} />
        </div>
        <Previsao e={e} agora={agora} />
        <Nota e={e} />
      </div>
    </>
  )
}
