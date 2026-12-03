import type { Marca } from './painelDados'

/**
 * A forma de cada tipo de ação, a mesma na linha do tempo, nos cartões e no mapa:
 * leitura é um círculo claro, edição um círculo cheio, comando um quadrado, busca um
 * losango vazado e o resto um triângulo. A forma diz o tipo; a cor, o departamento.
 */

/** Leitura é um anel com fundo bem claro: lado a lado com a edição (cheia), a diferença salta. */
const OPACIDADE_LEITURA = 0.16
const TRACO_VAZADO = 1.5
/** O anel na cor do fundo que separa marcas sobrepostas. */
const ANEL = 2
const RAIO_GLIFO = 4.5

interface PropsForma {
  marca: Marca
  x: number
  y: number
  r: number
  cor: string
  /** Desenha o anel na cor do fundo (marcas que podem se sobrepor). */
  anel?: boolean
}

function losango(x: number, y: number, r: number): string {
  return `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`
}

function triangulo(x: number, y: number, r: number): string {
  return `M${x} ${y - r}L${x + r} ${y + r * 0.8}L${x - r} ${y + r * 0.8}Z`
}

function Corpo({ marca, x, y, r, cor }: Omit<PropsForma, 'anel'>) {
  if (marca === 'edicao') return <circle cx={x} cy={y} r={r} fill={cor} />
  if (marca === 'leitura') {
    return <circle cx={x} cy={y} r={r - TRACO_VAZADO / 2} fill={cor} fillOpacity={OPACIDADE_LEITURA} stroke={cor} strokeWidth={TRACO_VAZADO} />
  }
  if (marca === 'comando') return <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} rx={1.5} fill={cor} />
  if (marca === 'busca') return <path d={losango(x, y, r)} fill="none" stroke={cor} strokeWidth={TRACO_VAZADO} />
  return <path d={triangulo(x, y, r)} fill={cor} />
}

export function Forma({ anel, ...props }: PropsForma) {
  return (
    <>
      {anel && <circle cx={props.x} cy={props.y} r={props.r + ANEL} className="marca-anel" />}
      <Corpo {...props} />
    </>
  )
}

/** A forma solta, do tamanho de uma letra, para listas e legendas. */
export function MarcaAcao({ marca, cor }: { marca: Marca; cor: string }) {
  const lado = RAIO_GLIFO * 2 + 2
  return (
    <svg className="marca-glifo" width={lado} height={lado} viewBox={`${-lado / 2} ${-lado / 2} ${lado} ${lado}`} aria-hidden="true">
      <Corpo marca={marca} x={0} y={0} r={RAIO_GLIFO} cor={cor} />
    </svg>
  )
}
