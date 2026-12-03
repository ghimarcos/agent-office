import { providers, statuses } from './contract.ts'
import type { Observation, TextField, Tokens, Usage, Tariff, Exchange, QuotaWindow, Source, PricingConfiguration } from './contract.ts'

export const MAX_PAYLOAD = 64 * 1024
type Obj = Record<string, unknown>
function object(v: unknown): Obj {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('invalid')
  return v as Obj
}
function text(v: unknown, max = 160): string {
  if (typeof v !== 'string' || !v.trim() || v.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) throw new Error('invalid')
  return v
}
function choice<T extends string>(v: unknown, options: readonly T[]): T {
  if (!options.includes(v as T)) throw new Error('invalid')
  return v as T
}
export function timestamp(v: unknown): string {
  const s = text(v, 40)
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(s) || !Number.isFinite(Date.parse(s))) throw new Error('invalid')
  return new Date(s).toISOString()
}
function observed(v: unknown, now: number) {
  const at = timestamp(v)
  if (Date.parse(at) > now + 60_000) throw new Error('invalid')
  return at
}
function decimal(v: unknown, positive = false): string {
  const s = text(v, 24)
  if (!/^(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(s) || (positive && Number(s) === 0)) throw new Error('invalid')
  return s
}
function field(v: unknown, max: number, source: Source): TextField {
  if (v == null) return { value: null, source, availability: 'unavailable' }
  const o = object(v)
  if (o.value == null || (typeof o.value === 'string' && !o.value.trim())) return { value: null, source, availability: 'unavailable' }
  return { value: text(o.value, max), source: choice(o.source, ['manual', 'official-telemetry', 'synthetic', 'agent-bridge']), availability: 'available' }
}
function tokens(v: unknown): Tokens {
  const o = object(v)
  const t: Tokens = { semantics: choice(o.semantics, ['openai', 'anthropic', 'aggregate-only']) }
  for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning', 'total'] as const) {
    if (o[key] !== undefined) {
      const n = o[key]
      if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > 1e12) throw new Error('invalid')
      t[key] = n
    }
  }
  if (t.reasoning !== undefined && t.output !== undefined && t.reasoning > t.output) throw new Error('invalid')
  if (t.semantics === 'openai' && t.input !== undefined && (t.cacheRead ?? 0) + (t.cacheWrite ?? 0) > t.input) throw new Error('invalid')
  if (t.semantics === 'aggregate-only' && Object.keys(t).some(k => !['semantics', 'total'].includes(k))) throw new Error('invalid')
  if (t.total !== undefined && t.input !== undefined && t.output !== undefined &&
      (t.semantics === 'openai' || (t.cacheRead !== undefined && t.cacheWrite !== undefined)) &&
      t.semantics !== 'aggregate-only' && t.total !== t.input + t.output + (t.semantics === 'anthropic' ? (t.cacheRead ?? 0) + (t.cacheWrite ?? 0) : 0)) throw new Error('invalid')
  return t
}
function tariff(v: unknown, now: number): Tariff {
  const o = object(v)
  const result: Tariff = {
    id: text(o.id), model: text(o.model), provider: choice(o.provider, providers), source: text(o.source, 500),
    origin: choice(o.origin, ['manual', 'official']), effectiveAt: timestamp(o.effectiveAt), checkedAt: observed(o.checkedAt, now), validUntil: timestamp(o.validUntil),
    currency: choice(o.currency, ['USD']), unit: choice(o.unit, ['million-tokens']), condition: text(o.condition, 500),
    input: decimal(o.input), output: decimal(o.output),
  }
  if (Date.parse(result.validUntil) < Date.parse(result.checkedAt)) throw new Error('invalid')
  if (o.cacheRead !== undefined) result.cacheRead = decimal(o.cacheRead)
  if (o.cacheWrite !== undefined) result.cacheWrite = decimal(o.cacheWrite)
  return result
}
function exchange(v: unknown, now: number): Exchange {
  const o = object(v)
  const result: Exchange = { id: text(o.id), source: text(o.source, 500), origin: choice(o.origin, ['manual', 'official']),
    at: observed(o.at, now), validUntil: timestamp(o.validUntil), convention: choice(o.convention, ['BRL-per-USD']), rate: decimal(o.rate, true) }
  if (Date.parse(result.validUntil) < Date.parse(result.at)) throw new Error('invalid')
  return result
}
function usage(v: unknown, now: number, provider: Observation['provider']): Usage {
  const o = object(v)
  const u: Usage = {
    scope: choice(o.scope, ['request', 'conversation']), coverage: choice(o.coverage, ['partial', 'complete']),
    quality: choice(o.quality, ['measured', 'estimated', 'unavailable']), source: text(o.source, 500), at: observed(o.at, now), model: text(o.model), tokens: tokens(o.tokens),
  }
  if (o.requestId !== undefined) u.requestId = text(o.requestId)
  if (u.quality === 'unavailable' && Object.keys(u.tokens).length > 1) throw new Error('invalid')
  if (u.tokens.semantics === 'anthropic' && provider !== 'claude-code') throw new Error('invalid')
  if (u.tokens.semantics === 'openai' && provider === 'claude-code') throw new Error('invalid')
  if (o.tariff !== undefined) u.tariff = tariff(o.tariff, now)
  if (o.exchange !== undefined) u.exchange = exchange(o.exchange, now)
  if (o.billing !== undefined) {
    const b = object(o.billing)
    u.billing = { kind: choice(b.kind, ['billed']), source: text(b.source, 500), at: observed(b.at, now), usd: decimal(b.usd) }
  }
  return u
}
function quota(v: unknown, now: number): QuotaWindow {
  const o = object(v)
  const timezone = text(o.timezone)
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { throw new Error('invalid') }
  return { id: text(o.id), label: text(o.label), accountScope: choice(o.accountScope, ['authorized-account']), model: text(o.model),
    timezone, resetAt: timestamp(o.resetAt), source: text(o.source, 500), at: observed(o.at, now), quality: choice(o.quality, ['confirmed', 'predicted']) }
}

