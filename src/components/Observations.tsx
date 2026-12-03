import { useEffect, useRef, useState } from 'react'
import { useOfficeStore } from '../store/useOfficeStore'
import { agentKey, providerLabels, statusLabels, qualityLabels, providers } from '../observability/contract'
import type { Observation, ConversationUsage, RequestUsage, TextField } from '../observability/contract'
import { formatMoney, summarizeRequests, tokenTotal } from '../observability/metrics'
import { demoEvents, fixture } from '../observability/fixtures'
import { MAX_PAYLOAD } from '../observability/validate'
import { RETENTION_MS } from '../observability/ledger'
import './observations.css'
import { Communication } from './Communication'
import { Planner } from './Planner'

const value = (field: TextField, fallback: string) => field.value || fallback
const time = (at: string) => new Date(at).toLocaleString('pt-BR', { timeZoneName: 'short' })
const sourceLabel = { manual: 'manual', 'official-telemetry': 'telemetria encaminhada', synthetic: 'SINTÉTICO', 'agent-bridge': 'publicado pelo agente via MCP' }
function TextDetail({ label, field, fallback }: { label: string; field: TextField; fallback: string }) {
  return <div className="obs-text"><h4>{label}</h4><p>{value(field, fallback)}</p><small>Fonte: {sourceLabel[field.source]} · {field.availability === 'available' ? 'fornecido explicitamente' : 'indisponível na origem'}</small></div>
}
function RequestMetrics({ row }: { row: RequestUsage }) {
  const { usage: u, cost: c } = row
  const staleRate = c.tariff && Date.now() > Date.parse(c.tariff.validUntil)
  const staleFx = c.exchange && Date.now() > Date.parse(c.exchange.validUntil)
  return <details className="obs-request">
    <summary>{u.requestId ?? row.eventId} · {tokenTotal(u.tokens) ?? '—'} tokens · {qualityLabels[u.quality]}</summary>
    <p>{u.scope === 'request' ? 'Requisição' : 'Agregado da conversa'} · {u.model} · cobertura {u.coverage === 'complete' ? 'completa declarada' : 'parcial'} · {time(u.at)}</p>
    <p>Fonte: {u.source} · Agente: {row.agentId} · Execução: {row.runId ?? 'indisponível'}</p>
    <dl className="obs-numbers">{(['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning'] as const).map(k => <div key={k}><dt>{k}</dt><dd>{u.tokens[k] ?? 'Indisponível'} <small>{u.tokens[k] === undefined ? '' : qualityLabels[u.quality]}</small></dd></div>)}</dl>
    <p>{u.tokens.semantics === 'openai' ? 'Cache integra input; reasoning integra output. Total = input + output.' : u.tokens.semantics === 'anthropic' ? 'Cache é adicional a input; reasoning integra output. Total = input + output + cacheRead + cacheWrite.' : 'Somente total agregado fornecido; sem detalhamento inferido.'}</p>
    <p><strong>{c.costKind === 'billed' ? 'Faturado informado pela fonte de cobrança' : c.costKind === 'api-equivalent' ? 'Equivalente API estimado (não é gasto real da assinatura)' : 'Custo indisponível'}</strong><br />{formatMoney(c.usd, 'USD')} · {formatMoney(c.brl, 'BRL')}</p>
    <p>Fonte do custo: {c.source} · {time(c.at)} · {qualityLabels[c.quality]}</p>
    {c.tariff && <p>Tarifa {c.tariff.id} ({c.tariff.origin === 'manual' ? 'manual' : 'oficial informada'}), USD / milhão de tokens. Modelo {c.tariff.model}. Entrada {c.tariff.input}; saída {c.tariff.output}; cache leitura {c.tariff.cacheRead ?? 'indisponível'}; cache escrita {c.tariff.cacheWrite ?? 'indisponível'}. Vigência {time(c.tariff.effectiveAt)}. Verificada {time(c.tariff.checkedAt)}. {c.tariff.condition}</p>}
    {c.exchange && <p>Câmbio {c.exchange.id}: 1 USD = {c.exchange.rate} BRL ({c.exchange.origin === 'manual' ? 'manual' : 'oficial informado'}). {c.exchange.source} · {time(c.exchange.at)}. Convenção: BRL por USD.</p>}
    {(c.warning || staleRate || staleFx) && <p className="obs-warning">{c.warning ?? 'Referência defasada. Último valor informado preservado; histórico não foi reprecificado.'}</p>}
  </details>
}
function Metrics({ conversation }: { conversation?: ConversationUsage }) {
  if (!conversation || (!conversation.requests.length && !conversation.aggregate)) return <p>Tokens por requisição/conversa e custos USD/BRL indisponíveis: nenhuma fonte de uso autorizada.</p>
  // A declared conversation aggregate takes precedence; never added to request deltas.
  const rows = conversation.aggregate ? [conversation.aggregate] : conversation.requests
  const summary = summarizeRequests(rows)
  const partial = conversation.coverage !== 'complete' || conversation.limited || summary.partial
  return <section className="obs-metrics"><h4>Acumulado da conversa · {partial ? 'parcial' : 'completo declarado pela origem'}</h4>
    <p>{summary.tokens ?? 'Indisponível'} tokens · {qualityLabels[summary.quality]} · {conversation.aggregate ? 'total agregado da origem; requisições abaixo podem cobrir apenas parte' : 'soma das requisições observadas, incluindo subagentes; cobertura parcial'}</p>
    {(['estimated', 'billed'] as const).map(kind => <p key={kind}>{kind === 'estimated' ? 'Equivalente API estimado' : 'Faturado informado'}: {formatMoney(summary[`${kind}USD`].value, 'USD')} · {formatMoney(summary[`${kind}BRL`].value, 'BRL')}{summary[`${kind}USD`].partial || summary[`${kind}BRL`].partial ? ' · cobertura parcial/indisponível' : ''}</p>)}
    <p>Fontes e horários preservados em cada registro abaixo. Valores ausentes não contam como zero. Assinatura não implica cobrança marginal de API.</p>
    {conversation.limited && <p className="obs-warning">Limite de retenção atingido; acumulado parcial.</p>}
    {conversation.aggregate && <RequestMetrics row={conversation.aggregate} />}
    <h4>Por requisição ({conversation.requests.length} observadas)</h4>
    {!conversation.requests.length && <p>Detalhamento por requisição indisponível.</p>}
    {conversation.requests.map((row, i) => <RequestMetrics key={`${row.usage.requestId ?? row.eventId}-${i}`} row={row} />)}
  </section>
}
function AgentDetail({ agent, conversation, close }: { agent: Observation; conversation?: ConversationUsage; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close() }, [])
  return <dialog ref={dialog} className="obs-dialog" aria-labelledby="obs-detail-title" onCancel={close}>
    <div className="obs-dialog-head"><h3 id="obs-detail-title">{providerLabels[agent.provider]} · {agent.agentId}</h3><button autoFocus onClick={close} aria-label="Fechar detalhes">Fechar</button></div>
    <p>{sourceLabel[agent.source]} · Sessão: {agent.sessionId} · Execução: {agent.runId ?? 'indisponível'}{agent.parentAgentId && ` · Subagente de ${agent.parentAgentId}`}</p>
    <p>{statusLabels[agent.status]} · Última atualização: {time(agent.updatedAt)} · Expiração: {time(agent.expiresAt)}</p>
    <TextDetail label="Conversa" field={agent.conversationTitle} fallback="Título indisponível" />
    <TextDetail label="Atividade" field={agent.activity} fallback="Atividade indisponível" />
    <TextDetail label="Contexto autorizado" field={agent.contextSummary} fallback="Contexto indisponível" />
    <p className="obs-muted">Execução finalizada não significa tarefa validada pelo usuário. Este painel não conclui cartões do Planner.</p>
    <Metrics conversation={conversation} />
    <h4>Cota de assinatura / próximo reset</h4>
    {!agent.quotaWindows.length && <p>Reset desconhecido. Cota não é saldo de tokens e não é deduzida do uso local.</p>}
    {agent.quotaWindows.map(q => <p key={q.id}>{q.label} · {q.model} · conta autorizada (identidade omitida) · {q.quality === 'confirmed' ? 'horário confirmado pela fonte' : 'previsão da fonte'}: {new Date(q.resetAt).toLocaleString('pt-BR', { timeZone: q.timezone })} ({q.timezone}). Fonte: {q.source} · informado {time(q.at)}{Date.now() > Date.parse(q.resetAt) ? ' · janela vencida; próximo reset desconhecido' : ''}</p>)}
  </dialog>
}
function Importer() {
  const [open, setOpen] = useState(false), [json, setJson] = useState(''), [error, setError] = useState('')
  const [pricingJson, setPricingJson] = useState('')
  const { importObservation, importResult, clearObservations, connected, configurePricing, observations } = useOfficeStore()
  const resultLabels: Record<string, string> = { accepted: 'Registro aceito.', duplicate: 'Duplicata ignorada.', rejected: 'Registro inválido ou fonte não permitida.', capacity: 'Limite atingido; registro não aceito.', disconnected: 'Sem conexão; não importado.', 'pricing-accepted': 'Tarifas/câmbio manuais atualizados para novas requisições.', 'pricing-rejected': 'Configuração recusada; valores anteriores mantidos, confira a validade.' }
  const submit = () => {
    setError('')
    try {
      if (json.length > MAX_PAYLOAD) throw new Error()
      const input = JSON.parse(json)
      if (!input || input.source !== 'manual') throw new Error()
      importObservation(input)
      setJson('') // Do not retain an extra copy of sensitive text after submission.
    } catch { setError('Use um único objeto JSON válido, source manual, com até 64 KiB. Consulte USO.md.') }
  }
  return <div className="obs-import">
    <div className="obs-actions"><button onClick={() => setOpen(!open)} aria-expanded={open}>Importar metadados autorizados</button>
      <button disabled={!connected} onClick={() => demoEvents().forEach(importObservation)}>Demonstração sintética</button>
      <button disabled={!connected} onClick={clearObservations}>Apagar dados em memória</button></div>
    {open && <div><p>Forneça somente título, atividade, contexto e métricas que você autoriza exibir. Nenhum arquivo é buscado automaticamente. Tarifas e câmbio opcionais são declarados no JSON por requisição e preservados no histórico. Falha na importação mantém os valores anteriores, com validade visível.</p>
      <label htmlFor="obs-import-json">Observação autorizada (JSON)</label><textarea id="obs-import-json" value={json} onChange={e => setJson(e.target.value)} maxLength={MAX_PAYLOAD} spellCheck={false} />
      <div className="obs-actions"><button disabled={!connected} onClick={submit}>Autorizar e importar este registro</button><button onClick={() => {
        const example = fixture('codex'); example.source = 'manual'; example.usage = undefined
        for (const f of [example.conversationTitle, example.activity, example.contextSummary]) f.source = 'manual'
        setJson(JSON.stringify(example, null, 2))
      }}>Preencher exemplo editável</button></div>
      <details><summary>Configurar tarifas e câmbio manuais</summary>
        <p>Cache somente em memória. Atualização explícita, sem consultas automáticas. Aplica-se às novas requisições sem referências próprias; nunca reprecifica o histórico. Use identificadores novos ao alterar valores. Formato em USO.md.</p>
        <label htmlFor="obs-pricing-json">Configuração manual (JSON)</label><textarea id="obs-pricing-json" value={pricingJson} onChange={e => setPricingJson(e.target.value)} maxLength={MAX_PAYLOAD} spellCheck={false} />
        <button disabled={!connected} onClick={() => {
          setError('')
          try { configurePricing(JSON.parse(pricingJson)); setPricingJson('') } catch { setError('JSON inválido; última configuração mantida. Confira sua validade.'); }
        }}>Aplicar às próximas requisições</button>
        <p>{observations?.pricing?.tariffs.length ?? 0} tarifas em cache. Câmbio: {observations?.pricing?.exchange ? `1 USD = ${observations.pricing.exchange.rate} BRL · manual · ${time(observations.pricing.exchange.at)} · ${observations.pricing.exchange.source}` : 'indisponível'}.</p>
        {observations?.pricing?.tariffs.map(r => <p key={`${r.provider}:${r.model}`}>{providerLabels[r.provider]} / {r.model} · {r.id} · manual · {r.source} · verificada {time(r.checkedAt)} · {Date.now() > Date.parse(r.validUntil) ? 'DEFASADA' : `válida até ${time(r.validUntil)}`}</p>)}
        {observations?.pricing?.exchange && Date.now() > Date.parse(observations.pricing.exchange.validUntil) && <p className="obs-warning">Câmbio em cache defasado.</p>}
        {observations?.pricingWarning && <p className="obs-warning">{observations.pricingWarning}</p>}
      </details></div>}
    <p role="status">{error || (importResult && resultLabels[importResult])}</p>
  </div>
}
export function Observations({ compact = false }: { compact?: boolean }) {
  const { observations, communication, connected } = useOfficeStore()
  const [selected, setSelected] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(timer) }, [])
  const agents = (observations?.agents ?? []).filter(a => now - Date.parse(a.updatedAt) < RETENTION_MS).map(a => ({ ...a, status: !connected || now >= Date.parse(a.expiresAt) ? 'stale' as const : a.status }))
  const chosen = agents.find(a => agentKey(a) === selected)
  useEffect(() => { if (selected && !chosen) setSelected(null) }, [selected, chosen])
  return <section className={`observations ${compact ? 'obs-compact' : 'painel'}`} aria-label="Observabilidade autorizada">
    <h2>Agentes e conversas</h2><p className="obs-muted">Somente dados autorizados · retenção em memória · sem leitura de conversas privadas</p>
    {!connected && <p className="obs-warning" role="status">Transporte desconectado. Últimos dados desatualizados; reconexão automática.</p>}
    <div className="obs-providers">{providers.map(provider => {
      const state = observations?.providers.find(p => p.provider === provider)
      const availability = !connected && state && state.availability !== 'unavailable' ? 'stale' : state?.availability ?? 'unavailable'
      const labels = { unavailable: 'Sem acesso', manual: 'Importação manual', connected: 'Dados autorizados recebidos', synthetic: 'Sintético', stale: 'Desatualizado' }
      const peers = communication.peers.filter(peer => peer.provider === provider)
      const active = connected ? peers.filter(peer => peer.status === 'connected') : []
      const pending = connected ? peers.filter(peer => peer.status === 'pending') : []
      return <div key={provider}><strong>{providerLabels[provider]}</strong>
        <span>{!connected ? 'Conexão desconhecida' : active.length ? `${active.length} processo${active.length === 1 ? '' : 's'} MCP conectado${active.length === 1 ? '' : 's'}` : pending.length ? 'Aguardando autorização' : peers.length ? 'Sem sinal recente' : 'Nenhum processo MCP conectado'}</span>
        {active.map(peer => <small key={peer.id}>{peer.label} · sessão {peer.sessionId}</small>)}
        {pending.map(peer => <small key={peer.id}>{peer.label} · aguardando autorização</small>)}
        <small>Atividade: {labels[availability]}. {state?.reason ?? 'Nenhuma fonte de atividade autorizada.'}</small>
      </div>
    })}</div>
    <Planner />
    <Communication />
    <Importer />
    {!agents.length && <p>Nenhum agente com dados autorizados. Contexto, tokens, custos USD/BRL e reset indisponíveis.</p>}
    <div className="obs-grid">{agents.map(agent => <article className="obs-card" key={agentKey(agent)}>
      <div className="obs-card-head"><span className="obs-avatar" aria-hidden="true">{providerLabels[agent.provider].slice(0, 1)}</span><div><strong>{providerLabels[agent.provider]}</strong><small>{agent.agentId} · {sourceLabel[agent.source]}</small></div><span className={`obs-status ${agent.status}`}>{statusLabels[agent.status]}</span></div>
      <h3 title={value(agent.conversationTitle, 'Título indisponível')}>{value(agent.conversationTitle, 'Título indisponível')}</h3>
      <p className="obs-activity" title={value(agent.activity, 'Atividade indisponível')}>{value(agent.activity, 'Atividade indisponível')}</p>
      <small className="obs-session">Sessão {agent.sessionId}{agent.parentAgentId ? ` · subagente de ${agent.parentAgentId}` : ''}</small>
      <button onClick={() => setSelected(agentKey(agent))}>Abrir detalhes de {agent.agentId}</button>
    </article>)}</div>
    {chosen && <AgentDetail agent={chosen} conversation={observations?.conversations.find(c => c.provider === chosen.provider && c.sessionId === chosen.sessionId)} close={() => setSelected(null)} />}
  </section>
}
