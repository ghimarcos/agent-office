import type { OfficeAgent, OfficeDepartamento, OfficeState } from '@/types/state'
import { MapaArquivos } from './MapaArquivos'
import { sugerirMelhorias } from './melhorias'

interface Props {
  agente: OfficeAgent
  sessao: OfficeState
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
  nomes: Map<string, string>
}

/** Sugestões tiradas das ações do agente, por regras simples; cada uma diz o número que a disparou. */
function Melhorias({ agente, deptos }: { agente: OfficeAgent; deptos: Map<string, OfficeDepartamento> }) {
  const { sugestoes, motivoVazio } = sugerirMelhorias(agente.acoes ?? [], deptos)
  return (
    <section className="bloco melhorias">
      <header className="bloco-topo">
        <h3>Melhorias para {agente.name}</h3>
        <span className="bloco-resumo">regras simples sobre as ações vistas; cada uma mostra o número que a disparou</span>
      </header>
      {motivoVazio && <p className="vazio">{motivoVazio}</p>}
      <ul>
        {sugestoes.map((s) => (
          <li key={s.id} className="sugestao">
            <strong>{s.titulo}</strong>
            <span>{s.detalhe}</span>
            <small>regra: {s.regra}</small>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** O que abre no "expandir": o mapa só dos arquivos deste agente e as sugestões de melhoria dele. */
export function BlocoAgenteExpandido({ agente, sessao, cores, deptos, nomes }: Props) {
  return (
    <div className="ba-expandido">
      <MapaArquivos
        key={`${sessao.sessionId}:${agente.id}`}
        arquivos={sessao.arquivos ?? []} ativos={sessao.ativos ?? []} filtro={agente.id}
        nomes={nomes} cores={cores} deptos={deptos}
      />
      <Melhorias agente={agente} deptos={deptos} />
    </div>
  )
}
