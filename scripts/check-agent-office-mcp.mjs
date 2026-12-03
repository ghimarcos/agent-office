// Protocol diagnostic only: no model, approval, publication, mailbox or message calls.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const flags = new Map()
for (let i = 2; i < process.argv.length; i += 2) flags.set(process.argv[i], process.argv[i + 1])
const script = resolve(flags.get('--script') ?? fileURLToPath(new URL('./agent-office-mcp.mjs', import.meta.url)))
const url = flags.get('--url') ?? 'http://127.0.0.1:4300'
const child = spawn(process.execPath, [script, '--url', url, '--provider', 'claude-code', '--label', 'Diagnóstico MCP (sem modelo)'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
let serial = 0, buffer = '', stderrBytes = 0
const pending = new Map()
const exited = new Promise(resolve => { child.once('exit', resolve); child.once('error', () => resolve(null)) })
child.stderr.on('data', data => { stderrBytes += data.length })
child.stdout.setEncoding('utf8')
child.stdout.on('data', data => {
  buffer += data
  let i
  while ((i = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, i); buffer = buffer.slice(i + 1)
    try { const reply = JSON.parse(line); pending.get(reply.id)?.(reply); pending.delete(reply.id) } catch { /* never echo raw output */ }
  }
})
function request(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++serial
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error('diagnostic-timeout')) }, 35_000)
    pending.set(id, reply => { clearTimeout(timeout); resolve(reply) })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
}
try {
  const init = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agent-office-protocol-diagnostic', version: '1' } })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const list = await request('tools/list')
  const status = await request('tools/call', { name: 'office_status', arguments: {} })
  console.log(JSON.stringify({ client: 'standalone diagnostic; not T3', node: process.execPath, script, url,
    serverInfo: init.result?.serverInfo, tools: list.result?.tools?.map(t => t.name), status: status.result, stderrBytes }, null, 2))
  if (status.result?.isError || list.result?.tools?.length !== 7) process.exitCode = 1
} catch { console.error('diagnostic-failed; no raw process output shown'); process.exitCode = 1 }
finally {
  // Only this diagnostic child is closed. EOF asks it to remove its own pending peer.
  child.stdin.end()
  const timeout = setTimeout(() => child.kill(), 2000)
  await exited; clearTimeout(timeout)
}
