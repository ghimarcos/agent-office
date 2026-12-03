import { useState, type CSSProperties } from 'react'
import type { OfficeAgent, OfficeDepartamento, OfficeState } from '@/types/state'
import type { Conclusao } from './conclusoes'
import { AlvoAcao, Avatar, ChipDepto, SeloEstado } from './PainelPecas'
import { ListaAcoes } from './ListaAcoes'
import { MiniGraficosAgente } from './MiniGraficosAgente'
import { LinhaDoTempo } from './LinhaDoTempo'
import { BlocoAgenteExpandido } from './BlocoAgenteExpandido'
import { ritmo, rotuloPapel } from './painelDados'
import { estaAtivo } from './estadoAgente'
import { compacto, decimal, duracao, hora, quantas } from './formato'

/**
 * Tudo de um agente num bloco só: quem é e o que lhe foi pedido, o que faz agora, o
 * ritmo em três mostradores, a linha do tempo dele, as últimas ações, as conclusões
 * dele e, ao expandir, o mapa dos arquivos que tocou e as sugestões de melhoria.
 */

/** Quantas ações o bloco lista; a linha do tempo e o mapa têm o resto. */
const ULTIMAS_NO_BLOCO = 8
/** Quantas conclusões o bloco lista; a seção da página tem as outras. */
const CONCLUSOES_NO_BLOCO = 5
const TAREFA_ORQUESTRADOR = 'Conversa principal: recebe o pedido, delega aos especialistas e junta a entrega.'
/** Como fica o "Estado" quando o agente não está mexendo em nada. */
const ESTADO_PARADO: Record<string, (quando: string) => string> = {
  done: (q) => `concluído às ${q}`,
  checkpoint: (q) => `pensando desde ${q}`,
  idle: (q) => `aguardando desde ${q}`,
}

interface Props {
  agente: OfficeAgent
  sessao: OfficeState
  cor: string
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
  nomes: Map<string, string>
  agora: number
  tokens: number | null
  /** Só as deste agente. */
  conclusoes: Conclusao[]
  /** Lado a lado: sem mini-gráficos nem linha do tempo, para caber em meia tela. */
  compacto: boolean
  /** null quando o agente ainda não tem transcript para abrir. */
  aoVerPensamento: (() => void) | null
}

function Stat({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="ba-stat" title={detalhe}>
      <span className="ba-stat-rotulo">{rotulo}</span>
      <span className="ba-stat-valor">{valor}</span>
    </div>
  )
}

function Cabeca({ agente, cor, tokens }: { agente: OfficeAgent; cor: string; tokens: number | null }) {
  const r = ritmo(agente.acoes ?? [])
  return (
    <header className="ba-cabeca">
      <Avatar nome={agente.name} cor={cor} />
      <span className="ba-quem">
        <strong>{agente.name}</strong>
        <small>{rotuloPapel(agente)}</small>
      </span>
      <SeloEstado status={agente.status} />
      <div className="ba-stats">
        <Stat
          rotulo="trabalhando" valor={r ? duracao(r.ultima - r.primeira) : '—'}
          detalhe={r ? `da 1ª à última ação vista (${hora(r.primeira)}–${hora(r.ultima)})` : 'nenhuma ação vista'}
        />
        <Stat
          rotulo="ações/min" valor={r?.porMinuto ? decimal(r.porMinuto) : '—'}
          detalhe={r && !r.porMinuto ? 'menos de 1 min de dados' : 'ações por minuto entre a 1ª e a última vista'}
        />
        <Stat
          rotulo="tokens" valor={tokens !== null ? compacto(tokens) : '—'}
          detalhe={tokens === null ? 'ainda sem consumo indexado' : 'todas as chamadas do papel nesta conversa'}
        />
      </div>
    </header>
  )
}

/** O que o Orquestrador pediu a este agente (`description` do subagent). */
function Tarefa({ agente }: { agente: OfficeAgent }) {
  const texto = agente.role === 'orquestrador' ? TAREFA_ORQUESTRADOR : agente.description
  return (
    <p className={`ba-tarefa ${texto ? '' : 'vazia'}`}>
      <span className="ba-rotulo">Tarefa delegada</span>
      {texto ?? 'Sem descrição registrada — ainda não foi acionado nesta demanda.'}
    </p>
  )
}

