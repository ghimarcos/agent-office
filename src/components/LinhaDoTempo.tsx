import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { AcaoAgente, OfficeAgent, OfficeDepartamento } from '@/types/state'
import { useLargura } from './hooks'
import { Forma, MarcaAcao } from './MarcaAcao'
import { COR_SEM_DEPTO, ORDEM_MARCAS, ROTULO_MARCA, marcaDa } from './painelDados'
import { hora, horaCompleta, quantas } from './formato'

/**
 * Uma faixa por agente no mesmo eixo de tempo: dá para comparar quem trabalhou quando
 * e em quê. A forma da marca é o tipo de ação; a cor, o departamento. O ponteiro só
 * precisa chegar perto de uma marca, as setas fazem o mesmo, e a tabela tem tudo.
 */

const MINUTO_MS = 60_000
const HORA_MS = 60 * MINUTO_MS
/** Janela mínima: abaixo disso o eixo vira um borrão de marcas. */
const JANELA_MIN_MS = 5 * MINUTO_MS
const ALTURA_FAIXA = 34
const FAIXA_X = 22
const MARGEM_ESQ = 132
/** Dentro do bloco de um agente não há coluna de nomes: a faixa começa quase na borda. */
const MARGEM_ESQ_COMPACTA = 8
const MARGEM_DIR = 16
const MARGEM_TOPO = 6
const RAIO = 5
const RAIO_FOCO = 9
const RAIO_AVATAR = 6
/** O ponteiro acha a marca a até esta distância, em px. */
const ALCANCE = 14
const LARGURA_INICIAL = 900
const LARGURA_DICA = 280
const DISTANCIA_DICA = 12
const PASSOS_EIXO_MIN = [1, 2, 5, 10, 15, 30, 60]
const MAX_MARCAS_EIXO = 7
/** Rótulo do eixo perto demais do "agora" sai, para não encavalar. */
const FOLGA_AGORA = 44
const MAX_LINHAS_TABELA = 150

interface Faixa { agente: OfficeAgent; acoes: AcaoAgente[] }
/** O foco guarda a ação, não a posição: a janela anda e as posições mudam a cada segundo. */
interface Foco { agente: string; id: string }
interface Posicao { faixa: number; indice: number }

interface Props {
  agentes: OfficeAgent[]
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
  agora: number
  /** Primeira mensagem da conversa, se o índice de consumo já souber. */
  inicioSessao: number | null
  /** Dentro do bloco de um agente: sem a coluna de nomes e sem a moldura de bloco. */
  compacta?: boolean
}

/** Onde cada coisa cai no desenho. */
interface Geometria {
  largura: number
  direita: number
  /** Onde as faixas começam: depois dos nomes, ou quase na borda no modo compacto. */
  esq: number
  /** Desenha o avatar e o nome de cada faixa. */
  nomes: boolean
  base: number
  x: (t: number) => number
  y: (faixa: number) => number
}

/** A última hora, ou desde o começo da sessão se ela for mais nova. */
function janela(agora: number, inicioSessao: number | null, agentes: OfficeAgent[]): number {
  const primeira = Math.min(...agentes.flatMap((a) => (a.acoes ?? []).map((x) => Date.parse(x.at))))
  const desde = inicioSessao !== null && Number.isFinite(inicioSessao)
    ? inicioSessao
    : Number.isFinite(primeira) ? primeira : agora - HORA_MS
  return Math.min(agora - JANELA_MIN_MS, Math.max(agora - HORA_MS, desde))
}

function marcasDoEixo(inicio: number, fim: number): number[] {
  const minutos = (fim - inicio) / MINUTO_MS
  const passo = (PASSOS_EIXO_MIN.find((p) => minutos / p <= MAX_MARCAS_EIXO) ?? 60) * MINUTO_MS
  const marcas: number[] = []
  for (let t = Math.ceil(inicio / passo) * passo; t < fim; t += passo) marcas.push(t)
  return marcas
}

const corDe = (a: AcaoAgente, deptos: Map<string, OfficeDepartamento>) =>
  (a.departamento && deptos.get(a.departamento)?.cor) || COR_SEM_DEPTO

function maisProximo(xs: number[], px: number): number {
  return xs.reduce((melhor, x, i) => (melhor < 0 || Math.abs(x - px) < Math.abs(xs[melhor] - px) ? i : melhor), -1)
}

function Legenda({ faixas, deptos }: { faixas: Faixa[]; deptos: Map<string, OfficeDepartamento> }) {
  const presentes = new Set(faixas.flatMap((f) => f.acoes.map((a) => a.departamento ?? '')))
  const lista = [...deptos.values()].filter((d) => presentes.has(d.chave))
  return (
    <div className="lt-legenda">
      <span className="lt-legenda-grupo">
        {ORDEM_MARCAS.map((m) => <span key={m}><MarcaAcao marca={m} cor="var(--muted)" />{ROTULO_MARCA[m]}</span>)}
      </span>
      <span className="lt-legenda-grupo">
        {lista.map((d) => <span key={d.chave}><i className="amostra" style={{ background: d.cor }} />{d.nome}</span>)}
        {presentes.has('') && <span><i className="amostra" style={{ background: COR_SEM_DEPTO }} />sem departamento</span>}
      </span>
    </div>
  )
}

