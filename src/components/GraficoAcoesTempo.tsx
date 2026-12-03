import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { OfficeAgent } from '@/types/state'
import { useLargura } from './hooks'
import { topoRedondo } from './MiniGrafico'
import { acoesNoTempo, resumoAcoesNoTempo, type ColunaTempo } from './graficosDados'
import { COR_SEM_DEPTO } from './painelDados'
import { hora, inteiro, quantas } from './formato'

/**
 * Colunas empilhadas: cada fatia de tempo é uma coluna, cada agente um segmento na
 * cor dele, sempre na ordem fixa do time, com 2 px de fundo entre os segmentos. A
 * dica lista todos os agentes da fatia; as setas andam entre as fatias; a tabela
 * tem tudo.
 */

const ALTURA_PLOT = 120
const MARGEM_TOPO = 8
const FAIXA_X = 20
const MARGEM_ESQ = 36
const MARGEM_DIR = 12
const LARGURA_COLUNA_MAX = 24
/** Fração do espaço da coluna que a barra ocupa; o resto é ar. */
const OCUPACAO = 0.7
const GAP = 2
const RAIO_TOPO = 4
const LARGURA_INICIAL = 600
const LARGURA_DICA = 210
/** Rótulo em toda coluna encavala; no máximo este tanto. */
const MAX_ROTULOS_X = 7
const DISTANCIA_ROTULO_Y = 6

interface Props {
  agentes: OfficeAgent[]
  cores: Map<string, string>
  agora: number
}

interface Pilha {
  id: string
  y: number
  h: number
  cor: string
  ultimo: boolean
}

/** Retângulo com só o topo arredondado: a base, no eixo ou no vão, fica reta. */
function topoArredondado(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RAIO_TOPO, w / 2, h / 2)
  return `M${x} ${y + h}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h}Z`
}

/** Os segmentos de uma coluna, de baixo para cima, já em px; o vão sai do segmento de cima. */
function empilhar(c: ColunaTempo, agentes: OfficeAgent[], cores: Map<string, string>, escala: (v: number) => number, base: number): Pilha[] {
  const presentes = agentes.filter((a) => (c.porAgente[a.id] ?? 0) > 0)
  let acumulado = 0
  return presentes.map((a, i) => {
    const n = c.porAgente[a.id]
    const yTopo = base - escala(acumulado + n)
    const yBase = base - escala(acumulado)
    acumulado += n
    return { id: a.id, y: yTopo, h: Math.max(0, yBase - yTopo - (i > 0 ? GAP : 0)), cor: cores.get(a.id) ?? COR_SEM_DEPTO, ultimo: i === presentes.length - 1 }
  })
}

function Legenda({ agentes, cores }: { agentes: OfficeAgent[]; cores: Map<string, string> }) {
  return (
    <div className="legenda-grafico">
      {agentes.map((a) => (
        <span key={a.id}><i className="amostra" style={{ background: cores.get(a.id) ?? COR_SEM_DEPTO }} />{a.name}</span>
      ))}
    </div>
  )
}

function Dica({ coluna, passoMs, agentes, cores, esquerda }: {
  coluna: ColunaTempo
  passoMs: number
  agentes: OfficeAgent[]
  cores: Map<string, string>
  esquerda: number
}) {
  return (
    <div className="grafico-dica" style={{ left: esquerda, top: 0, width: LARGURA_DICA }}>
      <strong>{quantas(coluna.total, 'ação', 'ações')}</strong>
      <span>{hora(coluna.t)}–{hora(coluna.t + passoMs)}</span>
      {agentes.filter((a) => coluna.porAgente[a.id]).map((a) => (
        <span key={a.id} className="dica-serie">
          <i style={{ background: cores.get(a.id) ?? COR_SEM_DEPTO }} />
          <b>{inteiro(coluna.porAgente[a.id])}</b> {a.name}
        </span>
      ))}
    </div>
  )
}

