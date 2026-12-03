import type { AcaoAgente, OfficeDepartamento } from '@/types/state'
import { MarcaAcao } from './MarcaAcao'
import { COR_SEM_DEPTO, marcaDa, nomeDe, pastaDe } from './painelDados'
import { horaCompleta } from './formato'

/**
 * As ações de um agente em linhas curtas: a marca (a forma é o tipo, a cor o
 * departamento), a hora com segundos, a ferramenta e o alvo. Edição pesa mais que
 * leitura: ganha fundo e o nome do arquivo em negrito (CSS de `.acao-linha.edicao`).
 */
export function ListaAcoes({ acoes, deptos }: { acoes: AcaoAgente[]; deptos: Map<string, OfficeDepartamento> }) {
  if (!acoes.length) return <p className="vazio">Nenhuma ação vista ainda.</p>
  return (
    <ol className="lista-acoes">
      {acoes.map((a) => {
        const marca = marcaDa(a)
        const cor = (a.departamento && deptos.get(a.departamento)?.cor) || COR_SEM_DEPTO
        return (
          <li key={a.id} className={`acao-linha ${marca}`}>
            <MarcaAcao marca={marca} cor={cor} />
            <time>{horaCompleta(Date.parse(a.at))}</time>
            <span className="ferramenta">{a.tool}</span>
            <span className="acao-alvo" title={a.alvo}>
              {a.arquivo ? <><strong>{nomeDe(a.alvo)}</strong> <small>{pastaDe(a.alvo)}</small></> : a.alvo || '—'}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
