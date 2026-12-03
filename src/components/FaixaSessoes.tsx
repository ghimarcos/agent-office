import type { KeyboardEvent } from 'react'
import { useOfficeStore, type AmostraEntrega } from '@/store/useOfficeStore'
import type { OfficeState, UsoState } from '@/types/state'
import { estimarEntrega } from './ritmoEntrega'
import { estaAtivo } from './estadoAgente'
import { inicial, nomeDe, ultimaAcaoDaSessao } from './painelDados'
import { compacto, duracao, inteiro, quantas } from './formato'

/**
 * A faixa do topo do Painel: um cartão por sessão viva, com números e a última ação,
 * e o botão que põe duas sessões lado a lado. Clicar num cartão escolhe a sessão.
 */

const SEM_AMOSTRAS: AmostraEntrega[] = []

interface Props {
  sessoes: OfficeState[]
  selecionada: string
  agora: number
  ladoALado: boolean
  /** A sessão do lado direito no modo lado a lado, se houver outra viva. */
  segunda: OfficeState | null
  aoSelecionar: (id: string) => void
  aoAlternarLadoALado: () => void
  aoEscolherSegunda: (id: string) => void
}

function prazo(sessao: OfficeState, amostras: AmostraEntrega[], agora: number): string {
  if (!sessao.tasks.length) return 'sem tarefas registradas'
  const e = estimarEntrega(sessao.tasks, amostras, sessao.tarefasDesde, agora)
  if (e.faltaMs === 0) return 'todas concluídas'
  if (e.faltaMs === null) return 'prazo: calculando…'
  return `entrega em ~${duracao(e.faltaMs)}`
}

function tokensDa(uso: UsoState | null, sessao: OfficeState): string {
  if (!uso || uso.indexando) return '…'
  const r = uso.sessoes[sessao.sessionId]
  return r ? compacto(r.total) : '—'
}

function UltimaAcao({ sessao, agora }: { sessao: OfficeState; agora: number }) {
  const u = ultimaAcaoDaSessao(sessao)
  if (!u) return <div className="sessao-ultima vazio">nenhuma ação vista ainda</div>
  return (
    <div className="sessao-ultima" title={u.acao.alvo}>
      <span className="ferramenta">{u.acao.tool}</span>
      <span className="sessao-alvo">{u.acao.arquivo ? nomeDe(u.acao.alvo) : u.acao.alvo || '—'}</span>
      <span className="sessao-quem">{u.agente.name} · há {duracao(agora - Date.parse(u.acao.at))}</span>
    </div>
  )
}

function CartaoSessao({ sessao, selecionada, agora, aoSelecionar }: {
  sessao: OfficeState
  selecionada: boolean
  agora: number
  aoSelecionar: () => void
}) {
  const uso = useOfficeStore((s) => s.uso)
  const amostras = useOfficeStore((s) => s.amostras[sessao.sessionId]) ?? SEM_AMOSTRAS
  const trabalhando = sessao.agents.filter((a) => estaAtivo(a.status)).length
  const feitas = sessao.tasks.filter((t) => t.status === 'completed').length
  const rodando = sessao.status === 'running'
  const corEstado = rodando ? 'var(--busy)' : 'var(--off)'
  const aoTeclar = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    aoSelecionar()
  }
  return (
    <article
      className={`sessao ${selecionada ? 'selecionada' : ''}`} role="button" tabIndex={0} aria-pressed={selecionada}
      onClick={aoSelecionar} onKeyDown={aoTeclar} title={sessao.cwd}
    >
      <div className="sessao-topo">
        {sessao.logo ? <img className="sessao-logo" src={sessao.logo} alt="" /> : <span className="sessao-inicial">{inicial(sessao.project)}</span>}
        <span className="sessao-nome">
          <strong>{sessao.project}</strong>
          <small>{sessao.branch ? `branch ${sessao.branch}` : 'sem branch'}</small>
        </span>
        <span className={`selo-estado ${rodando ? 'ativo' : ''}`} style={{ color: corEstado }}>
          <i style={{ background: corEstado }} />{rodando ? 'trabalhando' : 'parada'}
        </span>
      </div>
      <dl className="sessao-numeros">
        <div><dt>agentes</dt><dd>{inteiro(trabalhando)}<small>/{inteiro(sessao.agents.length)} trabalhando</small></dd></div>
        <div>
          <dt>tarefas</dt>
          <dd>{inteiro(feitas)}<small>/{inteiro(sessao.tasks.length)} feitas</small></dd>
          <dd className="sessao-prazo">{prazo(sessao, amostras, agora)}</dd>
        </div>
        <div><dt>tokens</dt><dd>{tokensDa(uso, sessao)}</dd></div>
      </dl>
      <UltimaAcao sessao={sessao} agora={agora} />
    </article>
  )
}

export function FaixaSessoes({ sessoes, selecionada, agora, ladoALado, segunda, aoSelecionar, aoAlternarLadoALado, aoEscolherSegunda }: Props) {
  const outras = sessoes.filter((s) => s.sessionId !== selecionada)
  const daParaComparar = outras.length > 0
  return (
    <section className="faixa-sessoes" aria-label="Sessões vivas">
      <div className="faixa-topo">
        <h2 className="painel-titulo">Sessões vivas <small>{quantas(sessoes.length, 'sessão', 'sessões')} · clique para escolher</small></h2>
        <div className="faixa-acoes">
          {ladoALado && outras.length > 1 && (
            <label className="faixa-escolha">
              ao lado de
              <select value={segunda?.sessionId ?? ''} onChange={(e) => aoEscolherSegunda(e.target.value)}>
                {outras.map((s) => <option key={s.sessionId} value={s.sessionId}>{s.project}</option>)}
              </select>
            </label>
          )}
          <button
            type="button" className={`botao-link ${ladoALado ? 'ativo' : ''}`} disabled={!daParaComparar}
            aria-pressed={ladoALado} onClick={aoAlternarLadoALado}
            title={daParaComparar ? 'Duas sessões ao mesmo tempo, cada uma com os blocos dos seus agentes' : 'Precisa de pelo menos duas sessões vivas'}
          >
            {ladoALado ? 'uma sessão só' : 'lado a lado'}
          </button>
          {!daParaComparar && <small className="faixa-nota">só uma sessão viva: o lado a lado precisa de duas</small>}
        </div>
      </div>
      <div className="sessoes">
        {sessoes.map((s) => (
          <CartaoSessao key={s.sessionId} sessao={s} selecionada={s.sessionId === selecionada} agora={agora} aoSelecionar={() => aoSelecionar(s.sessionId)} />
        ))}
      </div>
    </section>
  )
}