function Agora({ agente, deptos, agora }: { agente: OfficeAgent; deptos: Map<string, OfficeDepartamento>; agora: number }) {
  const acoes = agente.acoes ?? []
  const ultima = acoes[acoes.length - 1]
  if (!ultima) {
    return (
      <p className="ba-parado">
        {agente.tool ? <span className="ba-parado-ultima"><span className="ferramenta">{agente.tool}</span>{agente.detail}</span> : 'Nenhuma ação vista ainda.'}
      </p>
    )
  }
  if (!estaAtivo(agente.status)) {
    const texto = (ESTADO_PARADO[agente.status] ?? ESTADO_PARADO.idle)(hora(Date.parse(ultima.at)))
    return (
      <div className="ba-parado">
        <strong>{texto}</strong>
        <span className="ba-parado-ultima">última ação: <span className="ferramenta">{ultima.tool}</span><AlvoAcao acao={ultima} /></span>
      </div>
    )
  }
  return (
    <>
      <div className="ba-agora-alvo"><span className="ferramenta">{ultima.tool}</span><AlvoAcao acao={ultima} /></div>
      <div className="ba-agora-meta">
        <ChipDepto chave={ultima.departamento} deptos={deptos} />
        <span className="agora-tempo ativo">há {duracao(agora - Date.parse(ultima.at))}</span>
      </div>
    </>
  )
}

function Conclusoes({ lista }: { lista: Conclusao[] }) {
  if (!lista.length) return <p className="vazio">nenhuma ainda</p>
  return (
    <ol className="ba-lista-conclusoes">
      {lista.slice(-CONCLUSOES_NO_BLOCO).reverse().map((c) => (
        <li key={c.id} className={c.final ? 'final' : ''}>
          <time>{hora(Date.parse(c.at))}</time>
          <span><strong>{c.titulo}</strong> {c.texto}</span>
        </li>
      ))}
    </ol>
  )
}

export function BlocoAgente({ agente, sessao, cor, cores, deptos, nomes, agora, tokens, conclusoes, compacto, aoVerPensamento }: Props) {
  const [expandido, setExpandido] = useState(false)
  const acoes = agente.acoes ?? []
  const ativo = estaAtivo(agente.status)
  const ultimas = acoes.slice(-ULTIMAS_NO_BLOCO).reverse()
  const estilo = { '--cor-agente': cor } as CSSProperties

  return (
    <article className={`bloco-agente ${ativo ? 'ativo' : ''} ${compacto ? 'compacto' : ''}`} style={estilo} aria-label={`Bloco de ${agente.name}`}>
      <Cabeca agente={agente} cor={cor} tokens={tokens} />
      <Tarefa agente={agente} />

      <section className="ba-agora">
        <div className="ba-rotulo">{ativo ? 'Agora' : 'Estado'}</div>
        <Agora agente={agente} deptos={deptos} agora={agora} />
      </section>

      {!compacto && <MiniGraficosAgente acoes={acoes} cor={cor} deptos={deptos} agora={agora} />}
      {!compacto && <LinhaDoTempo agentes={[agente]} cores={cores} deptos={deptos} agora={agora} inicioSessao={null} compacta />}

      <section className="ba-ultimas">
        <div className="ba-rotulo">Últimas ações <small>· {quantas(acoes.length, 'vista', 'vistas')} no total</small></div>
        <ListaAcoes acoes={ultimas} deptos={deptos} />
      </section>

      <section className="ba-conclusoes">
        <div className="ba-rotulo">
          Conclusões dele {conclusoes.length > 0 && <small>· {quantas(conclusoes.length, 'registrada', 'registradas')}</small>}
        </div>
        <Conclusoes lista={conclusoes} />
      </section>

      {expandido && <BlocoAgenteExpandido agente={agente} sessao={sessao} cores={cores} deptos={deptos} nomes={nomes} />}

      <footer className="ba-rodape">
        <button type="button" className="botao-link" onClick={() => setExpandido((v) => !v)} aria-expanded={expandido}>
          {expandido ? 'recolher' : 'expandir · arquivos dele e melhorias'}
        </button>
        {aoVerPensamento && <button type="button" className="botao-link" onClick={aoVerPensamento}>ver pensamento</button>}
      </footer>
    </article>
  )
}
