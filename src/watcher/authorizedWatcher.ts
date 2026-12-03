import type { Plugin, ViteDevServer } from 'vite'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer, WebSocket } from 'ws'
import { ObservationLedger } from '../observability/ledger.ts'
import { MAX_PAYLOAD } from '../observability/validate.ts'
import { AgentHub } from '../communication/hub.ts'
import { PlannerBoard, comandoPlanner } from '../planner/board.ts'
import { Despachante, type OpcoesDespachante } from '../planner/despachante.ts'

const loopback = (address?: string) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '')
function allowed(req: IncomingMessage, originRequired: boolean) {
  if (!loopback(req.socket.remoteAddress)) return false
  try {
    const host = new URL(`http://${req.headers.host}`)
    if (!['127.0.0.1', '[::1]', 'localhost'].includes(host.hostname)) return false
  } catch { return false }
  if (!req.headers.origin) return !originRequired
  try { const origin = new URL(req.headers.origin); return origin.protocol === 'http:' && origin.host === req.headers.host } catch { return false }
}

const PLANNER_ERROS = ['invalid-text', 'invalid-manifest', 'unknown-demand', 'pending-folder', 'not-draft', 'capacity', 'invalid-command', 'unknown-step', 'step-finished']

export interface OpcoesWatcher {
  /** Liga o despacho: o aceite acorda a CLI do carimbo e depois a do auditor. Desligado, a etapa fica carimbada esperando. */
  agentes?: boolean | OpcoesDespachante
}