/** A tabela só é montada aberta: o Painel redesenha a cada segundo. */
function Tabela({ faixas, deptos }: { faixas: Faixa[]; deptos: Map<string, OfficeDepartamento> }) {
  const [aberta, setAberta] = useState(false)
  return (
    <details className="tabela-grafico" onToggle={(e) => setAberta(e.currentTarget.open)}>
      <summary>ver em tabela</summary>
      {aberta && <LinhasTabela faixas={faixas} deptos={deptos} />}
    </details>
  )
}

function LinhasTabela({ faixas, deptos }: { faixas: Faixa[]; deptos: Map<string, OfficeDepartamento> }) {
  const linhas = faixas
    .flatMap((f) => f.acoes.map((a) => ({ a, nome: f.agente.name })))
    .sort((x, y) => y.a.at.localeCompare(x.a.at))
    .slice(0, MAX_LINHAS_TABELA)
  return (
    <table>
      <thead><tr><th>Hora</th><th>Agente</th><th>Tipo</th><th>Ferramenta</th><th>Alvo</th><th>Departamento</th></tr></thead>
      <tbody>
        {linhas.map(({ a, nome }) => (
          <tr key={a.id}>
            <td>{horaCompleta(Date.parse(a.at))}</td><td>{nome}</td><td>{ROTULO_MARCA[marcaDa(a)]}</td>
            <td>{a.tool}</td><td className="mono">{a.alvo || '—'}</td>
            <td>{a.departamento ? deptos.get(a.departamento)?.nome ?? a.departamento : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Onde a ação focada está agora; null se ela saiu da janela (ou o agente do filtro). */
function posicaoDe(foco: Foco | null, faixas: Faixa[]): Posicao | null {
  if (!foco) return null
  const faixa = faixas.findIndex((f) => f.agente.id === foco.agente)
  const indice = faixa >= 0 ? faixas[faixa].acoes.findIndex((a) => a.id === foco.id) : -1
  return indice >= 0 ? { faixa, indice } : null
}

/** Ponteiro e teclado escolhem a mesma coisa: a marca mais perto, numa faixa. */
function useFoco(faixas: Faixa[], g: Geometria) {
  const [foco, setFoco] = useState<Foco | null>(null)
  const valido = posicaoDe(foco, faixas)
  const xsDa = (i: number) => faixas[i].acoes.map((a) => g.x(Date.parse(a.at)))
  const focar = (faixa: number, indice: number) =>
    setFoco({ agente: faixas[faixa].agente.id, id: faixas[faixa].acoes[indice].id })

  const aoMover = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.floor((e.clientY - r.top - MARGEM_TOPO) / ALTURA_FAIXA)
    if (i < 0 || i >= faixas.length) return setFoco(null)
    const xs = xsDa(i)
    const k = maisProximo(xs, e.clientX - r.left)
    if (k >= 0 && Math.abs(xs[k] - (e.clientX - r.left)) <= ALCANCE) focar(i, k)
    else setFoco(null)
  }

  const aoTeclar = (e: KeyboardEvent<SVGSVGElement>) => {
    if (!valido) return
    const passo = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key]
    const salto = ({ ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key]
    if (!passo && !salto) return
    e.preventDefault()
    if (passo) {
      const n = faixas[valido.faixa].acoes.length
      return focar(valido.faixa, Math.min(n - 1, Math.max(0, valido.indice + passo)))
    }
    const f = Math.min(faixas.length - 1, Math.max(0, valido.faixa + salto))
    const k = maisProximo(xsDa(f), xsDa(valido.faixa)[valido.indice])
    if (k >= 0) focar(f, k)
  }

  const aoFocar = () => {
    const f = faixas.findIndex((fx) => fx.acoes.length)
    if (f >= 0) focar(f, faixas[f].acoes.length - 1)
    else setFoco(null)
  }

  return { valido, aoMover, aoTeclar, aoFocar, limpar: () => setFoco(null) }
}

function Faixas({ faixas, cores, deptos, g }: {
  faixas: Faixa[]
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
  g: Geometria
}) {
  return (
    <>
      {faixas.map((f, i) => (
        <g key={f.agente.id}>
          <line className="faixa-linha" x1={g.esq} x2={g.direita} y1={g.y(i)} y2={g.y(i)} />
          {g.nomes && <circle cx={RAIO_AVATAR + 2} cy={g.y(i)} r={RAIO_AVATAR} fill={cores.get(f.agente.id) ?? COR_SEM_DEPTO} />}
          {g.nomes && <text className="faixa-nome" x={RAIO_AVATAR * 2 + 8} y={g.y(i) + 4}>{f.agente.name}</text>}
          {!f.acoes.length && <text className="faixa-vazia" x={g.esq + 8} y={g.y(i) - 8}>sem ações nesta janela</text>}
          {f.acoes.map((a) => (
            <Forma key={a.id} marca={marcaDa(a)} x={g.x(Date.parse(a.at))} y={g.y(i)} r={RAIO} cor={corDe(a, deptos)} anel />
          ))}
        </g>
      ))}
    </>
  )
}

/** Valor primeiro (o alvo), depois o que, quando, quem e onde. */
function Dica({ acao, agente, deptos, g, faixa, ultimaFaixa }: {
  acao: AcaoAgente
  agente: OfficeAgent
  deptos: Map<string, OfficeDepartamento>
  g: Geometria
  faixa: number
  ultimaFaixa: boolean
}) {
  const fx = g.x(Date.parse(acao.at))
  const fy = g.y(faixa)
  const posicao = ultimaFaixa
    ? { bottom: g.base + FAIXA_X - fy + DISTANCIA_DICA }
    : { top: fy + DISTANCIA_DICA }
  return (
    <div
      className="grafico-dica lt-dica"
      style={{ left: Math.min(Math.max(0, fx - LARGURA_DICA / 2), g.largura - LARGURA_DICA), width: LARGURA_DICA, ...posicao }}
    >
      <i style={{ background: corDe(acao, deptos) }} />
      <strong className="mono">{acao.alvo || acao.tool}</strong>
      <span>{acao.tool} · {ROTULO_MARCA[marcaDa(acao)]} · {horaCompleta(Date.parse(acao.at))}</span>
      <span>{agente.name} · {acao.departamento ? deptos.get(acao.departamento)?.nome : 'sem departamento'}</span>
    </div>
  )
}

export function LinhaDoTempo({ agentes, cores, deptos, agora, inicioSessao, compacta = false }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const largura = useLargura(caixa, LARGURA_INICIAL)
  const inicio = janela(agora, inicioSessao, agentes)
  const faixas: Faixa[] = agentes.map((agente) => ({
    agente, acoes: (agente.acoes ?? []).filter((a) => Date.parse(a.at) >= inicio),
  }))
  const direita = largura - MARGEM_DIR
  const esq = compacta ? MARGEM_ESQ_COMPACTA : MARGEM_ESQ
  const g: Geometria = {
    largura, direita, esq, nomes: !compacta, base: MARGEM_TOPO + faixas.length * ALTURA_FAIXA,
    x: (t) => esq + ((t - inicio) / (agora - inicio)) * (direita - esq),
    y: (i) => MARGEM_TOPO + i * ALTURA_FAIXA + ALTURA_FAIXA / 2,
  }
  const { valido, aoMover, aoTeclar, aoFocar, limpar } = useFoco(faixas, g)
  const focada = valido ? faixas[valido.faixa].acoes[valido.indice] : null
  const total = faixas.reduce((s, f) => s + f.acoes.length, 0)
  const eixo = marcasDoEixo(inicio, agora).filter((t) => direita - g.x(t) > FOLGA_AGORA)

  return (
    <figure className={compacta ? 'linha-tempo compacta' : 'bloco linha-tempo'}>
      <header className="bloco-topo">
        <h3>Linha do tempo</h3>
        <span className="bloco-resumo">desde {hora(inicio)} · {quantas(total, 'ação', 'ações')} · passe o mouse ou use as setas</span>
      </header>
      <Legenda faixas={faixas} deptos={deptos} />
      <div className="lt-caixa" ref={caixa}>
        <svg
          width={largura} height={g.base + FAIXA_X} role="img" tabIndex={0}
          aria-label={`Ações de ${faixas.length} agentes desde ${hora(inicio)}: ${total} no total`}
          onPointerMove={aoMover} onPointerLeave={limpar} onKeyDown={aoTeclar} onFocus={aoFocar} onBlur={limpar}
        >
          {eixo.map((t) => <line key={t} className="grade" x1={g.x(t)} x2={g.x(t)} y1={MARGEM_TOPO} y2={g.base} />)}
          <Faixas faixas={faixas} cores={cores} deptos={deptos} g={g} />
          <line className="eixo" x1={g.esq} x2={direita} y1={g.base} y2={g.base} />
          {eixo.map((t) => <text key={t} className="rotulo-x" x={g.x(t)} y={g.base + 15}>{hora(t)}</text>)}
          <text className="rotulo-x fim" x={direita} y={g.base + 15}>agora</text>
          {focada && valido && (
            <>
              <line className="mira" x1={g.x(Date.parse(focada.at))} x2={g.x(Date.parse(focada.at))} y1={MARGEM_TOPO} y2={g.base} />
              <circle className="marca-foco" cx={g.x(Date.parse(focada.at))} cy={g.y(valido.faixa)} r={RAIO_FOCO} />
            </>
          )}
        </svg>
        {focada && valido && (
          <Dica acao={focada} agente={faixas[valido.faixa].agente} deptos={deptos} g={g}
            faixa={valido.faixa} ultimaFaixa={valido.faixa === faixas.length - 1} />
        )}
      </div>
      <Tabela faixas={faixas} deptos={deptos} />
    </figure>
  )
}
