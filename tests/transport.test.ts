import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { WebSocket } from 'ws'
import { authorizedWatcher } from '../src/watcher/authorizedWatcher.ts'
import { fixture } from '../src/observability/fixtures.ts'

function waitMessage(socket: WebSocket, matches: (v: any) => boolean): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off('message', listen); reject(new Error('Message timeout')) }, 4000)
    function listen(data: unknown) {
      const value = JSON.parse(String(data))
      if (matches(value)) { clearTimeout(timer); socket.off('message', listen); resolve(value) }
    }
    socket.on('message', listen)
  })
}
test('local WebSocket import/replay/resync/reconnect, intake disabled, origin enforcement and cleanup', async () => {
  const server = await createServer({ configFile: false, plugins: [authorizedWatcher()], server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' })
  const clients: WebSocket[] = []
  try {
    await server.listen()
    const address = server.httpServer!.address() as { port: number }
    const origin = `http://127.0.0.1:${address.port}`, url = `ws://127.0.0.1:${address.port}/ws`
    const socket = new WebSocket(url, { origin }); clients.push(socket)
    const first = await waitMessage(socket, v => v.type === 'OBSERVATIONS')
    assert.equal(first.agents.length, 0)
    const event = fixture('codex')
    let accepted = waitMessage(socket, v => v.type === 'IMPORT_RESULT')
    const populated = waitMessage(socket, v => v.type === 'OBSERVATIONS' && v.agents.length === 1)
    socket.send(JSON.stringify({ type: 'IMPORT_OBSERVATION', observation: event }))
    assert.equal((await accepted).result, 'accepted')
    const snapshot = await populated
    accepted = waitMessage(socket, v => v.type === 'IMPORT_RESULT')
    socket.send(JSON.stringify({ type: 'IMPORT_OBSERVATION', observation: event }))
    assert.equal((await accepted).result, 'duplicate')
    const resynced = waitMessage(socket, v => v.type === 'OBSERVATIONS')
    socket.send(JSON.stringify({ type: 'RESYNC' }))
    assert.equal((await resynced).conversations[0].requests.length, 1)
    socket.close()
    const reconnected = new WebSocket(url, { origin }); clients.push(reconnected)
    const restored = await waitMessage(reconnected, v => v.type === 'OBSERVATIONS')
    assert.deepEqual(restored.conversations, snapshot.conversations)
    accepted = waitMessage(reconnected, v => v.type === 'IMPORT_RESULT')
    reconnected.send(JSON.stringify({ type: 'IMPORT_OBSERVATION', observation: { ...event, source: 'official-telemetry' } }))
    assert.equal((await accepted).result, 'rejected')
    const response = await fetch(`${origin}/api/observations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event) })
    assert.equal(response.status, 403)
    const forbidden = new WebSocket(url, { origin: 'https://untrusted.example' }); clients.push(forbidden)
    await new Promise<void>((resolve, reject) => { forbidden.on('error', () => resolve()); forbidden.on('open', () => reject(new Error('Unexpected external-origin access'))) })
    const cleared = waitMessage(reconnected, v => v.type === 'OBSERVATIONS' && !v.agents.length)
    reconnected.send(JSON.stringify({ type: 'CLEAR_OBSERVATIONS' }))
    assert.equal((await cleared).conversations.length, 0)
  } finally {
    for (const socket of clients) socket.terminate()
    await server.close()
  }
})
