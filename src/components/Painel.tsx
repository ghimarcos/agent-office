import { useEffect, useRef, useState } from 'react'
import { useOfficeStore } from '@/store/useOfficeStore'
import type { OfficeAgent, OfficeDepartamento, OfficeState, ResumoSessaoUso, UsoState } from '@/types/state'
import type { Conclusao } from './conclusoes'
import { useAgora } from './hooks'
import { FaixaSessoes } from './FaixaSessoes'
import { IndicadoresPainel } from './IndicadoresPainel'
import { GraficosSessao } from './GraficosSessao'
import { BlocoAgente } from './BlocoAgente'
import { ConclusoesSessao } from './ConclusoesSessao'
import { coresDosAgentes, inicial, mapaDeptos, tokensDoAgente } from './painelDados'
import { estaAtivo } from './estadoAgente'
import { inteiro } from './formato'
import './painel.css'
import './graficos.css'
import './blocos.css'

/** O "há 12 s" anda de segundo em segundo. */
const PASSO_MS = 1000
const SEM_CONCLUSOES: Conclusao[] = []

/** O que todas as partes do Painel precisam saber de uma sessão. */
interface Contexto {
  sessao: OfficeState
  agentes: OfficeAgent[]
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
  nomes: Map<string, string>
  resumo: ResumoSessaoUso | undefined
  conclusoes: Conclusao[]
  agora: number
}

function montarContexto(sessao: OfficeState, uso: UsoState | null, conclusoes: Conclusao[], agora: number): Contexto {
  return {
    sessao,
    agentes: sessao.agents,
    cores: coresDosAgentes(sessao.agents),
    deptos: mapaDeptos(sessao.departamentos),
    nomes: new Map(sessao.agents.map((a) => [a.id, a.name])),
    resumo: uso?.sessoes[sessao.sessionId],
    conclusoes,
    agora,
  }
}

function SemSessao({ conectado }: { conectado: boolean }) {
  return (
    <div className="painel">
      <div className="painel-vazio">
        {conectado
          ? <p>Nenhuma sessão ativa do Claude Code agora.</p>
          : <><p>Sem conexão com o watcher.</p><p>Confira se o <code>npm run dev</code> está rodando.</p></>}
      </div>
    </div>
  )
}

/** Um bloco por agente, na ordem do time. */
function Blocos({ ctx, compacto }: { ctx: Contexto; compacto: boolean }) {
  const abrirTranscript = useOfficeStore((s) => s.abrirTranscript)
  return (
    <div className="blocos">
      {ctx.agentes.map((a) => (
        <BlocoAgente
          key={a.id} agente={a} sessao={ctx.sessao} cor={ctx.cores.get(a.id) ?? 'var(--off)'} cores={ctx.cores}
          deptos={ctx.deptos} nomes={ctx.nomes} agora={ctx.agora} tokens={tokensDoAgente(a, ctx.resumo)}
          conclusoes={ctx.conclusoes.filter((c) => c.agente === a.id)} compacto={compacto}
          aoVerPensamento={a.agentId ? () => abrirTranscript(a.agentId!, a.name) : null}
        />
      ))}
    </div>
  )
}

/** A sessão inteira: indicadores, gráficos, os blocos dos agentes e as conclusões. */
function VisaoSessao({ ctx }: { ctx: Contexto }) {
  return (
    <>
      <IndicadoresPainel sessao={ctx.sessao} agora={ctx.agora} />
      <GraficosSessao sessao={ctx.sessao} agentes={ctx.agentes} cores={ctx.cores} deptos={ctx.deptos} resumo={ctx.resumo} agora={ctx.agora} />
      <section>
        <h2 className="painel-titulo">
          Agentes <small>um bloco por agente: tarefa, o que faz agora, ritmo, linha do tempo, últimas ações e conclusões</small>
        </h2>
        <Blocos ctx={ctx} compacto={false} />
      </section>
      <ConclusoesSessao lista={ctx.conclusoes} cores={ctx.cores} agora={ctx.agora} />
    </>
  )
}

