import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { WebSocket } from 'ws'
import { createServer as createHttpServer } from 'node:http'
import { authorizedWatcher } from '../src/watcher/authorizedWatcher.ts'

function client(provider: string, base: string) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/agent-office-mcp.mjs', import.meta.url)), '--url', base, '--provider', provider, '--label', `Test ${provider}`], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  let next = 0, buffer = '', stderr = ''
  const replies = new Map<number, (v: any) => void>()
  child.stderr.on('data', chunk => { stderr += chunk })
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    buffer += chunk
    let i
    while ((i = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, i); buffer = buffer.slice(i + 1); const reply = JSON.parse(line); replies.get(reply.id)?.(reply); replies.delete(reply.id) }
  })
  const notify = (method: string, params?: unknown) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n')
  const request = (method: string, params?: unknown): Promise<any> => new Promise((resolve, reject) => {
    const id = ++next
    const timer = setTimeout(() => { replies.delete(id); reject(new Error('MCP request timeout')) }, 6000)
    replies.set(id, reply => { clearTimeout(timer); resolve(reply) })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
  return { child, request, notify, stderr: () => stderr,
    tool: async (name: string, args: unknown = {}) => {
      const response = await request('tools/call', { name, arguments: args })
      assert.equal(response.result.isError, false)
      return JSON.parse(response.result.content[0].text)
    },
    stop: async () => {
      if (child.exitCode !== null) return
      const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
      child.stdin.end(); await exited
    },
  }
}
test('ChatGPT auto identity and Codex/Claude stdio processes pair and exchange messages without duplicate identities or model calls', async () => {
  const server = await createServer({ configFile: false, plugins: [authorizedWatcher()], server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' })
  const clients: ReturnType<typeof client>[] = []
  let ui: WebSocket | undefined
  try {
    await server.listen()
    const port = (server.httpServer!.address() as { port: number }).port, base = `http://127.0.0.1:${port}`
    ui = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin: base })
    let snapshot: any
    ui.on('message', data => { const msg = JSON.parse(String(data)); if (msg.type === 'OBSERVATIONS') snapshot = msg })
    await new Promise<void>(resolve => ui!.once('open', () => resolve()))
    const a = client('codex', base), b = client('claude-code', base), chatgpt = client('auto', base); clients.push(a, b, chatgpt)
    for (const c of clients) {
      const initialize = await c.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic-test-client', version: '1' } })
      assert.equal(initialize.result.protocolVersion, '2025-06-18')
      c.notify('notifications/initialized')
      const list = await c.request('tools/list')
      assert.equal(list.result.tools.length, 7)
      if (c === chatgpt) {
        assert.equal((await c.tool('office_status')).status, 'identity-required')
        const identity = { provider: 'chatgpt', label: 'Test ChatGPT' }
        const first = await c.tool('office_connect', identity)
        assert.equal((await c.tool('office_connect', identity)).id, first.id)
        const locked = await c.request('tools/call', { name: 'office_connect', arguments: { provider: 'codex', label: 'Test Codex' } })
        assert.equal(locked.result.isError, true)
        assert.equal(locked.result.content[0].text, 'identity-locked')
      }
      assert.equal((await c.tool('office_status')).status, 'pending')
      const refused = await c.request('tools/call', { name: 'office_agents', arguments: {} })
      assert.equal(refused.result.isError, true)
    }
    const deadline = Date.now() + 5000
    while (snapshot?.communication.peers.length !== 3 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25))
    assert.equal(snapshot.communication.peers.length, 3)
    assert.equal(snapshot.communication.peers.filter((p: any) => p.provider === 'chatgpt').length, 1)
    const peers = snapshot.communication.peers
    for (const peer of peers) {
      const authorized = new Promise<void>(resolve => {
        const listener = (data: unknown) => { if (JSON.parse(String(data)).type === 'AGENT_RESULT') { ui!.off('message', listener); resolve() } }
        ui!.on('message', listener)
      })
      ui.send(JSON.stringify({ type: 'AGENT_COMMAND', action: 'approve', peerId: peer.id }))
      await authorized
    }
    const aId = (await a.tool('office_status')).id, bId = (await b.tool('office_status')).id
    assert.equal((await a.tool('office_agents')).length, 3)
    await a.tool('office_publish', { status: 'working', conversationTitle: 'Synthetic authorized Codex task', contextSummary: 'Synthetic explicit summary' })
    await b.tool('office_publish', { status: 'waiting', conversationTitle: 'Synthetic authorized Claude task' })
    const request = { to: bId, kind: 'task', text: 'Review synthetic fixture only', clientMessageId: 'review-1' }
    const sent = await a.tool('office_send', request)
    assert.equal((await a.tool('office_send', request)).id, sent.id)
    assert.equal((await b.tool('office_receive', { waitMs: 0 })).messages[0].id, sent.id)
    assert.equal((await a.tool('office_receive', { waitMs: 0 })).messages.length, 0)
    const chatId = (await chatgpt.tool('office_status')).id
    await chatgpt.tool('office_publish', { status: 'waiting', conversationTitle: 'Synthetic ChatGPT authorized context' })
    await b.tool('office_send', { to: chatId, kind: 'message', text: 'Synthetic message to ChatGPT', clientMessageId: 'chatgpt-1' })
    const chatMessage = (await chatgpt.tool('office_receive', { waitMs: 0 })).messages[0]
    assert.equal(chatMessage.to, chatId)
    await chatgpt.tool('office_ack', { messageId: chatMessage.id })
    await b.tool('office_ack', { messageId: sent.id })
    await b.tool('office_send', { to: aId, kind: 'result', text: 'Synthetic fixture reviewed; no user acceptance inferred', replyTo: sent.id, clientMessageId: 'result-1' })
    const reply = (await a.tool('office_receive', { waitMs: 0 })).messages[0]
    assert.equal(reply.replyTo, sent.id)
    await a.tool('office_ack', { messageId: reply.id })
    assert.equal((await a.tool('office_receive', { waitMs: 0 })).messages.length, 0)
    for (const c of clients) assert.equal(c.stderr(), '')
  } finally {
    for (const c of clients) await c.stop()
    ui?.terminate()
    await server.close()
  }
})

