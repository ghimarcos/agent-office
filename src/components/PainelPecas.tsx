// Peças pequenas do Painel que se repetem: o círculo do agente, o selo de estado,
// o chip do departamento e a trilha do caminho do arquivo.
import type { AcaoAgente, AgentStatus, OfficeDepartamento } from '@/types/state'
import { COR_ESTADO, ROTULO_ESTADO, estaAtivo } from './estadoAgente'
import { COR_SEM_DEPTO, inicial, trilha } from './painelDados'

export function Avatar({ nome, cor, pequeno = false }: { nome: string; cor: string; pequeno?: boolean }) {
  return (
    <span className={`avatar ${pequeno ? 'pequeno' : ''}`} style={{ background: cor }} title={pequeno ? nome : undefined}>
      {inicial(nome)}
    </span>
  )
}

/** Ponto + nome: o estado nunca depende só da cor. */
export function SeloEstado({ status }: { status: AgentStatus }) {
  return (
    <span className={`selo-estado ${estaAtivo(status) ? 'ativo' : ''}`} style={{ color: COR_ESTADO[status] }}>
      <i style={{ background: COR_ESTADO[status] }} />
      {ROTULO_ESTADO[status]}
    </span>
  )
}

export function ChipDepto({ chave, deptos }: { chave: string | null; deptos: Map<string, OfficeDepartamento> }) {
  const d = chave ? deptos.get(chave) : undefined
  return (
    <span className="chip-depto">
      <i style={{ background: d?.cor ?? COR_SEM_DEPTO }} />
      {d?.nome ?? 'sem departamento'}
    </span>
  )
}

/** templates › cadastros › index.html, com o nome do arquivo em destaque. */
export function Trilha({ caminho }: { caminho: string }) {
  const { pastas, nome } = trilha(caminho)
  return (
    <span className="trilha" title={caminho}>
      {pastas.length > 0 && <span className="trilha-pastas">{pastas.join(' › ')} ›</span>}
      <strong className="trilha-nome">{nome}</strong>
    </span>
  )
}

/** O alvo de uma ação: a trilha, se for arquivo; o padrão ou a descrição, se não. */
export function AlvoAcao({ acao }: { acao: AcaoAgente }) {
  if (acao.arquivo) return <Trilha caminho={acao.alvo} />
  return <span className="alvo-texto" title={acao.alvo}>{acao.alvo || '—'}</span>
}
