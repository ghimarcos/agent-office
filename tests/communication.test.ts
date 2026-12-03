import test from 'node:test'
import assert from 'node:assert/strict'
import { AgentHub, HEARTBEAT_TTL, MESSAGE_TTL } from '../src/communication/hub.ts'
import { ObservationLedger } from '../src/observability/ledger.ts'

function joined(hub: AgentHub, name: string, provider = 'codex', now = Date.now()) {
  return hub.join({ label: name, agentId: name, provider, sessionId: `session-${name}`, runId: 'run' }, now)
}
test('pairing required, no tickets in snapshot; separate identities and approved-only peer listing', () => {
  const ledger = new ObservationLedger(), hub = new AgentHub(ledger), a = joined(hub, 'a'), b = joined(hub, 'b', 'claude-code')
  assert.throws(() => hub.list(a.ticket), /pairing-required/)
  assert.throws(() => hub.authenticate('invalid'), /unauthorized/)
  hub.authorize(a.id)
  assert.equal(hub.list(a.ticket).length, 1)
  hub.authorize(b.id)
  assert.equal(hub.list(a.ticket).length, 2)
  assert.ok(!JSON.stringify(hub.snapshot()).includes(a.ticket))
  assert.equal(ledger.snapshot().agents[0].status, 'unknown')
  assert.throws(() => joined(hub, 'a'), /identity-in-use/)
  hub.clear()
})
test('recipient queue isolation, idempotent delivery, recipient-only acknowledgement, correlated replies', async () => {
  const hub = new AgentHub(new ObservationLedger()), a = joined(hub, 'a'), b = joined(hub, 'b', 'claude-code'), c = joined(hub, 'c')
  for (const peer of [a, b, c]) hub.authorize(peer.id)
  const message = { to: b.id, kind: 'task', clientMessageId: 'task-1', text: 'Synthetic task & <script>not executable</script>' }
  const first = hub.send(a.ticket, message)
  assert.equal(hub.send(a.ticket, message).id, first.id)
  assert.throws(() => hub.send(a.ticket, { ...message, text: 'conflicting payload' }), /idempotency-conflict/)
  assert.equal((await hub.receive(c.ticket)).messages.length, 0)
  assert.equal((await hub.receive(a.ticket)).messages.length, 0)
  assert.equal((await hub.receive(b.ticket)).messages[0].id, first.id)
  assert.equal((await hub.receive(b.ticket)).messages[0].id, first.id) // receive doesn't imply ack
  assert.throws(() => hub.ack(c.ticket, first.id), /unknown-message/)
  const reply = { to: a.id, kind: 'result', clientMessageId: 'reply-1', text: 'Synthetic result', replyTo: first.id }
  assert.throws(() => hub.send(c.ticket, reply), /invalid-reply/)
  hub.send(b.ticket, reply); hub.ack(b.ticket, first.id)
  assert.equal((await hub.receive(b.ticket)).messages.length, 0)
  assert.equal((await hub.receive(a.ticket)).messages[0].replyTo, first.id)
  assert.equal(hub.snapshot().messages.length, 2)
  hub.clear()
})
test('long wait wakes on addressed message and revoke; revoked credentials cannot reconnect silently', async () => {
  const hub = new AgentHub(new ObservationLedger()), a = joined(hub, 'a'), b = joined(hub, 'b')
  hub.authorize(a.id); hub.authorize(b.id)
  const wait = hub.receive(b.ticket, 25000)
  hub.send(a.ticket, { to: b.id, kind: 'message', clientMessageId: 'm', text: 'hello' })
  const delivered = await wait
  assert.equal(delivered.messages.length, 1)
  hub.ack(b.ticket, delivered.messages[0].id)
  const revoked = hub.receive(b.ticket, 25000)
  hub.revoke(b.id)
  await assert.rejects(revoked, /unauthorized/)
  assert.equal(hub.snapshot().messages.length, 0)
  hub.clear()
})
test('heartbeat does not prove working or renew activity; publication identity cannot be spoofed', () => {
  const ledger = new ObservationLedger(), hub = new AgentHub(ledger), now = Date.now(), a = joined(hub, 'a', 'codex', now)
  hub.authorize(a.id, now)
  hub.publish(a.ticket, { agentId: 'another', sessionId: 'secret-session', provider: 'claude-code', status: 'working', conversationTitle: 'Authorized synthetic title', contextSummary: 'Explicit synthetic summary' }, now + 1)
  const event = ledger.snapshot(now + 2).agents[0]
  assert.equal(event.agentId, 'a'); assert.equal(event.provider, 'codex'); assert.equal(event.sessionId, 'session-a')
  hub.heartbeat(a.ticket)
  assert.equal(ledger.snapshot(now + 100_000).agents[0].status, 'stale')
  assert.equal(hub.snapshot(now + HEARTBEAT_TTL + 1000).peers[0].status, 'offline')
  hub.clear()
})
test('message expiry, unknown peers, payload and capacity limits; no automatic task execution', () => {
  const hub = new AgentHub(new ObservationLedger()), a = joined(hub, 'a'), b = joined(hub, 'b'), now = Date.now()
  hub.authorize(a.id); hub.authorize(b.id)
  assert.throws(() => hub.send(a.ticket, { to: 'absent', clientMessageId: 'm', kind: 'task', text: 'x' }), /unknown-recipient/)
  assert.throws(() => hub.send(a.ticket, { to: b.id, clientMessageId: 'm', kind: 'task', text: 'x'.repeat(8001) }), /invalid-message/)
  for (let n = 0; n < 256; n++) hub.send(a.ticket, { to: b.id, clientMessageId: `m-${n}`, kind: 'task', text: 'x' }, now)
  assert.throws(() => hub.send(a.ticket, { to: b.id, clientMessageId: 'overflow', kind: 'task', text: 'x' }, now), /message-capacity/)
  assert.ok(hub.snapshot(now).messages.every(m => !m.acknowledgedAt))
  assert.equal(hub.snapshot(now + MESSAGE_TTL + 1).messages.length, 0)
  hub.clear()
})
