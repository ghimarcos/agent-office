import { useRef } from 'react'
import type { AcaoAgente, OfficeDepartamento } from '@/types/state'
import { MarcaAcao } from './MarcaAcao'
import { useLargura } from './hooks'
import { contar, porDepartamento, type Contagem, type Marca } from './painelDados'
import { acoesPorMinuto } from './graficosDados'
import { decimal, hora, inteiro, porcento, quantas } from './formato'

/**
 * Três leituras rápidas de um agente, lado a lado: o ritmo (ações por minuto nos
 * últimos 30 min), a divisão por tipo de ação e os departamentos em que mais mexeu.
 * São mostradores, não gráficos de página: o número escrito é a leitura principal e
 * o desenho só dá a forma.
 */

const MINUTOS = 30
const MINUTO_MS = 60_000
const ALTURA_SPARK = 36
const LARGURA_INICIAL = 200
const RAIO_PONTO = 4
const OPACIDADE_AREA = 0.1
/** Da ação mais pesada para a mais leve: a opacidade decresce ao longo da barra. */
const TIPOS: { marca: Marca; campo: keyof Omit<Contagem, 'total'>; opacidade: number; rotulo: string }[] = [
  { marca: 'edicao', campo: 'edicoes', opacidade: 1, rotulo: 'edições' },
  { marca: 'comando', campo: 'comandos', opacidade: 0.72, rotulo: 'comandos' },
  { marca: 'leitura', campo: 'leituras', opacidade: 0.46, rotulo: 'leituras' },
  { marca: 'busca', campo: 'buscas', opacidade: 0.3, rotulo: 'buscas' },
  { marca: 'outra', campo: 'outras', opacidade: 0.18, rotulo: 'outras' },
]
/** Barras demais não se leem em 200 px; o resto soma em "outros". */
const MAX_DEPTOS = 4

interface Props {
  acoes: AcaoAgente[]
  cor: string
  deptos: Map<string, OfficeDepartamento>
  agora: number
}

function Ritmo({ acoes, cor, agora }: { acoes: AcaoAgente[]; cor: string; agora: number }) {
  const caixa = useRef<HTMLDivElement>(null)
  const largura = useLargura(caixa, LARGURA_INICIAL)
  const serie = acoesPorMinuto(acoes, agora, MINUTOS)
  const total = serie.reduce((s, v) => s + v, 0)
  const pico = Math.max(...serie)
  const minutoPico = Math.floor(agora / MINUTO_MS) * MINUTO_MS - (MINUTOS - 1 - serie.indexOf(pico)) * MINUTO_MS
  const passo = (largura - RAIO_PONTO * 2) / (MINUTOS - 1)
  const x = (i: number) => RAIO_PONTO + i * passo
  const y = (v: number) => ALTURA_SPARK - 2 - (pico ? (v / pico) * (ALTURA_SPARK - 6) : 0)
  const linha = `M${serie.map((v, i) => `${x(i)} ${y(v)}`).join('L')}`
  const area = `${linha}L${x(MINUTOS - 1)} ${ALTURA_SPARK}L${x(0)} ${ALTURA_SPARK}Z`
  return (
    <div className="mini">
      <div className="mini-rotulo">Ações por minuto <small>· últimos 30 min</small></div>
      <div className="mini-valor">{decimal(total / MINUTOS)}<small>/min</small></div>
      <div className="mini-spark" ref={caixa}>
        <svg width={largura} height={ALTURA_SPARK} role="img" aria-label={`${quantas(total, 'ação', 'ações')} nos últimos ${MINUTOS} minutos`}>
          <path d={area} style={{ fill: cor, fillOpacity: OPACIDADE_AREA }} />
          <path d={linha} className="traco" style={{ stroke: cor }} />
          <circle cx={x(MINUTOS - 1)} cy={y(serie[MINUTOS - 1])} r={RAIO_PONTO} className="ponto-fim" style={{ fill: cor }} />
        </svg>
      </div>
      <div className="mini-detalhe">
        {total ? `pico de ${quantas(pico, 'ação', 'ações')} às ${hora(minutoPico)}` : 'nenhuma ação nos últimos 30 min'}
      </div>
    </div>
  )
}

function Tipos({ acoes, cor }: { acoes: AcaoAgente[]; cor: string }) {
  const c = contar(acoes)
  const cheios = TIPOS.filter((t) => c[t.campo] > 0)
  const descricao = TIPOS.map((t) => `${c[t.campo]} ${t.rotulo}`).join(', ')
  return (
    <div className="mini">
      <div className="mini-rotulo">Tipo de ação</div>
      <div className="mini-valor">{inteiro(c.total)}<small> {c.total === 1 ? 'ação vista' : 'ações vistas'}</small></div>
      <div className="segmentos" role="img" aria-label={descricao}>
        {cheios.map((t) => <i key={t.marca} style={{ flex: c[t.campo], background: cor, opacity: t.opacidade }} title={`${c[t.campo]} ${t.rotulo}`} />)}
        {!c.total && <i className="segmento-vazio" />}
      </div>
      <ul className="mini-legenda">
        {TIPOS.map((t) => (
          <li key={t.marca}><MarcaAcao marca={t.marca} cor="var(--muted)" /><b>{inteiro(c[t.campo])}</b> {t.rotulo}</li>
        ))}
      </ul>
    </div>
  )
}

function Deptos({ acoes, deptos }: { acoes: AcaoAgente[]; deptos: Map<string, OfficeDepartamento> }) {
  const fatias = porDepartamento(acoes, deptos)
  const total = fatias.reduce((s, f) => s + f.n, 0)
  const comDepto = fatias.filter((f) => f.chave !== '').length
  const principais = fatias.slice(0, MAX_DEPTOS)
  const outros = fatias.slice(MAX_DEPTOS).reduce((s, f) => s + f.n, 0)
  const maximo = Math.max(1, ...principais.map((f) => f.n))
  return (
    <div className="mini">
      <div className="mini-rotulo">Departamentos tocados</div>
      <div className="mini-valor">{inteiro(comDepto)}<small> {comDepto === 1 ? 'departamento' : 'departamentos'}</small></div>
      {total ? (
        <div className="mini-deptos">
          {principais.map((f) => (
            <div className="mini-depto" key={f.chave || 'sem'} title={`${f.nome}: ${f.n} de ${total} ações`}>
              <span className="mini-depto-nome">{f.nome}</span>
              <span className="mini-depto-trilho"><i style={{ width: `${(f.n / maximo) * 100}%`, background: f.cor }} /></span>
              <span className="mini-depto-valor">{porcento(f.n / total)}</span>
            </div>
          ))}
          {outros > 0 && <div className="mini-detalhe">+ {quantas(outros, 'ação', 'ações')} em outros departamentos</div>}
        </div>
      ) : <div className="mini-detalhe">nenhuma ação para dividir por departamento</div>}
    </div>
  )
}

export function MiniGraficosAgente({ acoes, cor, deptos, agora }: Props) {
  return (
    <div className="minis">
      <Ritmo acoes={acoes} cor={cor} agora={agora} />
      <Tipos acoes={acoes} cor={cor} />
      <Deptos acoes={acoes} deptos={deptos} />
    </div>
  )
}
