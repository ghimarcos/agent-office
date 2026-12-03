import { useOfficeStore } from '@/store/useOfficeStore'
import { Indexando } from './Indexando'
import { compacto, dataCurta, duracao, hora, nomeModelo } from './formato'

/** As últimas conversas: projeto, quando, quanto durou, quanto gastou e com qual modelo. */
export function Historico({ selecionada }: { selecionada: string | null }) {
  const uso = useOfficeStore((s) => s.uso)
  if (!uso || uso.indexando) return <><h2>Histórico de conversas</h2><Indexando uso={uso} /></>
  if (!uso.historico.length) return <><h2>Histórico de conversas</h2><p className="vazio">Nenhuma conversa nos últimos 30 dias.</p></>

  return (
    <>
      <h2>Histórico de conversas</h2>
      <ol className="historico">
        {uso.historico.map((s) => {
          const inicio = Date.parse(s.inicio)
          const detalhe = [
            `${dataCurta(inicio)} ${hora(inicio)}`,
            duracao(Date.parse(s.fim) - inicio),
            s.modeloPrincipal ? nomeModelo(s.modeloPrincipal) : null,
          ].filter(Boolean).join(' · ')
          return (
            <li key={s.sessionId} className={s.sessionId === selecionada ? 'atual' : ''} title={s.sessionId}>
              <div className="h-topo">
                <span className="h-projeto">{s.projeto || 'sem projeto'}</span>
                <span className="h-total">{compacto(s.total)}</span>
              </div>
              <div className="h-detalhe">{detalhe}</div>
            </li>
          )
        })}
      </ol>
    </>
  )
}
