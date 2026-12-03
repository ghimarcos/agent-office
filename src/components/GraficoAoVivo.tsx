import { useOfficeStore, type AmostraEntrega } from '@/store/useOfficeStore'
import type { OfficeState, SerieUso } from '@/types/state'
import { MiniGrafico, topoRedondo, type Ponto } from './MiniGrafico'
import { Indexando } from './Indexando'
import { pontosEntrega } from './ritmoEntrega'
import { compacto, hora, inteiro } from './formato'
import { useAgora } from './hooks'

/** O gráfico anda sozinho: o eixo do tempo desliza a cada 5 s. */
const PASSO_MS = 5000
const JANELA_MS = 60 * 60_000
/** A tabela dos tokens agrupa a hora em fatias de 5 min. */
const FATIA_TABELA_MS = 5 * 60_000
const SEM_AMOSTRAS: AmostraEntrega[] = []

interface PropsTarefas {
  sessao: OfficeState
  amostras: AmostraEntrega[]
  agora: number
  /** O Painel escreve o título no cartão; a barra lateral deixa o gráfico escrevê-lo. */
  semTitulo?: boolean
  /** Altura da área do gráfico; a barra lateral usa a padrão do MiniGrafico. */
  altura?: number
}

/** Tarefas concluídas ao longo da sessão, em degraus. Serve à barra lateral e ao Painel. */
export function GraficoTarefas({ sessao, amostras, agora, semTitulo = false, altura }: PropsTarefas) {
  const total = sessao.tasks.length
  const pontos = pontosEntrega(amostras, sessao.tarefasDesde, agora)
  if (!total || pontos.length < 2) return <p className="vazio">Sem tarefas para acompanhar nesta sessão.</p>

  const inicio = pontos[0].t
  const feitas = pontos[pontos.length - 1].v
  const mudancas = pontos.filter((p, i) => i === 0 || p.v !== pontos[i - 1].v)
  return (
    <>
      {!semTitulo && <div className="grafico-titulo">Tarefas concluídas · esta sessão</div>}
      <MiniGrafico
        pontos={pontos} inicio={inicio} fim={agora} topo={total} forma="degrau" cor="var(--serie-2)" altura={altura}
        rotuloValor={inteiro} rotuloDica={(v) => `${v} de ${total}`} rotuloTempo={hora} rotuloInicio={hora(inicio)}
        descricao={`Tarefas concluídas desde ${hora(inicio)}: ${feitas} de ${total}`}
        tabela={{ colunas: ['Horário', 'Concluídas'], linhas: mudancas.map((p) => [hora(p.t), `${p.v} de ${total}`]) }}
      />
    </>
  )
}

/** Soma os minutos em fatias de 5 min, para a tabela não ter 60 linhas. */
function fatias(pontos: Ponto[], inicio: number): [string, string][] {
  const somas = new Map<number, number>()
  for (const p of pontos) {
    const f = inicio + Math.floor((p.t - inicio) / FATIA_TABELA_MS) * FATIA_TABELA_MS
    somas.set(f, (somas.get(f) ?? 0) + p.v)
  }
  return [...somas].map(([f, v]) => [`${hora(f)}–${hora(f + FATIA_TABELA_MS)}`, compacto(v)])
}

function GraficoTokens({ serie, agora }: { serie: SerieUso; agora: number }) {
  const primeiro = Date.parse(serie.inicio)
  const inicio = agora - JANELA_MS
  const pontos = serie.tokens
    .map((v, i) => ({ t: primeiro + i * serie.passoMs, v }))
    .filter((p) => p.t >= inicio)
  const pico = Math.max(0, ...pontos.map((p) => p.v))
  const soma = pontos.reduce((a, p) => a + p.v, 0)
  return (
    <>
      <div className="grafico-titulo">
        Tokens por minuto · última hora, todas as sessões
        <span className="grafico-resumo">{compacto(soma)} na hora · pico {compacto(pico)}/min</span>
      </div>
      <MiniGrafico
        pontos={pontos} inicio={inicio} fim={agora} topo={topoRedondo(pico)} forma="area" cor="var(--serie-1)"
        rotuloValor={compacto} rotuloDica={(v) => `${compacto(v)} tokens`} rotuloTempo={(t) => `minuto das ${hora(t)}`}
        rotuloInicio={hora(inicio)}
        descricao={`Tokens por minuto na última hora: ${compacto(soma)} no total, pico de ${compacto(pico)}`}
        tabela={{ colunas: ['Intervalo', 'Tokens'], linhas: fatias(pontos, primeiro) }}
      />
    </>
  )
}

/** No Painel as tarefas já têm gráfico na página; a barra lateral fica só com os tokens (`soTokens`). */
export function GraficoAoVivo({ sessao, soTokens = false }: { sessao: OfficeState | null; soTokens?: boolean }) {
  const uso = useOfficeStore((s) => s.uso)
  const amostras = useOfficeStore((s) => (sessao ? s.amostras[sessao.sessionId] : undefined)) ?? SEM_AMOSTRAS
  const agora = useAgora(PASSO_MS)
  return (
    <>
      <h2>{soTokens ? 'Esforço, ao vivo' : 'Entregáveis e esforço, ao vivo'}</h2>
      {!soTokens && (sessao
        ? <GraficoTarefas sessao={sessao} amostras={amostras} agora={agora} />
        : <p className="vazio">Nenhuma sessão selecionada.</p>)}
      {uso && !uso.indexando ? <GraficoTokens serie={uso.serie} agora={agora} /> : <Indexando uso={uso} />}
    </>
  )
}