export function parsePricing(v: unknown, now = Date.now()): PricingConfiguration | null {
  try {
    const o = object(v)
    if (!Array.isArray(o.tariffs) || o.tariffs.length > 32 || JSON.stringify(v).length > MAX_PAYLOAD) return null
    const tariffs = o.tariffs.map(r => tariff(r, now))
    const fx = o.exchange === undefined ? undefined : exchange(o.exchange, now)
    if (tariffs.some(r => r.origin !== 'manual') || (fx && fx.origin !== 'manual')) return null
    if (new Set(tariffs.map(r => `${r.provider}:${r.model}`)).size !== tariffs.length) return null
    return { tariffs, ...(fx ? { exchange: fx } : {}) }
  } catch { return null }
}

/** Whitelist reconstruction: unknown keys, paths, account identifiers and transcripts never enter state. Errors contain no payload. */
export function parseObservation(v: unknown, now = Date.now()): Observation | null {
  try {
    if (JSON.stringify(v).length > MAX_PAYLOAD) return null
    const o = object(v)
    if (o.schemaVersion !== 1) return null
    const source = choice(o.source, ['manual', 'official-telemetry', 'synthetic', 'agent-bridge'])
    const provider = choice(o.provider, providers)
    if (source === 'official-telemetry' && provider !== 'codex' && provider !== 'claude-code') return null
    const result: Observation = {
      schemaVersion: 1, eventId: text(o.eventId), provider, agentId: text(o.agentId), sessionId: text(o.sessionId), source,
      conversationTitle: field(o.conversationTitle, 1000, source), activity: field(o.activity, 500, source), contextSummary: field(o.contextSummary, 8000, source),
      status: statuses.includes(o.status as Observation['status']) ? o.status as Observation['status'] : 'unknown',
      updatedAt: observed(o.updatedAt, now), expiresAt: timestamp(o.expiresAt), quotaWindows: [],
    }
    const ttl = Date.parse(result.expiresAt) - Date.parse(result.updatedAt)
    if (ttl <= 0 || ttl > 24 * 3600_000) return null
    if (o.runId !== undefined) result.runId = text(o.runId)
    if (o.parentAgentId !== undefined) result.parentAgentId = text(o.parentAgentId)
    if (o.usage !== undefined) result.usage = usage(o.usage, now, provider)
    if (o.quotaWindows !== undefined) {
      if (!Array.isArray(o.quotaWindows) || o.quotaWindows.length > 8) return null
      result.quotaWindows = o.quotaWindows.map(q => quota(q, now))
      if (new Set(result.quotaWindows.map(q => q.id)).size !== result.quotaWindows.length) return null
    }
    return result
  } catch { return null }
}
