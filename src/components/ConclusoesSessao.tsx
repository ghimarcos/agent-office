import type { Conclusao } from './conclusoes'
import { Avatar } from './PainelPecas'
import { COR_SEM_DEPTO } from './painelDados'
import { dataCurta, hora, quantas } from './formato'

/** A seção da página lista só as últimas; o bloco de cada agente tem as dele. */
const MAX_NA_PAGINA = 20

/** Só a hora se foi hoje; com a data se veio gravada de outro dia. */
function quando(at: string, agora: number): string {
  const t = Date.parse(at)
  return new Date(t).toDateString() === new Date(agora).toDateString() ? hora(t) : `${dataCurta(t)} ${hora(t)}`
}

/** O registro de conclusões da sessão: tarefas fechadas e agentes que terminaram, da mais recente para a mais antiga. */
export function ConclusoesSessao({ lista, cores, agora }: { lista: Conclusao[]; cores: Map<string, string>; agora: number }) {
  const ultimas = lista.slice(-MAX_NA_PAGINA).reverse()
  const resumo = lista.length
    ? `${quantas(lista.length, 'registrada', 'registradas')} nesta sessão · as ${Math.min(MAX_NA_PAGINA, lista.length)} últimas`
    : 'tarefas fechadas e agentes que terminaram, como o painel vê a cada snapshot'
  return (
    <section className="bloco conclusoes-sessao">
      <header className="bloco-topo">
        <h3>Conclusões</h3>
        <span className="bloco-resumo">{resumo}</span>
      </header>
      {!ultimas.length && <p className="vazio">Nenhuma conclusão registrada ainda nesta sessão.</p>}
      <ol className="lista-conclusoes">
        {ultimas.map((c) => (
          <li key={c.id} className={c.final ? 'final' : ''}>
            <time>{quando(c.at, agora)}</time>
            {c.agente
              ? <Avatar nome={c.agenteNome ?? c.agente} cor={cores.get(c.agente) ?? COR_SEM_DEPTO} pequeno />
              : <span className="avatar pequeno sem" aria-hidden="true">·</span>}
            <span className="lc-quem">{c.agenteNome ?? 'sessão'}</span>
            <span className="lc-texto" title={c.texto}><strong>{c.titulo}</strong> {c.texto}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