export function GraficoAcoesTempo({ agentes, cores, agora }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const largura = useLargura(caixa, LARGURA_INICIAL)
  const [foco, setFoco] = useState<number | null>(null)
  const serie = acoesNoTempo(agentes, agora)
  const { colunas, passoMs } = serie
  const comAcoes = agentes.filter((a) => colunas.some((c) => c.porAgente[a.id]))
  const topo = topoRedondo(Math.max(0, ...colunas.map((c) => c.total)))
  const base = MARGEM_TOPO + ALTURA_PLOT
  const direita = largura - MARGEM_DIR
  const slot = Math.max(1, direita - MARGEM_ESQ) / Math.max(1, colunas.length)
  const w = Math.min(LARGURA_COLUNA_MAX, slot * OCUPACAO)
  const x = (i: number) => MARGEM_ESQ + i * slot + (slot - w) / 2
  const escala = (v: number) => (v / topo) * ALTURA_PLOT
  const passoRotulo = Math.ceil(colunas.length / MAX_ROTULOS_X)
  const indice = foco !== null && foco < colunas.length ? foco : null
  const meio = topo % 2 === 0 ? topo / 2 : null

  const aoMover = (e: PointerEvent<SVGSVGElement>) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - MARGEM_ESQ) / slot)
    setFoco(i >= 0 && i < colunas.length ? i : null)
  }
  const aoTeclar = (e: KeyboardEvent<SVGSVGElement>) => {
    const ultimo = colunas.length - 1
    if (e.key === 'ArrowLeft') setFoco((f) => Math.max(0, (f ?? ultimo) - 1))
    else if (e.key === 'ArrowRight') setFoco((f) => Math.min(ultimo, (f ?? ultimo) + 1))
    else return
    e.preventDefault()
  }

  return (
    <figure className="grafico-colunas">
      <Legenda agentes={comAcoes} cores={cores} />
      <div className="gc-caixa" ref={caixa}>
        <svg
          width={largura} height={base + FAIXA_X} role="img" tabIndex={0}
          aria-label={`Ações por agente desde ${hora(serie.inicio)}, em fatias de ${passoMs / 60_000} min`}
          onPointerMove={aoMover} onPointerLeave={() => setFoco(null)}
          onFocus={() => setFoco(colunas.length - 1)} onBlur={() => setFoco(null)} onKeyDown={aoTeclar}
        >
          <line className="grade" x1={MARGEM_ESQ} x2={direita} y1={MARGEM_TOPO} y2={MARGEM_TOPO} />
          {meio !== null && <line className="grade" x1={MARGEM_ESQ} x2={direita} y1={base - escala(meio)} y2={base - escala(meio)} />}
          <line className="eixo" x1={MARGEM_ESQ} x2={direita} y1={base} y2={base} />
          <text className="rotulo-y" x={MARGEM_ESQ - DISTANCIA_ROTULO_Y} y={MARGEM_TOPO + 3}>{inteiro(topo)}</text>
          {meio !== null && <text className="rotulo-y" x={MARGEM_ESQ - DISTANCIA_ROTULO_Y} y={base - escala(meio) + 3}>{inteiro(meio)}</text>}
          <text className="rotulo-y" x={MARGEM_ESQ - DISTANCIA_ROTULO_Y} y={base + 3}>0</text>
          {indice !== null && <rect className="gc-realce" x={MARGEM_ESQ + indice * slot} y={MARGEM_TOPO} width={slot} height={ALTURA_PLOT} />}
          {colunas.map((c, i) => (
            <g key={c.t}>
              {empilhar(c, agentes, cores, escala, base).map((p) => (p.ultimo
                ? <path key={p.id} d={topoArredondado(x(i), p.y, w, p.h)} fill={p.cor} />
                : <rect key={p.id} x={x(i)} y={p.y} width={w} height={p.h} fill={p.cor} />))}
            </g>
          ))}
          {colunas.map((c, i) => i % passoRotulo === 0 && (
            <text key={c.t} className="rotulo-x" x={x(i) + w / 2} y={base + 14}>{hora(c.t)}</text>
          ))}
        </svg>
        {indice !== null && (
          <Dica coluna={colunas[indice]} passoMs={passoMs} agentes={agentes} cores={cores}
            esquerda={Math.min(Math.max(0, x(indice) + w / 2 - LARGURA_DICA / 2), largura - LARGURA_DICA)} />
        )}
      </div>
      <figcaption className="grafico-frase">{resumoAcoesNoTempo(serie, agentes)}</figcaption>
      <details className="tabela-grafico">
        <summary>ver em tabela</summary>
        <table>
          <thead><tr><th>Fatia</th>{comAcoes.map((a) => <th key={a.id}>{a.name}</th>)}<th>Total</th></tr></thead>
          <tbody>
            {[...colunas].reverse().map((c) => (
              <tr key={c.t}>
                <td>{hora(c.t)}–{hora(c.t + passoMs)}</td>
                {comAcoes.map((a) => <td key={a.id}>{inteiro(c.porAgente[a.id] ?? 0)}</td>)}
                <td>{inteiro(c.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
