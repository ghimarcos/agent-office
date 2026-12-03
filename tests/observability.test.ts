import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fixture, demoEvents } from '../src/observability/fixtures.ts'
import { ObservationLedger, MAX_AGENTS, RETENTION_MS } from '../src/observability/ledger.ts'
import { parseObservation } from '../src/observability/validate.ts'
import { calculateCost, tokenTotal, sumMoney, formatMoney, summarizeRequests } from '../src/observability/metrics.ts'
import type { Usage } from '../src/observability/contract.ts'

const now = Date.parse('2026-10-29T15:00:00Z')
const usage = (provider: 'codex' | 'claude-code' = 'codex') => fixture(provider, now).usage!
test('both providers isolate sessions, agents, runs and parents; out-of-order titles cannot overwrite', () => {
  const ledger = new ObservationLedger()
  for (const event of demoEvents(now)) ledger.ingest(event, now)
  ledger.ingest(fixture('codex', now, { runId: 'run-2' }), now)
  const snapshot = ledger.snapshot(now)
  assert.equal(snapshot.agents.length, 6)
  assert.equal(snapshot.agents.find(a => a.sessionId === 'demo-codex')!.conversationTitle.value, 'Demonstração · codex')
  assert.equal(snapshot.agents.find(a => a.agentId === 'demo-child')!.parentAgentId, 'demo-agent')
  assert.equal(snapshot.conversations.find(c => c.sessionId === 'demo-codex')!.requests.length, 1)
  assert.equal(snapshot.providers.find(p => p.provider === 'chatgpt')!.availability, 'unavailable')
  assert.equal(snapshot.providers.find(p => p.provider === 'codex')!.availability, 'synthetic')
})
test('replay, new event IDs for same request, reconnect snapshots do not double count', () => {
  const ledger = new ObservationLedger(), event = fixture('codex', now)
  assert.equal(ledger.ingest(event, now), 'accepted')
  assert.equal(ledger.ingest(event, now), 'duplicate')
  ledger.ingest({ ...event, eventId: 'replay-new-id' }, now)
  ledger.ingest({ ...event, agentId: 'child', eventId: 'forwarded-copy' }, now)
  assert.deepEqual(ledger.snapshot(now), ledger.snapshot(now))
  assert.equal(ledger.snapshot(now).conversations[0].requests.length, 1)
})
test('events without requestId deduplicate by event/agent/run; different sessions do not collide', () => {
  const ledger = new ObservationLedger(), event = fixture('codex', now)
  delete event.usage!.requestId
  ledger.ingest(event, now); ledger.ingest(event, now)
  ledger.ingest({ ...event, sessionId: 'second' }, now)
  assert.deepEqual(ledger.snapshot(now).conversations.map(c => c.requests.length), [1, 1])
})
test('no events is unavailable, silence expires to stale, finalization never creates task completion', () => {
  const ledger = new ObservationLedger()
  assert.ok(ledger.snapshot(now).providers.every(p => p.availability === 'unavailable'))
  ledger.ingest(fixture('codex', now, { status: 'finished' }), now)
  assert.equal(ledger.snapshot(now).agents[0].status, 'finished')
  assert.equal(ledger.snapshot(now + 120001).agents[0].status, 'stale')
  assert.ok(!JSON.stringify(ledger.snapshot(now)).includes('tasks'))
  assert.equal(ledger.snapshot(now + RETENTION_MS).agents.length, 0)
  assert.equal(ledger.ingest(fixture('codex', now), now + RETENTION_MS + 1), 'rejected')
})
test('manual imports and official telemetry are distinguished; dot public API is never assumed', () => {
  const ledger = new ObservationLedger()
  ledger.ingest(fixture('codex', now, { source: 'manual' }), now)
  ledger.ingest(fixture('claude-code', now, { source: 'official-telemetry' }), now)
  assert.equal(ledger.snapshot(now).providers.find(p => p.provider === 'codex')!.availability, 'manual')
  assert.equal(ledger.snapshot(now).providers.find(p => p.provider === 'claude-code')!.availability, 'connected')
  assert.equal(ledger.ingest(fixture('dot', now, { source: 'official-telemetry' }), now), 'rejected')
})
test('empty, long and special text is retained safely; unsupported keys stripped', () => {
  const text = '<img src=x onerror="alert(1)"> & <script>secret</script>'
  const event = fixture('claude-code', now, { contextSummary: { value: text.repeat(80), source: 'manual', availability: 'available' }, conversationTitle: { value: '', source: 'manual', availability: 'available' } })
  const parsed = parseObservation({ ...event, credentials: 'never retain', transcript: 'private', accountId: 'private' }, now)!
  assert.equal(parsed.conversationTitle.availability, 'unavailable')
  assert.equal(parsed.contextSummary.value, text.repeat(80))
  assert.ok(!JSON.stringify(parsed).includes('private'))
  assert.ok(!JSON.stringify(parsed).includes('never retain'))
})
test('invalid payloads, units, timestamps, sizes, unknown status and limits', () => {
  const event = fixture('codex', now)
  for (const patch of [{ updatedAt: 'not-a-date' }, { expiresAt: '2026-10-29T15:00:01' }, { updatedAt: '2099-01-01T00:00:00Z' }, { provider: 'invented' }, { agentId: 'a'.repeat(161) }, { contextSummary: { value: 'a'.repeat(8001) } }]) assert.equal(parseObservation({ ...event, ...patch }, now), null)
  assert.equal(parseObservation({ ...event, status: 'brand-new-state' }, now)!.status, 'unknown')
  const ledger = new ObservationLedger()
  for (let n = 0; n < MAX_AGENTS; n++) ledger.ingest(fixture('codex', now, { agentId: `a-${n}` }), now)
  assert.equal(ledger.ingest(fixture('codex', now, { agentId: 'overflow' }), now), 'capacity')
})
test('OpenAI cache and reasoning overlap; Claude cache is additive', () => {
  assert.equal(tokenTotal(usage().tokens), 1300)
  assert.equal(tokenTotal(usage('claude-code').tokens), 1500)
  assert.equal(calculateCost(usage(), 'codex', now).usd, '0.0047')
  assert.equal(calculateCost(usage('claude-code'), 'claude-code', now).usd, '0.0051')
  const bad = usage(); bad.tokens.reasoning = 999
  assert.equal(parseObservation({ ...fixture('codex', now), usage: bad }, now), null)
  bad.tokens.reasoning = 100; bad.tokens.cacheRead = 1001
  assert.equal(parseObservation({ ...fixture('codex', now), usage: bad }, now), null)
})
test('missing data is not zero; aggregate-only never invents request details', () => {
  const u = usage(); delete u.tokens.cacheRead
  assert.equal(calculateCost(u, 'codex', now).costKind, 'unavailable')
  delete u.tariff
  assert.equal(calculateCost(u, 'codex', now).usd, undefined)
  const ledger = new ObservationLedger()
  u.tokens = { semantics: 'aggregate-only', total: 4000 }; u.scope = 'conversation'; u.coverage = 'complete'
  ledger.ingest({ ...fixture('codex', now), usage: u }, now)
  assert.equal(ledger.snapshot(now).conversations[0].requests.length, 0)
  assert.equal(ledger.snapshot(now).conversations[0].aggregate!.usage.tokens.total, 4000)
})
test('tariff model, currency, unit and effective date must match; changes do not reprice history', () => {
  const u = usage()
  u.tariff!.model = 'wrong'
  assert.equal(calculateCost(u, 'codex', now).usd, undefined)
  u.tariff!.model = u.model; u.tariff!.effectiveAt = '2027-01-01T00:00:00Z'
  assert.equal(calculateCost(u, 'codex', now).usd, undefined)
  for (const patch of [{ currency: 'BRL' }, { unit: 'thousand-tokens' }]) assert.equal(parseObservation({ ...fixture('codex', now), usage: { ...usage(), tariff: { ...usage().tariff, ...patch } } }, now), null)
  const ledger = new ObservationLedger(), event = fixture('codex', now)
  ledger.ingest(event, now)
  event.eventId = 'new'; event.usage!.requestId = 'new-request'; event.usage!.tariff!.input = '4'; event.usage!.tariff!.id = 'v2'
  ledger.ingest(event, now)
  const rows = ledger.snapshot(now).conversations[0].requests
  assert.equal(rows[0].cost.tariff!.id, 'fixture-rate-v1')
  assert.equal(rows[0].cost.usd, '0.0047')
  assert.equal(rows[1].cost.usd, '0.0063')
})
test('dated FX uses explicit convention and stale warning; missing FX leaves BRL unavailable', () => {
  const u = usage()
  assert.equal(calculateCost(u, 'codex', now).brl, '0.0235')
  assert.match(calculateCost(u, 'codex', now + 3600001).warning!, /Câmbio defasado/)
  delete u.exchange
  assert.equal(calculateCost(u, 'codex', now).brl, undefined)
  assert.equal(parseObservation({ ...fixture('codex', now), usage: { ...usage(), exchange: { ...usage().exchange, convention: 'USD-per-BRL' } } }, now), null)
})
test('round only on display; exact arithmetic preserves tiny accumulated costs', () => {
  const u = usage(); u.tokens = { semantics: 'openai', input: 1, output: 0, cacheRead: 0, cacheWrite: 0 }; u.tariff!.input = '0.000001'
  const amount = calculateCost(u, 'codex', now).usd!
  assert.equal(amount, '0.000000000001')
  assert.equal(sumMoney(Array(10000).fill(amount)), '0.00000001')
  assert.equal(formatMoney('0.0000005', 'USD'), 'USD 0,000001')
  assert.equal(sumMoney([]), undefined)
})
test('manual pricing cache updates future requests only, preserves last values on failure, forbids reused revisions', () => {
  const ledger = new ObservationLedger(), config = { tariffs: [usage().tariff!], exchange: usage().exchange }
  assert.equal(ledger.configurePricing(config, now), true)
  const event = fixture('codex', now); delete event.usage!.tariff; delete event.usage!.exchange
  ledger.ingest(event, now)
  assert.equal(ledger.snapshot(now).conversations[0].requests[0].cost.usd, '0.0047')
  config.tariffs[0].input = '4'
  assert.equal(ledger.configurePricing(config, now), false)
  assert.match(ledger.snapshot(now).pricingWarning!, /último valor mantido/)
  assert.equal(ledger.snapshot(now).pricing.tariffs[0].input, '2')
  config.tariffs[0].id = 'manual-v2'
  assert.equal(ledger.configurePricing(config, now), true)
  event.eventId = 'second'; event.usage!.requestId = 'second'
  ledger.ingest(event, now)
  assert.deepEqual(ledger.snapshot(now).conversations[0].requests.map(r => r.cost.usd), ['0.0047', '0.0063'])
  assert.equal(ledger.configurePricing({ tariffs: 'invalid' }, now), false)
  assert.equal(ledger.snapshot(now).pricing.tariffs[0].id, 'manual-v2')
})
test('billed costs require explicit billing evidence, separate from estimated equivalents', () => {
  const u = usage(), estimated = calculateCost(u, 'codex', now)
  assert.equal(estimated.costKind, 'api-equivalent')
  const b: Usage = { ...u, billing: { kind: 'billed', source: 'Authorized billing export (synthetic)', at: u.at, usd: '0.1' } }
  const billed = calculateCost(b, 'codex', now)
  assert.equal(billed.costKind, 'billed')
  assert.equal(billed.quality, 'measured')
  const summary = summarizeRequests([{ eventId: '1', agentId: 'a', usage: u, cost: estimated }, { eventId: '2', agentId: 'a', usage: b, cost: billed }])
  assert.equal(summary.estimatedUSD.value, '0.0047')
  assert.equal(summary.billedUSD.value, '0.1')
  assert.equal(summary.partial, true)
})
test('reset requires source, account scope, model, offset and valid timezone; multiple windows stay separate', () => {
  const event = fixture('codex', now)
  const q = { id: 'hour', label: 'Janela sintética', accountScope: 'authorized-account' as const, model: 'synthetic', timezone: 'America/Sao_Paulo', resetAt: '2026-10-29T18:00:00-03:00', at: event.updatedAt, source: 'Fixture', quality: 'confirmed' as const }
  event.quotaWindows = [q, { ...q, id: 'week', quality: 'predicted' }]
  assert.equal(parseObservation(event, now)!.quotaWindows.length, 2)
  event.quotaWindows[0].timezone = 'unknown-timezone'
  assert.equal(parseObservation(event, now), null)
  event.quotaWindows = []
  assert.deepEqual(parseObservation(event, now)!.quotaWindows, [])
})
test('new runtime has no private file reads, transcript requests, paid calls, executable HTML or payload logs', () => {
  const server = readFileSync(new URL('../src/watcher/authorizedWatcher.ts', import.meta.url), 'utf8')
  const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')
  const ui = readFileSync(new URL('../src/components/Observations.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(config, /claudeWatcher/)
  assert.doesNotMatch(server, /node:fs|child_process|console\.|logger\.|fetch\(|TRANSCRIPT/)
  assert.doesNotMatch(ui, /dangerouslySetInnerHTML|innerHTML|localStorage|sessionStorage/)
  assert.match(ui, /<dialog/)
  assert.match(ui, /onCancel/)
})
