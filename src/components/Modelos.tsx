import { useOfficeStore } from '@/store/useOfficeStore'
import type { ModeloUso } from '@/types/state'
import { Indexando } from './Indexando'
import { compacto, inteiro, nomeModelo, porcento } from './formato'

/** Além disso, o resto vira "Outros" — barra demais não se lê em 300 px. */
const MAX_MODELOS = 5

type Medida = 'tokens' | 'mensagens'

/** Os maiores na medida escolhida; o que sobra soma em "Outros". */
function topo(modelos: ModeloUso[], medida: Medida): { nome: string; titulo: string; valor: number }[] {
  const ordem = [...modelos].sort((a, b) => b[medida] - a[medida])
  const principais = ordem.slice(0, MAX_MODELOS).map((m) => ({
    nome: nomeModelo(m.modelo),
    titulo: `${m.modelo}: ${inteiro(m.tokens)} tokens · ${inteiro(m.mensagens)} mensagens`,
    valor: m[medida],
  }))
  const resto = ordem.slice(MAX_MODELOS).reduce((a, m) => a + m[medida], 0)
  return resto ? [...principais, { nome: 'Outros', titulo: 'Outros modelos somados', valor: resto }] : principais
}

function Barras({ titulo, linhas, formatar }: {
  titulo: string
  linhas: ReturnType<typeof topo>
  formatar: (v: number) => string
}) {
  const maximo = Math.max(1, ...linhas.map((l) => l.valor))
  return (
    <div className="barras">
      <div className="barras-titulo">{titulo}</div>
      {linhas.map((l, i) => (
        <div className={`barra-linha ${i === 0 ? 'lider' : ''}`} key={l.nome} title={l.titulo}>
          <span className="barra-nome">{l.nome}</span>
          <span className="barra-trilho"><i style={{ width: `${(l.valor / maximo) * 100}%` }} /></span>
          <span className="barra-valor">{formatar(l.valor)}</span>
        </div>
      ))}
    </div>
  )
}

export function Modelos() {
  const uso = useOfficeStore((s) => s.uso)
  if (!uso || uso.indexando) return <><h2>Modelo mais usado</h2><Indexando uso={uso} /></>
  if (!uso.modelos.length) return <><h2>Modelo mais usado</h2><p className="vazio">Nenhum consumo nos últimos 30 dias.</p></>

  const total = uso.modelos.reduce((a, m) => a + m.tokens, 0)
  const lider = uso.modelos[0]
  return (
    <>
      <h2>Modelo mais usado · 30 dias</h2>
      <p className="destaque">
        <strong>{nomeModelo(lider.modelo)}</strong> lidera com {porcento(total ? lider.tokens / total : 0)} dos tokens
      </p>
      <Barras titulo="Por tokens" linhas={topo(uso.modelos, 'tokens')} formatar={compacto} />
      <Barras titulo="Por mensagens" linhas={topo(uso.modelos, 'mensagens')} formatar={inteiro} />
    </>
  )
}
