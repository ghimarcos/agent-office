import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useLargura } from './hooks'

/**
 * Gráfico de uma série só, em SVG, do tamanho da barra lateral: linha de 2 px,
 * grade de traço fino, mira que acha o ponto mais próximo e a mesma leitura no
 * teclado (setas). Sempre com a tabela ao lado — a dica nunca é o único jeito de
 * ler um valor.
 */

export interface Ponto {
  t: number
  v: number
  /** Liga ao ponto anterior em linha reta mesmo no degrau: o meio do trecho não foi observado. */
  direto?: boolean
}

export interface TabelaGrafico {
  colunas: [string, string]
  linhas: [string, string][]
}

interface Props {
  pontos: Ponto[]
  inicio: number
  fim: number
  /** Topo do eixo Y, já redondo. */
  topo: number
  forma: 'degrau' | 'area'
  /** Cor da série (variável CSS). */
  cor: string
  rotuloValor: (v: number) => string
  rotuloDica: (v: number) => string
  rotuloTempo: (t: number) => string
  /** Rótulo do começo do eixo X; o fim é sempre "agora". */
  rotuloInicio: string
  /** O que o gráfico mostra, para leitor de tela. */
  descricao: string
  tabela: TabelaGrafico
  /** Altura da área do gráfico, em px; a barra lateral usa a padrão, o Painel pede mais. */
  altura?: number
}

const ALTURA_PLOT = 64
const MARGEM_TOPO = 8
const FAIXA_X = 18
const MARGEM_ESQ = 44
const MARGEM_DIR = 8
const DISTANCIA_ROTULO_Y = 6
const LARGURA_INICIAL = 260
const RAIO_PONTO = 4
const LARGURA_DICA = 132
const OPACIDADE_AREA = 0.1

/** Arredonda para cima num número redondo: 1, 2 ou 5 × 10^k. */
export function topoRedondo(v: number): number {
  if (v <= 0) return 1
  const ordem = 10 ** Math.floor(Math.log10(v))
  const passo = [1, 2, 5, 10].find((p) => p * ordem >= v) ?? 10
  return passo * ordem
}

function caminho(xy: { x: number; y: number; direto?: boolean }[], forma: Props['forma']): string {
  if (!xy.length) return ''
  const [p0, ...resto] = xy
  const passos = resto.map((p) => (forma === 'degrau' && !p.direto ? `H${p.x}V${p.y}` : `L${p.x} ${p.y}`))
  return `M${p0.x} ${p0.y}${passos.join('')}`
}

function maisProximo(xy: { x: number }[], px: number): number {
  return xy.reduce((melhor, p, i) => (Math.abs(p.x - px) < Math.abs(xy[melhor].x - px) ? i : melhor), 0)
}

export function MiniGrafico(props: Props) {
  const { pontos, inicio, fim, topo, forma, cor } = props
  const caixa = useRef<HTMLDivElement>(null)
  const largura = useLargura(caixa, LARGURA_INICIAL)
  const [foco, setFoco] = useState<number | null>(null)

  const alturaPlot = props.altura ?? ALTURA_PLOT
  const larguraPlot = Math.max(1, largura - MARGEM_ESQ - MARGEM_DIR)
  const base = MARGEM_TOPO + alturaPlot
  const direita = largura - MARGEM_DIR
  const x = (t: number) => MARGEM_ESQ + ((t - inicio) / Math.max(1, fim - inicio)) * larguraPlot
  const y = (v: number) => base - (Math.min(v, topo) / topo) * alturaPlot
  const xy = pontos.map((p) => ({ x: x(p.t), y: y(p.v), direto: p.direto }))
  const linha = caminho(xy, forma)
  const area = xy.length ? `${linha}L${xy[xy.length - 1].x} ${base}L${xy[0].x} ${base}Z` : ''
  const indice = foco !== null && foco < xy.length ? foco : null
  const marca = indice !== null ? xy[indice] : xy[xy.length - 1]

  const aoMover = (e: PointerEvent<SVGSVGElement>) => {
    if (!xy.length) return
    setFoco(maisProximo(xy, e.clientX - e.currentTarget.getBoundingClientRect().left))
  }
  const aoTeclar = (e: KeyboardEvent<SVGSVGElement>) => {
    const ultimo = xy.length - 1
    if (e.key === 'ArrowLeft') setFoco((f) => Math.max(0, (f ?? ultimo) - 1))
    else if (e.key === 'ArrowRight') setFoco((f) => Math.min(ultimo, (f ?? ultimo) + 1))
    else return
    e.preventDefault()
  }

  return (
    <figure className="mini-grafico">
      <div className="mini-caixa" ref={caixa}>
        <svg
          width={largura} height={base + FAIXA_X} role="img" aria-label={props.descricao} tabIndex={0}
          onPointerMove={aoMover} onPointerLeave={() => setFoco(null)}
          onFocus={() => setFoco(xy.length - 1)} onBlur={() => setFoco(null)} onKeyDown={aoTeclar}
        >
          <line className="grade" x1={MARGEM_ESQ} x2={direita} y1={MARGEM_TOPO} y2={MARGEM_TOPO} />
          <line className="eixo" x1={MARGEM_ESQ} x2={direita} y1={base} y2={base} />
          <text className="rotulo-y" x={MARGEM_ESQ - DISTANCIA_ROTULO_Y} y={MARGEM_TOPO + 3}>{props.rotuloValor(topo)}</text>
          <text className="rotulo-y" x={MARGEM_ESQ - DISTANCIA_ROTULO_Y} y={base + 3}>0</text>
          <text className="rotulo-x" x={MARGEM_ESQ} y={base + 14}>{props.rotuloInicio}</text>
          <text className="rotulo-x fim" x={direita} y={base + 14}>agora</text>
          {forma === 'area' && <path d={area} style={{ fill: cor, fillOpacity: OPACIDADE_AREA }} />}
          <path d={linha} className="traco" style={{ stroke: cor }} />
          {indice !== null && <line className="mira" x1={xy[indice].x} x2={xy[indice].x} y1={MARGEM_TOPO} y2={base} />}
          {marca && <circle className="ponto-fim" cx={marca.x} cy={marca.y} r={RAIO_PONTO} style={{ fill: cor }} />}
        </svg>
        {indice !== null && (
          <div className="grafico-dica" style={{ left: Math.min(Math.max(0, xy[indice].x - LARGURA_DICA / 2), largura - LARGURA_DICA), width: LARGURA_DICA }}>
            <i style={{ background: cor }} />
            <strong>{props.rotuloDica(pontos[indice].v)}</strong>
            <span>{props.rotuloTempo(pontos[indice].t)}</span>
          </div>
        )}
      </div>
      <details className="tabela-grafico">
        <summary>ver em tabela</summary>
        <table>
          <thead><tr><th>{props.tabela.colunas[0]}</th><th>{props.tabela.colunas[1]}</th></tr></thead>
          <tbody>
            {props.tabela.linhas.map(([a, b], i) => <tr key={i}><td>{a}</td><td>{b}</td></tr>)}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
