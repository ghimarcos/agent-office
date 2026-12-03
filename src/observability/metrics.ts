import type { Cost, Observation, RequestUsage, Tokens, Usage } from './contract.ts'

const SCALE = 10n ** 18n
function fixed(value: string): bigint {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(18, '0'))
}
function decimal(value: bigint): string {
  const whole = value / SCALE
  const fraction = (value % SCALE).toString().padStart(18, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : `${whole}`
}
export function sumMoney(values: string[]): string | undefined {
  return values.length ? decimal(values.reduce((n, v) => n + fixed(v), 0n)) : undefined
}
export function formatMoney(value: string | undefined, currency: 'USD' | 'BRL'): string {
  if (value === undefined) return 'Indisponível'
  // Round only at display; exact per-request values remain in the ledger.
  const n = fixed(value)
  const micros = (n + 500_000_000_000n) / 1_000_000_000_000n
  return `${currency} ${micros / 1_000_000n},${(micros % 1_000_000n).toString().padStart(6, '0')}`
}
export function tokenTotal(t: Tokens): number | undefined {
  if (t.total !== undefined) return t.total
  if (t.input === undefined || t.output === undefined || t.semantics === 'aggregate-only') return undefined
  if (t.semantics === 'openai') return t.input + t.output
  if (t.cacheRead === undefined || t.cacheWrite === undefined) return undefined
  return t.input + t.output + t.cacheRead + t.cacheWrite
}
export function calculateCost(u: Usage, provider: Observation['provider'], now: number): Cost {
  const cost: Cost = { costKind: 'unavailable', quality: 'unavailable', source: u.source, at: u.at }
  if (u.billing) {
    Object.assign(cost, { costKind: 'billed', quality: 'measured', source: u.billing.source, at: u.billing.at, usd: u.billing.usd })
  } else if (u.tariff && u.quality !== 'unavailable') {
    const t = u.tokens, r = u.tariff
    // Cache counts must be explicitly reported, including actual zero. No guessed tier/model/rate.
    if (r.provider !== provider || r.model !== u.model || Date.parse(r.effectiveAt) > Date.parse(u.at) ||
        t.semantics === 'aggregate-only' || t.input === undefined || t.output === undefined || t.cacheRead === undefined || t.cacheWrite === undefined ||
        (t.cacheRead > 0 && r.cacheRead === undefined) || (t.cacheWrite > 0 && r.cacheWrite === undefined)) return cost
    const base = t.input - (t.semantics === 'openai' ? t.cacheRead + t.cacheWrite : 0)
    const usd = (BigInt(base) * fixed(r.input) + BigInt(t.output) * fixed(r.output) +
      BigInt(t.cacheRead) * fixed(r.cacheRead ?? '0') + BigInt(t.cacheWrite) * fixed(r.cacheWrite ?? '0')) / 1_000_000n
    Object.assign(cost, { costKind: 'api-equivalent', quality: 'estimated', source: r.source, usd: decimal(usd), tariff: { ...r } })
    if (now > Date.parse(r.validUntil)) cost.warning = 'Tarifa defasada; último valor explicitamente informado.'
  }
  if (cost.usd !== undefined && u.exchange) {
    cost.exchange = { ...u.exchange }
    cost.brl = decimal(fixed(cost.usd) * fixed(u.exchange.rate) / SCALE)
    if (now > Date.parse(u.exchange.validUntil)) cost.warning = [cost.warning, 'Câmbio defasado; último valor explicitamente informado.'].filter(Boolean).join(' ')
  }
  return cost
}
export function summarizeRequests(rows: RequestUsage[]) {
  const totals = rows.map(r => tokenTotal(r.usage.tokens))
  const known = totals.filter((v): v is number => v !== undefined)
  const costs = (kind: Cost['costKind'], currency: 'usd' | 'brl') => {
    const selected = rows.filter(r => r.cost.costKind === kind)
    const values = selected.map(r => r.cost[currency]).filter((v): v is string => v !== undefined)
    return { value: sumMoney(values), partial: values.length !== rows.length }
  }
  return {
    tokens: known.length ? known.reduce((n, t) => n + t, 0) : undefined,
    partial: known.length !== rows.length || rows.some(r => r.usage.coverage !== 'complete'),
    quality: !known.length ? 'unavailable' as const : rows.some(r => r.usage.quality === 'estimated') ? 'estimated' as const : 'measured' as const,
    estimatedUSD: costs('api-equivalent', 'usd'), estimatedBRL: costs('api-equivalent', 'brl'),
    billedUSD: costs('billed', 'usd'), billedBRL: costs('billed', 'brl'),
  }
}
