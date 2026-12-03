import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useLargura } from './hooks'

/**
 * Barras horizontais em SVG: uma linha por categoria, a barra em segmentos (edições
 * e leituras, por exemplo) separados por 2 px de fundo, o valor escrito na ponta e a
 * dica com a quebra ao passar o mouse ou andar com as setas. A cor é da categoria
 * (departamento, agente); a opacidade separa os segmentos. Sempre com a tabela ao lado.
 */

export interface Segmento {
  valor: number
  /** 1 no segmento principal; menor no secundário (as leituras ao lado das edições). */
  opacidade: number
  rotulo: string
}

export interface LinhaBarra {
  chave: string
  nome: string
  cor: string
  segmentos: Segmento[]
  /** O que vai escrito na ponta da barra. */
  valor: string
  /** Linhas da dica: o valor primeiro, o resto depois. */
  dica: string[]
}

interface Props {
  linhas: LinhaBarra[]
  /** O que o gráfico mostra, para leitor de tela. */
  descricao: string
  tabela: { colunas: string[]; linhas: string[][] }
}

const ALTURA_LINHA = 26
const ESPESSURA = 12
const MARGEM_TOPO = 4
/** Cabe "Integrações TOTVS" inteiro a 12 px. */
const LARGURA_NOME = 136
const LARGURA_VALOR = 116
const GAP = 2
const RAIO_PONTA = 4
const LARGURA_INICIAL = 480
/** Largura média de um caractere do nome a 12 px — para encurtar sem medir. */
const LARGURA_CHAR = 6.4
const LARGURA_DICA = 230
const DISTANCIA_TEXTO = 8

function encurtar(nome: string, maxPx: number): string {
  const max = Math.max(3, Math.floor(maxPx / LARGURA_CHAR))
  return nome.length > max ? nome.slice(0, max - 1) + '…' : nome
}

/** Retângulo com só a ponta direita arredondada: a base, junto ao eixo, fica reta. */
function pontaArredondada(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RAIO_PONTA, w / 2, h / 2)
  return `M${x} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x}Z`
}

interface Pedaco { seg: Segmento; x: number; w: number }

/** Onde cada segmento cheio começa e quanto mede, já com o vão de 2 px entre eles. */
function pedacos(segmentos: Segmento[], x0: number, largura: number, maximo: number): Pedaco[] {
  const cheios = segmentos.filter((s) => s.valor > 0)
  const saida: Pedaco[] = []
  let x = x0
  cheios.forEach((seg, i) => {
    const vao = i > 0 ? GAP : 0
    const w = Math.max(0, (seg.valor / maximo) * largura - vao)
    saida.push({ seg, x: x + vao, w })
    x += vao + w
  })
  return saida
}

function Barra({ linha, x0, largura, y, maximo }: { linha: LinhaBarra; x0: number; largura: number; y: number; maximo: number }) {
  const partes = pedacos(linha.segmentos, x0, largura, maximo)
  if (!partes.length) return <line className="bh-vazio" x1={x0} x2={x0 + largura} y1={y + ESPESSURA / 2} y2={y + ESPESSURA / 2} />
  return (
    <>
      {partes.map((p, i) => (i === partes.length - 1
        ? <path key={p.seg.rotulo} d={pontaArredondada(p.x, y, p.w, ESPESSURA)} fill={linha.cor} fillOpacity={p.seg.opacidade} />
        : <rect key={p.seg.rotulo} x={p.x} y={y} width={p.w} height={ESPESSURA} fill={linha.cor} fillOpacity={p.seg.opacidade} />))}
    </>
  )
}

function Dica({ linha, topo, largura }: { linha: LinhaBarra; topo: number; largura: number }) {
  const [primeira, ...resto] = linha.dica
  return (
    <div className="grafico-dica" style={{ left: Math.min(LARGURA_NOME, Math.max(0, largura - LARGURA_DICA)), top: topo, width: LARGURA_DICA }}>
      <i style={{ background: linha.cor }} />
      <strong>{primeira}</strong>
      {resto.map((t) => <span key={t}>{t}</span>)}
    </div>
  )
}

export function BarrasHorizontais({ linhas, descricao, tabela }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const largura = useLargura(caixa, LARGURA_INICIAL)
  const [foco, setFoco] = useState<number | null>(null)
  const total = (l: LinhaBarra) => l.segmentos.reduce((s, g) => s + g.valor, 0)
  const maximo = Math.max(1, ...linhas.map(total))
  const larguraBarra = Math.max(40, largura - LARGURA_NOME - LARGURA_VALOR)
  const altura = MARGEM_TOPO * 2 + linhas.length * ALTURA_LINHA
  const y = (i: number) => MARGEM_TOPO + i * ALTURA_LINHA + (ALTURA_LINHA - ESPESSURA) / 2
  const indice = foco !== null && foco < linhas.length ? foco : null

  const aoMover = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.floor((e.clientY - r.top - MARGEM_TOPO) / ALTURA_LINHA)
    setFoco(i >= 0 && i < linhas.length ? i : null)
  }
  const aoTeclar = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowUp') setFoco((f) => Math.max(0, (f ?? 0) - 1))
    else if (e.key === 'ArrowDown') setFoco((f) => Math.min(linhas.length - 1, (f ?? -1) + 1))
    else return
    e.preventDefault()
  }

  return (
    <figure className="barras-h">
      <div className="bh-caixa" ref={caixa}>
        <svg
          width={largura} height={altura} role="img" aria-label={descricao} tabIndex={0}
          onPointerMove={aoMover} onPointerLeave={() => setFoco(null)}
          onFocus={() => setFoco(0)} onBlur={() => setFoco(null)} onKeyDown={aoTeclar}
        >
          <line className="eixo" x1={LARGURA_NOME} x2={LARGURA_NOME} y1={MARGEM_TOPO} y2={altura - MARGEM_TOPO} />
          {linhas.map((l, i) => (
            <g key={l.chave} className={indice === i ? 'bh-linha foco' : 'bh-linha'}>
              {indice === i && <rect className="bh-realce" x={0} y={y(i) - (ALTURA_LINHA - ESPESSURA) / 2} width={largura} height={ALTURA_LINHA} />}
              <text className="bh-nome" x={LARGURA_NOME - DISTANCIA_TEXTO} y={y(i) + ESPESSURA - 2}>{encurtar(l.nome, LARGURA_NOME - DISTANCIA_TEXTO * 2)}</text>
              <Barra linha={l} x0={LARGURA_NOME} largura={larguraBarra} y={y(i)} maximo={maximo} />
              <text className="bh-valor" x={LARGURA_NOME + (total(l) / maximo) * larguraBarra + DISTANCIA_TEXTO} y={y(i) + ESPESSURA - 2}>{l.valor}</text>
            </g>
          ))}
        </svg>
        {indice !== null && <Dica linha={linhas[indice]} topo={y(indice) + ESPESSURA + 4} largura={largura} />}
      </div>
      <details className="tabela-grafico">
        <summary>ver em tabela</summary>
        <table>
          <thead><tr>{tabela.colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {tabela.linhas.map((linha, i) => <tr key={i}>{linha.map((v, j) => <td key={j}>{v}</td>)}</tr>)}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
