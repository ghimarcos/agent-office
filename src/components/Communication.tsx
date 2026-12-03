import { useState } from 'react'
import { useOfficeStore } from '../store/useOfficeStore'
import { providerLabels } from '../observability/contract'

export function Communication() {
  const { communication, connected, agentResult, agentCommand } = useOfficeStore()
  const [to, setTo] = useState(''), [text, setText] = useState(''), [kind, setKind] = useState('task')
  const [draftId, setDraftId] = useState(() => crypto.randomUUID())
  const peers = communication.peers
  const recipients = peers.filter(p => p.status !== 'pending')
  const name = (id: string) => id === 'user' ? 'Você' : peers.find(p => p.id === id)?.label ?? 'Agente desconectado'
  return <section className="obs-communication" aria-label="Comunicação entre agentes">
    <h3>Comunicação entre agentes</h3>
    <p>Conecte o MCP local no ChatGPT desktop, Codex ou Claude Code e autorize cada processo abaixo. A ponte recebe somente publicações explícitas; não lê transcrições nem inicia chamadas de IA.</p>
    <details><summary>Como conectar</summary><p>O servidor MCP é <code>scripts/agent-office-mcp.mjs</code>. Consulte COMUNICACAO.md para os comandos de configuração. No modo auto, use office_connect para identificar a sessão antes de autorizar no painel. ChatGPT web não usa esta configuração local; dot segue sem conector verificado.</p><p>Conexão é presença do processo; atividade depende de office_publish. Para cooperar, os agentes usam office_agents, office_send, office_receive e office_ack. Receber não executa a tarefa automaticamente.</p></details>
    {!peers.length && <p className="obs-muted">Nenhum processo MCP conectado. Não há agentes disponíveis para envio ainda.</p>}
    <div className="obs-grid">{peers.map(peer => <article className="obs-card" key={peer.id}>
      <strong>{peer.label} · {providerLabels[peer.provider]}</strong>
      <p>{!connected ? 'Estado desatualizado' : peer.status === 'pending' ? 'Aguardando autorização local' : peer.status === 'connected' ? 'Processo MCP conectado' : 'Processo sem sinal recente'}</p>
      <small className="obs-session">Sessão local {peer.sessionId} · último sinal {new Date(peer.lastSeen).toLocaleTimeString('pt-BR')}</small>
      {peer.status === 'pending' && <p>Provedor declarado pelo processo. Autorize apenas se você iniciou esta conexão.</p>}
      <div className="obs-actions">{peer.status === 'pending' && <button disabled={!connected} onClick={() => agentCommand({ action: 'approve', peerId: peer.id })}>Autorizar {peer.label}</button>}
        <button disabled={!connected} onClick={() => agentCommand({ action: 'revoke', peerId: peer.id })}>Desconectar {peer.label}</button></div>
    </article>)}</div>
    <form onSubmit={event => {
      event.preventDefault()
      agentCommand({ action: 'send', message: { to, text, kind, clientMessageId: draftId } })
    }}>
      <label>Destinatário <select value={to} onChange={e => { setTo(e.target.value); setDraftId(crypto.randomUUID()) }}><option value="">Selecione um agente</option>{recipients.map(p => <option key={p.id} value={p.id}>{p.label} · {p.sessionId.slice(0, 24)}{p.status === 'offline' ? ' (offline)' : ''}</option>)}</select></label>
      <label>Tipo <select value={kind} onChange={e => { setKind(e.target.value); setDraftId(crypto.randomUUID()) }}><option value="task">Tarefa</option><option value="message">Mensagem</option><option value="result">Resultado</option></select></label>
      <label>Texto autorizado <textarea maxLength={8000} value={text} onChange={e => { setText(e.target.value); setDraftId(crypto.randomUUID()) }} placeholder="Compartilhe somente a tarefa ou informação autorizada para este destinatário." /></label>
      <button type="submit" disabled={!connected || !text.trim() || !recipients.some(p => p.id === to)}>Enviar ao destinatário</button>
      <button type="button" onClick={() => { setText(''); setDraftId(crypto.randomUUID()) }}>Limpar rascunho</button>
      <p role="status">{agentResult === 'accepted' ? 'Operação aceita. A fila abaixo mostra o recebimento; isso não é aceite da tarefa.' : agentResult === 'rejected' ? 'Operação recusada. Confira destinatário, conexão e limites.' : agentResult === 'disconnected' ? 'Transporte desconectado; mensagem não enviada.' : ''}</p>
    </form>
    <details><summary>Mensagens e respostas ({communication.messages.length})</summary>
      {!communication.messages.length && <p>Nenhuma mensagem enviada.</p>}
      {communication.messages.slice().reverse().map(message => <article className="obs-card" key={message.id}><strong>{name(message.from)} → {name(message.to)}</strong>
        <p>{message.kind === 'task' ? 'Tarefa' : message.kind === 'result' ? 'Resultado' : 'Mensagem'} · {message.acknowledgedAt ? 'Recebimento confirmado pelo destinatário' : message.to === 'user' ? 'Disponível para você no painel' : 'Aguardando consulta/confirmação do destinatário'}</p>
        <p className="obs-message-text">{message.text}</p><small>{new Date(message.createdAt).toLocaleString('pt-BR')} · expira {new Date(message.expiresAt).toLocaleTimeString('pt-BR')}{message.replyTo ? ` · resposta a ${message.replyTo}` : ''}</small>
      </article>)}
    </details>
  </section>
}
