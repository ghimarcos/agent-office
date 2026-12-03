export const providers = ['chatgpt', 'codex', 'dot', 'claude-code'] as const
export type Provider = typeof providers[number]
export const statuses = ['working', 'waiting', 'idle', 'failed', 'finished', 'unknown', 'unavailable', 'stale'] as const
export type Status = typeof statuses[number]
export type Quality = 'measured' | 'estimated' | 'unavailable'
export type Source = 'manual' | 'official-telemetry' | 'synthetic' | 'agent-bridge'
export interface TextField { value: string | null; source: Source; availability: 'available' | 'unavailable' }
export interface Tokens {
  input?: number; output?: number; cacheRead?: number; cacheWrite?: number; reasoning?: number; total?: number
  /** OpenAI: cache included in input; Claude: cache additional to input. Reasoning is a subset of output. */
  semantics: 'openai' | 'anthropic' | 'aggregate-only'
}
export interface Tariff {
  id: string; model: string; provider: Provider; source: string; origin: 'manual' | 'official'
  effectiveAt: string; checkedAt: string; validUntil: string
  currency: 'USD'; unit: 'million-tokens'; condition: string
  /** Decimal strings: USD / million tokens, up to six decimals. */
  input: string; output: string; cacheRead?: string; cacheWrite?: string
}
export interface Exchange {
  id: string; source: string; origin: 'manual' | 'official'; at: string; validUntil: string
  convention: 'BRL-per-USD'; rate: string
}
export interface PricingConfiguration { tariffs: Tariff[]; exchange?: Exchange }
export interface Billing { kind: 'billed'; source: string; at: string; usd: string }
export interface Usage {
  requestId?: string; scope: 'request' | 'conversation'; coverage: 'partial' | 'complete'
  quality: Quality; source: string; at: string; model: string; tokens: Tokens
  tariff?: Tariff; exchange?: Exchange; billing?: Billing
}
export interface QuotaWindow {
  id: string; label: string; accountScope: 'authorized-account'; model: string; timezone: string
  resetAt: string; source: string; at: string; quality: 'confirmed' | 'predicted'
}
export interface Observation {
  schemaVersion: 1; eventId: string; provider: Provider; agentId: string; sessionId: string
  runId?: string; parentAgentId?: string; source: Source
  conversationTitle: TextField; activity: TextField; contextSummary: TextField
  status: Status; updatedAt: string; expiresAt: string
  usage?: Usage; quotaWindows: QuotaWindow[]
}
export interface Cost {
  costKind: 'api-equivalent' | 'billed' | 'unavailable'; quality: Quality; source: string; at: string
  /** Exact decimal amounts, serialized without floating point accumulation. */
  usd?: string; brl?: string; tariff?: Tariff; exchange?: Exchange; warning?: string
}
export interface RequestUsage { eventId: string; agentId: string; runId?: string; usage: Usage; cost: Cost }
export interface ConversationUsage {
  provider: Provider; sessionId: string; requests: RequestUsage[]; aggregate?: RequestUsage
  coverage: 'partial' | 'complete'; limited: boolean
}
export interface ProviderState {
  provider: Provider; availability: 'unavailable' | 'manual' | 'connected' | 'synthetic' | 'stale'; reason: string
}
export interface ObservationSnapshot {
  type: 'OBSERVATIONS'; schemaVersion: 1; revision: number; generatedAt: string
  agents: Observation[]; conversations: ConversationUsage[]; providers: ProviderState[]
  pricing: PricingConfiguration; pricingWarning?: string
}
export const agentKey = (v: Pick<Observation, 'provider' | 'sessionId' | 'agentId' | 'runId'>) =>
  JSON.stringify([v.provider, v.sessionId, v.agentId, v.runId ?? null])
export const conversationKey = (v: Pick<Observation, 'provider' | 'sessionId'>) => JSON.stringify([v.provider, v.sessionId])

export const providerLabels: Record<Provider, string> = { chatgpt: 'ChatGPT', codex: 'Codex', dot: 'dot', 'claude-code': 'Claude Code' }
export const statusLabels: Record<Status, string> = {
  working: 'Trabalhando', waiting: 'Aguardando', idle: 'Inativo', failed: 'Falha', finished: 'Execução finalizada',
  unknown: 'Desconhecido', unavailable: 'Indisponível', stale: 'Desatualizado',
}
export const qualityLabels: Record<Quality, string> = { measured: 'medido', estimated: 'estimado', unavailable: 'indisponível' }