function CabecaLado({ sessao }: { sessao: OfficeState }) {
  const trabalhando = sessao.agents.filter((a) => estaAtivo(a.status)).length
  const feitas = sessao.tasks.filter((t) => t.status === 'completed').length
  return (
    <header className="lado-topo">
      {sessao.logo ? <img className="sessao-logo" src={sessao.logo} alt="" /> : <span className="sessao-inicial">{inicial(sessao.project)}</span>}
      <span className="sessao-nome">
        <strong>{sessao.project}</strong>
        <small>{sessao.branch ? `branch ${sessao.branch}` : 'sem branch'}</small>
      </span>
      <span className="lado-numeros">
        {inteiro(trabalhando)}/{inteiro(sessao.agents.length)} agentes trabalhando · {inteiro(feitas)}/{inteiro(sessao.tasks.length)} tarefas feitas
      </span>
    </header>
  )
}

/** Duas sessões ao mesmo tempo, cada uma só com os blocos dos seus agentes. */
function LadoALado({ esquerda, direita }: { esquerda: Contexto; direita: Contexto }) {
  return (
    <div className="lado-a-lado">
      {[esquerda, direita].map((ctx) => (
        <section className="lado" key={ctx.sessao.sessionId} aria-label={`Sessão ${ctx.sessao.project}`}>
          <CabecaLado sessao={ctx.sessao} />
          <Blocos ctx={ctx} compacto />
        </section>
      ))}
    </div>
  )
}

/**
 * A segunda visualização: plana, sem pixel art. As sessões vivas no topo, a sessão
 * escolhida resumida em números e gráficos, e um bloco por agente com tudo dele junto.
 */
export function Painel({ sessao }: { sessao: OfficeState | null }) {
  const sessions = useOfficeStore((s) => s.sessions)
  const conectado = useOfficeStore((s) => s.connected)
  const uso = useOfficeStore((s) => s.uso)
  const registro = useOfficeStore((s) => s.conclusoes)
  const select = useOfficeStore((s) => s.select)
  const agora = useAgora(PASSO_MS)
  const [ladoALado, setLadoALado] = useState(false)
  const [segundaId, setSegundaId] = useState<string | null>(null)
  const rolagem = useRef<HTMLDivElement>(null)

  const outras = sessions.filter((s) => s.sessionId !== sessao?.sessionId)
  const segunda = outras.find((s) => s.sessionId === segundaId) ?? outras[0] ?? null
  const temSegunda = segunda !== null
  // Troca de sessão volta ao topo; a outra sessão sumir desfaz o lado a lado.
  useEffect(() => { rolagem.current?.scrollTo({ top: 0 }) }, [sessao?.sessionId])
  useEffect(() => { if (!temSegunda) setLadoALado(false) }, [temSegunda])

  if (!sessao) return <SemSessao conectado={conectado} />

  const ctx = montarContexto(sessao, uso, registro[sessao.sessionId] ?? SEM_CONCLUSOES, agora)
  const comparando = ladoALado && segunda !== null

  return (
    <div className="painel" ref={rolagem}>
      <div className="painel-conteudo">
        {!conectado && <div className="painel-aviso">Sem conexão com o watcher: mostrando o último estado recebido.</div>}
        <FaixaSessoes
          sessoes={sessions} selecionada={sessao.sessionId} agora={agora} ladoALado={comparando} segunda={segunda}
          aoSelecionar={select} aoAlternarLadoALado={() => setLadoALado((v) => !v)} aoEscolherSegunda={setSegundaId}
        />
        {comparando
          ? <LadoALado esquerda={ctx} direita={montarContexto(segunda, uso, registro[segunda.sessionId] ?? SEM_CONCLUSOES, agora)} />
          : <VisaoSessao ctx={ctx} />}
      </div>
    </div>
  )
}