test('MCP reports heartbeat outage and revoked pairing, then reconnects without inheriting approval or exposing secrets', async () => {
  let mode = 'pending', generation = 0, joins = 0
  const secret = 'synthetic-ticket-not-for-output'
  const server = createHttpServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    const action = JSON.parse(body).action
    res.setHeader('Content-Type', 'application/json')
    if (action === 'join') { joins++; res.end(JSON.stringify({ ok: true, result: { id: `peer-${++generation}`, ticket: secret, status: 'pending' } })); return }
    if (mode === 'outage') { req.socket.destroy(); return }
    if (mode === 'revoked') { res.statusCode = 403; res.end(JSON.stringify({ ok: false, error: 'unauthorized', private: secret })); return }
    res.end(JSON.stringify({ ok: true, result: { id: `peer-${generation}`, status: mode } }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const c = client('claude-code', base)
  const status = () => c.request('tools/call', { name: 'office_status', arguments: {} })
  try {
    await c.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'isolated-failure-fixture', version: '1' } })
    c.notify('notifications/initialized')
    const first = await c.tool('office_status'); assert.equal(first.status, 'pending')
    mode = 'connected'; assert.equal((await c.tool('office_status')).status, 'connected')
    mode = 'outage'
    const unavailable = await status()
    assert.equal(unavailable.result.isError, true, 'outage must not be reported as pending pairing')
    assert.equal(unavailable.result.content[0].text, 'office-unavailable')
    mode = 'connected'; assert.equal((await c.tool('office_status')).id, first.id)
    mode = 'revoked'
    const rejected = await status()
    assert.equal(rejected.result.isError, true)
    assert.equal(rejected.result.content[0].text, 'unauthorized')
    mode = 'pending'
    const rejoined = await c.tool('office_status')
    assert.equal(rejoined.status, 'pending'); assert.notEqual(rejoined.id, first.id)
    assert.equal(joins, 2)
    const denied = await c.request('tools/call', { name: 'office_agents', arguments: {} })
    assert.equal(denied.result.content[0].text, 'pairing-required')
    mode = 'outage'
    const offlineTool = await c.request('tools/call', { name: 'office_agents', arguments: {} })
    assert.equal(offlineTool.result.content[0].text, 'office-unavailable')
    for (const reply of [unavailable, rejected, denied, offlineTool]) assert.ok(!JSON.stringify(reply).includes(secret))
    assert.equal(c.stderr(), '')
  } finally {
    mode = 'pending'; await c.stop(); await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
