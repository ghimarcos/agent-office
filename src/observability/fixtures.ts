import type { Observation, Provider, Usage } from './contract.ts'

/** Entirely invented identifiers, text, rates and exchange; never market data. */
export function fixture(provider: Provider, now = Date.now(), patch: Partial<Observation> = {}): Observation {
  const at = new Date(now).toISOString()
  const source = 'synthetic' as const
  const field = (value: string | null) => ({ value, source, availability: value ? 'available' as const : 'unavailable' as const })
  const usage: Usage = {
    requestId: 'synthetic-request-1', scope: 'request', coverage: 'partial', quality: 'measured', source: 'Fixture sintética (não é medição real)', at, model: 'synthetic-model',
    tokens: { semantics: provider === 'claude-code' ? 'anthropic' : 'openai', input: 1000, output: 300, cacheRead: 200, cacheWrite: 0, reasoning: 100 },
    tariff: { id: 'fixture-rate-v1', provider, model: 'synthetic-model', source: 'Tarifa fictícia de teste', origin: 'manual', effectiveAt: at, checkedAt: at,
      validUntil: new Date(now + 3600_000).toISOString(), currency: 'USD', unit: 'million-tokens', condition: 'Somente teste sintético; nenhuma tarifa real', input: '2', output: '10', cacheRead: '0.5', cacheWrite: '2.5' },
    exchange: { id: 'fixture-fx', source: 'Câmbio fictício de teste', origin: 'manual', at, validUntil: new Date(now + 3600_000).toISOString(), convention: 'BRL-per-USD', rate: '5' },
  }
  return { schemaVersion: 1, eventId: 'synthetic-event-1', provider, agentId: 'demo-agent', sessionId: `demo-${provider}`, runId: 'run-1', source,
    conversationTitle: field(`Demonstração · ${provider}`), activity: field('Validando uma fixture sintética'),
    contextSummary: field('Texto fictício fornecido para demonstrar contexto autorizado. Nenhuma conversa privada foi lida.'),
    status: 'working', updatedAt: at, expiresAt: new Date(now + 120_000).toISOString(), usage, quotaWindows: [], ...patch }
}
export function demoEvents(now = Date.now()): Observation[] {
  const codex = fixture('codex', now)
  const claude = fixture('claude-code', now, { contextSummary: { value: null, source: 'synthetic', availability: 'unavailable' } })
  const long = 'Título autorizado muito longo & caracteres <especiais> — '.repeat(14)
  return [codex, claude, fixture('codex', now, { sessionId: 'demo-other-session', conversationTitle: { value: long, source: 'synthetic', availability: 'available' } }),
    fixture('claude-code', now, { agentId: 'demo-child', parentAgentId: 'demo-agent', conversationTitle: { value: '', source: 'synthetic', availability: 'unavailable' }, usage: undefined }),
    fixture('codex', now - 180_000, { sessionId: 'demo-expired', usage: undefined }), codex,
    fixture('codex', now - 1000, { eventId: 'out-of-order', usage: undefined, conversationTitle: { value: 'Título antigo que não deve substituir o atual', source: 'synthetic', availability: 'available' } })]
}
