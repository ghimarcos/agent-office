import { agentKey, conversationKey, providers } from './contract.ts'
import type { Observation, ObservationSnapshot, ConversationUsage, PricingConfiguration } from './contract.ts'
import { calculateCost } from './metrics.ts'
import { parseObservation, parsePricing } from './validate.ts'

export const RETENTION_MS = 60 * 60_000
export const MAX_AGENTS = 128
export const MAX_REQUESTS = 512
const MAX_EVENTS = 8192

/** RAM only. Capacity rejects new data instead of evicting dedup keys and accidentally charging replay twice. */
export class ObservationLedger {
  private agents = new Map<string, Observation>()
  private conversations = new Map<string, ConversationUsage>()
  private events = new Map<string, number>()
  private touched = new Map<string, number>()
  private revision = 0
  private pricing: PricingConfiguration = { tariffs: [] }
  private pricingWarning: string | undefined

  disconnect(identity: Pick<Observation, 'provider' | 'agentId' | 'sessionId' | 'runId'>) {
    const event = this.agents.get(agentKey(identity))
    if (event?.source === 'agent-bridge') { event.status = 'stale'; event.expiresAt = new Date().toISOString(); this.revision++ }
  }

  configurePricing(raw: unknown, now = Date.now()): boolean {
    const value = parsePricing(raw, now)
    const recordedRates = [...this.pricing.tariffs, ...[...this.conversations.values()].flatMap(c => [...c.requests, ...(c.aggregate ? [c.aggregate] : [])].flatMap(r => r.cost.tariff ? [r.cost.tariff] : []))]
    const recordedFx = [this.pricing.exchange, ...[...this.conversations.values()].flatMap(c => [...c.requests, ...(c.aggregate ? [c.aggregate] : [])].map(r => r.cost.exchange))].filter(Boolean)
    const reused = value && (value.tariffs.some(r => recordedRates.some(old => old.provider === r.provider && old.id === r.id && JSON.stringify(old) !== JSON.stringify(r))) ||
      (value.exchange && recordedFx.some(old => old!.id === value.exchange!.id && JSON.stringify(old) !== JSON.stringify(value.exchange))))
    if (!value || reused) {
      this.pricingWarning = 'Atualização manual recusada; último valor mantido. Confira a validade antes de usar.'
      this.revision++
      return false
    }
    this.pricing = value; this.pricingWarning = undefined; this.revision++
    return true
  }

  ingest(raw: unknown, now = Date.now()): 'accepted' | 'duplicate' | 'rejected' | 'capacity' {
    this.expire(now)
    const event = parseObservation(raw, now)
    if (!event || now - Date.parse(event.updatedAt) > RETENTION_MS) return 'rejected'
    const ck = conversationKey(event), ak = agentKey(event)
    // Event IDs are scoped to agent/run; request IDs to the provider conversation (including subagents).
    const ek = JSON.stringify([ak, event.eventId])
    if (this.events.has(ek)) return 'duplicate'
    if (this.events.size >= MAX_EVENTS || (!this.agents.has(ak) && this.agents.size >= MAX_AGENTS)) return 'capacity'
    const before = this.agents.get(ak)
    if (!before || Date.parse(event.updatedAt) > Date.parse(before.updatedAt)) this.agents.set(ak, event)
    this.events.set(ek, now)
    this.touched.set(ck, now)
    let c = this.conversations.get(ck)
    if (!c) {
      c = { provider: event.provider, sessionId: event.sessionId, requests: [], coverage: 'partial', limited: false }
      this.conversations.set(ck, c)
    }
    if (event.usage) {
      const usage = event.usage
      if (!usage.tariff) usage.tariff = this.pricing.tariffs.find(r => r.provider === event.provider && r.model === usage.model)
      if (!usage.exchange) usage.exchange = this.pricing.exchange
      const entry = { eventId: event.eventId, agentId: event.agentId, runId: event.runId, usage, cost: calculateCost(usage, event.provider, now) }
      if (usage.scope === 'conversation') {
        if (!c.aggregate || Date.parse(usage.at) > Date.parse(c.aggregate.usage.at)) c.aggregate = entry
      } else {
        const duplicate = c.requests.some(r => usage.requestId ? r.usage.requestId === usage.requestId : r.eventId === event.eventId && r.agentId === event.agentId && r.runId === event.runId)
        if (!duplicate) {
          if (c.requests.length >= MAX_REQUESTS) c.limited = true
          else c.requests.push(entry)
        }
      }
    }
    // Observed requests cannot prove all requests in a conversation were captured.
    c.coverage = c.aggregate && !c.requests.some(r => Date.parse(r.usage.at) > Date.parse(c!.aggregate!.usage.at))
      ? c.aggregate.usage.coverage : 'partial'
    this.revision++
    return 'accepted'
  }

  private expire(now: number) {
    for (const [key, last] of this.touched) {
      if (now - last < RETENTION_MS) continue
      this.conversations.delete(key); this.touched.delete(key)
      for (const [ak, event] of this.agents) if (conversationKey(event) === key) this.agents.delete(ak)
      this.revision++
    }
    for (const [key, at] of this.events) if (now - at >= RETENTION_MS) this.events.delete(key)
    // Clear old content even when another run in the same conversation keeps reporting.
    for (const [key, event] of this.agents) if (now - Date.parse(event.updatedAt) >= RETENTION_MS) { this.agents.delete(key); this.revision++ }
  }

  snapshot(now = Date.now()): ObservationSnapshot {
    this.expire(now)
    const agents = [...this.agents.values()].map(a => ({ ...a, status: now >= Date.parse(a.expiresAt) ? 'stale' as const : a.status }))
    return {
      type: 'OBSERVATIONS', schemaVersion: 1, revision: this.revision, generatedAt: new Date(now).toISOString(), agents,
      conversations: [...this.conversations.values()],
      pricing: this.pricing, pricingWarning: this.pricingWarning,
      providers: providers.map(provider => {
        const rows = agents.filter(a => a.provider === provider)
        const live = rows.filter(a => a.status !== 'stale' && a.status !== 'unavailable')
        const official = live.some(a => a.source === 'official-telemetry' || a.source === 'agent-bridge')
        const manual = live.some(a => a.source === 'manual')
        return { provider, availability: official ? 'connected' : manual ? 'manual' : live.length ? 'synthetic' : rows.length ? 'stale' : 'unavailable',
          reason: official ? 'Metadados recebidos de uma fonte autorizada; atividade só conforme publicação explícita.' : manual ? 'Metadados importados manualmente; conexão ao provedor não verificada.' : live.length ? 'Demonstração sintética; sem conexão real.' : rows.length ? 'Último evento expirou; atividade atual desconhecida.' : 'Sem fonte autorizada conectada. Contexto, uso, custo e reset indisponíveis.' }
      }),
    }
  }

  clear() { this.agents.clear(); this.conversations.clear(); this.events.clear(); this.touched.clear(); this.pricing = { tariffs: [] }; this.pricingWarning = undefined; this.revision++ }
}