/** Same /ws transport; no private watcher imports or filesystem readers. Child processes only when `agentes` is on. */
export function authorizedWatcher(opcoes: OpcoesWatcher = {}): Plugin {
  return {
    name: 'authorized-agent-observations',
    configureServer(server: ViteDevServer) {
      const ledger = new ObservationLedger()
      const planner = new PlannerBoard()
      const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate: false })
      let pending: ReturnType<typeof setTimeout> | undefined
      const plannerSnapshot = () => ({ ...planner.snapshot(), despacho: Boolean(despachante) })
      const snapshot = () => JSON.stringify({ ...ledger.snapshot(), communication: hub.snapshot(), planner: plannerSnapshot() })
      const broadcast = () => {
        pending = undefined
        const data = snapshot()
        for (const client of wss.clients) {
          if (client.bufferedAmount > 4 * 1024 * 1024) client.close(1013)
          else if (client.readyState === WebSocket.OPEN) client.send(data)
        }
      }
      const schedule = () => { if (!pending) pending = setTimeout(broadcast, 150) }
      const hub = new AgentHub(ledger, schedule)
      const despachante = opcoes.agentes ? new Despachante(planner, schedule, typeof opcoes.agentes === 'object' ? opcoes.agentes : {}) : null
      const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        if (req.url !== '/ws') return
        if (!allowed(req, true) || wss.clients.size >= 8) { socket.destroy(); return }
        wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req))
      }
      server.httpServer?.on('upgrade', upgrade)
      wss.on('connection', ws => {
        ws.send(snapshot())
        let window = Date.now(), count = 0
        ws.on('error', () => {}) // Do not log payloads or protocol error contents.
        ws.on('message', raw => {
          if (Date.now() - window >= 1000) { window = Date.now(); count = 0 }
          if (++count > 20) { ws.close(1008); return }
          let message: Record<string, unknown>
          try { message = JSON.parse(String(raw)) } catch { return }
          if (!message || typeof message !== 'object') return
          if (message.type === 'RESYNC') { ws.send(snapshot()); return }
          if (message.type === 'CLEAR_OBSERVATIONS') { hub.clear(); ledger.clear(); schedule(); return }
          if (message.type === 'AGENT_COMMAND') {
            try {
              if (message.action === 'approve') hub.authorize(String(message.peerId))
              else if (message.action === 'revoke') hub.revoke(String(message.peerId))
              else if (message.action === 'send') hub.send(null, message.message)
              else throw new Error('invalid-command')
              ws.send(JSON.stringify({ type: 'AGENT_RESULT', result: 'accepted' }))
            } catch { ws.send(JSON.stringify({ type: 'AGENT_RESULT', result: 'rejected' })) }
            schedule(); return
          }
          if (message.type === 'PLANNER_COMMAND') {
            try {
              const result = comandoPlanner(planner, message)
              const fala = result && typeof result === 'object' && 'fala' in result ? String(result.fala) : ''
              despachante?.sincronizar()
              ws.send(JSON.stringify({ type: 'PLANNER_RESULT', result: 'accepted', fala, planner: plannerSnapshot() }))
            } catch (error) {
              const code = error instanceof Error && PLANNER_ERROS.includes(error.message) ? error.message : 'invalid-request'
              ws.send(JSON.stringify({ type: 'PLANNER_RESULT', result: 'rejected', error: code }))
            }
            schedule(); return
          }
          if (message.type === 'CONFIGURE_PRICING') {
            const valid = ledger.configurePricing(message.pricing)
            ws.send(JSON.stringify({ type: 'IMPORT_RESULT', result: valid ? 'pricing-accepted' : 'pricing-rejected' }))
            schedule(); return
          }
          if (message.type !== 'IMPORT_OBSERVATION' || !message.observation || typeof message.observation !== 'object') return
          const input = message.observation as Record<string, unknown>
          // Browser imports never establish official connection; billing exports remain user-declared.
          if (input.source !== 'manual' && input.source !== 'synthetic') { ws.send(JSON.stringify({ type: 'IMPORT_RESULT', result: 'rejected' })); return }
          const result = ledger.ingest(input)
          ws.send(JSON.stringify({ type: 'IMPORT_RESULT', result }))
          if (result === 'accepted') schedule()
        })
      })
      let agentWindow = Date.now(), agentCount = 0
      server.middlewares.use('/api/agent-office', (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        if (!allowed(req, false) || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') { res.statusCode = 403; res.end(); return }
        if (Date.now() - agentWindow >= 1000) { agentWindow = Date.now(); agentCount = 0 }
        if (++agentCount > 40) { res.statusCode = 429; res.end(); return }
        const chunks: Buffer[] = []; let length = 0
        req.on('error', () => {})
        req.on('data', (chunk: Buffer) => { length += chunk.length; if (length > MAX_PAYLOAD) req.destroy(); else chunks.push(chunk) })
        req.on('end', async () => {
          try {
            const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            const ticket = req.headers.authorization?.replace(/^Bearer /, '') ?? ''
            let result: unknown
            switch (input?.action) {
              case 'join': result = hub.join(input.identity); break
              case 'heartbeat': result = hub.heartbeat(ticket); break
              case 'list': result = hub.list(ticket); break
              case 'publish': result = hub.publish(ticket, input.observation); break
              case 'send': result = hub.send(ticket, input.message); break
              case 'receive': result = await hub.receive(ticket, Number.isFinite(input.waitMs) ? Math.max(0, Math.min(input.waitMs, 25000)) : 0); break
              case 'ack': result = hub.ack(ticket, String(input.messageId)); break
              case 'leave': { const peer = hub.authenticate(ticket, false); hub.revoke(peer.id); result = { left: true }; break }
              default: throw new Error('invalid-command')
            }
            if (!res.destroyed) res.end(JSON.stringify({ ok: true, result }))
          } catch (error) {
            // Only controlled error codes; never request text, identity, token, provider errors or stack traces.
            const permitted = ['unauthorized', 'pairing-required', 'identity-in-use', 'unknown-recipient', 'invalid-reply', 'idempotency-conflict', 'message-capacity', 'peer-capacity']
            const code = error instanceof Error && permitted.includes(error.message) ? error.message : 'invalid-request'
            if (!res.destroyed) { res.statusCode = code === 'unauthorized' || code === 'pairing-required' ? 403 : 400; res.end(JSON.stringify({ ok: false, error: code })) }
          }
        })
      })
      let plannerWindow = Date.now(), plannerCount = 0
      server.middlewares.use('/api/planner', (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        const tipo = String(req.headers['content-type'] ?? '').split(';')[0].trim()
        if (!allowed(req, false) || req.method !== 'POST' || tipo !== 'application/json') { res.statusCode = 403; res.end(); return }
        if (Date.now() - plannerWindow >= 1000) { plannerWindow = Date.now(); plannerCount = 0 }
        if (++plannerCount > 20) { res.statusCode = 429; res.end(); return }
        const chunks: Buffer[] = []; let length = 0
        req.on('error', () => {})
        req.on('data', (chunk: Buffer) => { length += chunk.length; if (length > MAX_PAYLOAD) req.destroy(); else chunks.push(chunk) })
        req.on('end', () => {
          try {
            const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            const result = comandoPlanner(planner, input ?? {})
            const fala = result && typeof result === 'object' && 'fala' in result ? String((result as { fala: string }).fala) : ''
            despachante?.sincronizar()
            if (!res.destroyed) res.end(JSON.stringify({ ok: true, fala, planner: plannerSnapshot() }))
            schedule()
          } catch (error) {
            const code = error instanceof Error && PLANNER_ERROS.includes(error.message) ? error.message : 'invalid-request'
            if (!res.destroyed) { res.statusCode = 400; res.end(JSON.stringify({ ok: false, error: code })) }
          }
        })
      })
      // Opt-in forwarding endpoint for an explicitly configured local official exporter/bridge.
      // Not an OTLP collector: only the documented normalized whitelist is accepted.
      let intakeWindow = Date.now(), intakeCount = 0
      server.middlewares.use('/api/observations', (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        if (process.env.AGENT_OFFICE_INGEST !== '1' || !allowed(req, false) || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') { res.statusCode = 403; res.end(); return }
        if (Date.now() - intakeWindow >= 1000) { intakeWindow = Date.now(); intakeCount = 0 }
        if (++intakeCount > 20) { res.statusCode = 429; res.end(); return }
        const chunks: Buffer[] = []
        let length = 0
        req.on('data', (chunk: Buffer) => { length += chunk.length; if (length > MAX_PAYLOAD) req.destroy(); else chunks.push(chunk) })
        req.on('error', () => {})
        req.on('end', () => {
          let result: string = 'rejected'
          try {
            const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            if (input?.source !== 'agent-bridge') result = ledger.ingest(input)
          } catch { /* generic response only */ }
          res.statusCode = result === 'rejected' ? 400 : result === 'capacity' ? 429 : 200
          res.end(JSON.stringify({ result }))
          if (result === 'accepted') schedule()
        })
      })
      const timer = setInterval(broadcast, 15_000)
      server.httpServer?.once('close', () => {
        clearInterval(timer); clearTimeout(pending); server.httpServer?.off('upgrade', upgrade)
        despachante?.encerrar()
        for (const client of wss.clients) client.terminate()
        wss.close(); hub.clear(); ledger.clear(); clearTimeout(pending)
      })
    },
  }
}
