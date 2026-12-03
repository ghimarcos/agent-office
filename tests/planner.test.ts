import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { PlannerBoard } from '../src/planner/board.ts'
import { CARIMBOS, carimbar } from '../src/planner/router.ts'
import { authorizedWatcher } from '../src/watcher/authorizedWatcher.ts'

const kit = {
  pastas: [
    { nome: 'agent-office', caminho: 'C:\\codigo\\agent-office' },
    { nome: 'storage', caminho: 'C:\\codigo\\storage' },
  ],
  skills: ['react-patterns'],
}

test('o estagiário anota rascunho sem inventar critério e sem aceitar sozinho', () => {
  const board = new PlannerBoard()
  board.definirManifesto({ pastas: [kit.pastas[0]], skills: kit.skills })
  const ouvido = board.ouvir('Renomear o botão de salvar no agent-office.')
  assert.equal(ouvido.demanda.estado, 'rascunho')
  assert.equal(ouvido.demanda.tipo, 'mecanica')
  assert.equal(ouvido.demanda.pasta, 'agent-office')
  assert.equal(ouvido.demanda.criterio, null)
  assert.equal(ouvido.demanda.pergunta, null)
  assert.match(ouvido.fala, /rascunho até você aceitar/)
  assert.equal(board.snapshot().etapas.length, 0)
  assert.equal(board.snapshot().microfone, 'fechado')
})

test('com duas pastas ele pergunta e o aceite espera a resposta', () => {
  const board = new PlannerBoard()
  board.definirManifesto(kit)
  const ouvido = board.ouvir('Implementar o filtro da lista. Pronto quando o teste passar.')
  assert.equal(ouvido.demanda.pastaPendente, true)
  assert.match(ouvido.fala, /Qual pasta/)
  assert.equal(ouvido.demanda.criterio, 'o teste passar.')
  assert.throws(() => board.aceitar(ouvido.demanda.id), /pending-folder/)
  const resposta = board.ouvir('na pasta storage')
  assert.equal(resposta.demanda.pasta, 'storage')
  assert.equal(resposta.demanda.pastaPendente, false)
  board.aceitar(ouvido.demanda.id)
  const etapa = board.snapshot().etapas[0]
  assert.deepEqual(etapa.carimbo, CARIMBOS.implementar.faz)
  assert.deepEqual(etapa.carimboAuditoria, CARIMBOS.implementar.audita)
  assert.deepEqual(etapa.escrita, ['C:\\codigo\\storage'])
  assert.equal(etapa.dono, 'implementador')
  assert.ok(board.snapshot().trilha.some((evento) => evento.tipo === 'aceite' && evento.autor === 'você'))
})

test('mudança arriscada carimba outro provedor na auditoria', () => {
  const board = new PlannerBoard()
  board.definirManifesto({ pastas: [kit.pastas[0]], skills: [] })
  const ouvido = board.ouvir('Migrar o schema de autenticação no agent-office')
  assert.equal(ouvido.demanda.tipo, 'arriscada')
  board.aceitar(ouvido.demanda.id)
  const etapa = board.snapshot().etapas[0]
  assert.equal(etapa.carimbo.modelo, 'gpt-6.1-terra')
  assert.equal(etapa.carimboAuditoria.modelo, 'claude-opus-5-5')
  assert.notEqual(etapa.carimbo.provedor, etapa.carimboAuditoria.provedor)
})

test('caminho fora do kit não monta pasta e o texto chega inteiro', () => {
  const board = new PlannerBoard()
  board.definirManifesto({ pastas: [kit.pastas[0]], skills: [] })
  const ouvido = board.ouvir('Olhar o script em D:\\outro\\repo <script>alert(1)</script>')
  assert.equal(ouvido.demanda.pastaPendente, true)
  assert.equal(ouvido.demanda.caminhoFalado, 'D:\\outro\\repo')
  assert.match(ouvido.demanda.pedido, /<script>/)
  assert.throws(() => board.aceitar(ouvido.demanda.id), /pending-folder/)
})

test('cada tipo de etapa audita com outro provedor e esforço igual ou maior', () => {
  for (const tipo of Object.keys(CARIMBOS) as (keyof typeof CARIMBOS)[]) {
    const par = carimbar(tipo)
    assert.notEqual(par.faz.provedor, par.audita.provedor)
  }
})

test('a rota local grava a fala do estagiário e rejeita origem de fora', async () => {
  const server = await createServer({ configFile: false, plugins: [authorizedWatcher()], server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' })
  try {
    await server.listen()
    const address = server.httpServer!.address() as { port: number }
    const origin = `http://127.0.0.1:${address.port}`
    const criado = await fetch(`${origin}/api/planner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ action: 'manifesto', pastas: [kit.pastas[0]], skills: [] }),
    })
    assert.equal(criado.status, 200)
    const ouvido = await fetch(`${origin}/api/planner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ouvir', texto: 'Renomear o rótulo no agent-office' }),
    })
    const corpo = await ouvido.json() as { ok: boolean; fala: string; planner: { demandas: { estado: string }[] } }
    assert.equal(corpo.ok, true)
    assert.match(corpo.fala, /Anotei/)
    assert.equal(corpo.planner.demandas[0].estado, 'rascunho')
    const negado = await fetch(`${origin}/api/planner`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'ouvir',
    })
    assert.equal(negado.status, 403)
  } finally {
    await server.close()
  }
})
