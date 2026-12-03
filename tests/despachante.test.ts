import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { PlannerBoard } from '../src/planner/board.ts'
import { comandoAgente, veredito, type Binario, type Comando } from '../src/planner/comandos.ts'
import { Despachante, type Executor, type Resultado } from '../src/planner/despachante.ts'
import { authorizedWatcher } from '../src/watcher/authorizedWatcher.ts'
import type { ProvedorAgente } from '../src/planner/types.ts'

const bins: Record<ProvedorAgente, Binario> = {
  codex: { arquivo: 'node', prefixo: ['codex.js'] },
  claude: { arquivo: 'claude', prefixo: [] },
  grok: { arquivo: 'grok', prefixo: [] },
}
const pasta = { nome: 'app', caminho: 'C:\\codigo\\app' }

/** Responde cada CLI de agente na ordem dada. Git responde "não é repositório". */
function executorFalso(respostas: (Resultado | Promise<Resultado>)[]) {
  const chamadas: Comando[] = []
  const executar: Executor = async (comando, sinal) => {
    if (comando.arquivo === 'git') return { codigo: 128, saida: '', erro: 'not a git repository' }
    chamadas.push(comando)
    const resposta = respostas.shift() ?? { codigo: 0, saida: '', erro: '' }
    return Promise.race([resposta, new Promise<Resultado>((resolve) => sinal.addEventListener('abort', () => resolve({ codigo: null, saida: '', erro: 'cancelada' })))])
  }
  return { chamadas, executar }
}

const ok = (saida: string): Resultado => ({ codigo: 0, saida, erro: '' })

async function ate(condicao: () => boolean) {
  const limite = Date.now() + 2000
  while (!condicao()) {
    if (Date.now() > limite) throw new Error('timeout')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

function aceitarUma(board: PlannerBoard, texto: string) {
  board.definirManifesto({ pastas: [pasta], skills: ['react-patterns'] })
  const { demanda } = board.ouvir(texto)
  board.aceitar(demanda.id)
  return board.snapshot().etapas.at(-1)!
}

test('o aceite acorda quem faz e depois o auditor de outro provedor', async () => {
  const board = new PlannerBoard()
  const falso = executorFalso([ok('Mudei Botao.tsx e rodei o teste.'), ok('Conferi o diff.\nVEREDITO: APROVADO')])
  const despachante = new Despachante(board, () => {}, { executar: falso.executar, bins, tmp: 'T' })
  const etapa = aceitarUma(board, 'Implementar o filtro da lista no app. Pronto quando o teste passar.')
  despachante.sincronizar()
  await ate(() => board.etapa(etapa.id)!.estado === 'aprovada')

  const [faz, audita] = falso.chamadas
  assert.deepEqual(faz.args.slice(0, 6), ['codex.js', 'exec', '-m', 'gpt-6-astra', '-c', 'model_reasoning_effort="medium"'])
  assert.ok(faz.args.includes('workspace-write'))
  assert.equal(faz.cwd, pasta.caminho)
  assert.match(faz.stdin!, /Implementar o filtro da lista/)
  assert.match(faz.stdin!, /Critério de pronto: o teste passar/)
  assert.equal(audita.arquivo, 'claude')
  const modelo = audita.args.indexOf('--model')
  assert.deepEqual(audita.args.slice(modelo, modelo + 6), ['--model', 'claude-sonnet-5-5', '--effort', 'high', '--permission-mode', 'plan'])
  assert.match(audita.stdin!, /Mudei Botao.tsx/)
  assert.match(audita.stdin!, /não é um repositório git/)

  const final = board.etapa(etapa.id)!
  assert.equal(final.relato, 'Mudei Botao.tsx e rodei o teste.')
  assert.match(final.parecer!, /APROVADO/)
  assert.ok(final.terminadaEm)
  const tipos = board.snapshot().trilha.map((evento) => evento.tipo)
  for (const tipo of ['execucao', 'auditoria', 'veredito'] as const) assert.ok(tipos.includes(tipo), tipo)
})

test('sem veredito explícito a etapa sai reprovada', async () => {
  const board = new PlannerBoard()
  const falso = executorFalso([ok('feito'), ok('Parece bom.')])
  const despachante = new Despachante(board, () => {}, { executar: falso.executar, bins, tmp: 'T' })
  const etapa = aceitarUma(board, 'Implementar a busca no app')
  despachante.sincronizar()
  await ate(() => board.etapa(etapa.id)!.estado === 'reprovada')
  assert.ok(board.snapshot().trilha.some((evento) => /não deu veredito/.test(evento.texto)))
})

test('CLI que sai com erro marca falha e não chama o auditor', async () => {
  const board = new PlannerBoard()
  const falso = executorFalso([{ codigo: 1, saida: '', erro: 'model not found' }])
  const despachante = new Despachante(board, () => {}, { executar: falso.executar, bins, tmp: 'T' })
  const etapa = aceitarUma(board, 'Implementar a busca no app')
  despachante.sincronizar()
  await ate(() => board.etapa(etapa.id)!.estado === 'falhou')
  assert.equal(falso.chamadas.length, 1)
  assert.match(board.etapa(etapa.id)!.erro!, /model not found/)
})

test('cancelar derruba o processo e a etapa não volta a andar', async () => {
  const board = new PlannerBoard()
  const falso = executorFalso([new Promise<Resultado>(() => {})])
  const despachante = new Despachante(board, () => {}, { executar: falso.executar, bins, tmp: 'T' })
  const etapa = aceitarUma(board, 'Implementar a busca no app')
  despachante.sincronizar()
  await ate(() => board.etapa(etapa.id)!.estado === 'executando' && falso.chamadas.length === 1)
  board.cancelar(etapa.id)
  despachante.sincronizar()
  await ate(() => despachante.ocupadas === 0)
  assert.equal(board.etapa(etapa.id)!.estado, 'cancelada')
  assert.equal(falso.chamadas.length, 1)
  assert.throws(() => board.cancelar(etapa.id), /step-finished/)
})

test('duas etapas na mesma pasta andam uma de cada vez', async () => {
  const board = new PlannerBoard()
  let soltar!: (valor: Resultado) => void
  const falso = executorFalso([new Promise<Resultado>((resolve) => { soltar = resolve }), ok('VEREDITO: APROVADO'), ok('feito'), ok('VEREDITO: APROVADO')])
  const despachante = new Despachante(board, () => {}, { executar: falso.executar, bins, tmp: 'T' })
  const primeira = aceitarUma(board, 'Implementar a busca no app')
  const segunda = aceitarUma(board, 'Implementar o filtro no app')
  despachante.sincronizar()
  await ate(() => falso.chamadas.length === 1)
  assert.equal(board.etapa(segunda.id)!.estado, 'carimbada')
  soltar(ok('feito'))
  await ate(() => board.etapa(segunda.id)!.estado === 'aprovada')
  assert.equal(board.etapa(primeira.id)!.estado, 'aprovada')
})

test('revisar e planejar só leem, e o grok recebe o prompt por arquivo', () => {
  const grok = comandoAgente({ provedor: 'grok', modelo: 'grok-4.7', esforco: 'medium' }, 'leitura', 'C:\\app', 'oi "aspas"', bins, 'T', 'eta-1-faz')
  assert.deepEqual(grok.arquivos, [{ caminho: grok.args[grok.args.indexOf('--prompt-file') + 1], conteudo: 'oi "aspas"' }])
  assert.ok(!grok.args.includes('oi "aspas"'))
  assert.equal(grok.args[grok.args.indexOf('--permission-mode') + 1], 'plan')
  const codex = comandoAgente({ provedor: 'codex', modelo: 'gpt-6-luna', esforco: 'low' }, 'leitura', 'C:\\app', 'x', bins, 'T', 'eta-1-audita')
  assert.equal(codex.args[codex.args.indexOf('-s') + 1], 'read-only')
  assert.ok(codex.respostaEm)
})

test('o veredito vale pela última linha que o declara', () => {
  assert.equal(veredito('VEREDITO: REPROVADO - antes\n...\nVEREDITO: APROVADO'), 'aprovada')
  assert.equal(veredito('**VEREDITO: REPROVADO** - falta teste'), 'reprovada')
  assert.equal(veredito('aprovado, eu acho'), null)
})

test('pela rota do servidor o aceite já sai para o agente', async () => {
  const falso = executorFalso([ok('feito'), ok('VEREDITO: APROVADO')])
  const server = await createServer({ configFile: false, plugins: [authorizedWatcher({ agentes: { executar: falso.executar, bins, tmp: 'T' } })], server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' })
  try {
    await server.listen()
    const origin = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}`
    const mandar = async (corpo: unknown) => (await fetch(`${origin}/api/planner`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json() as Promise<any>
    await mandar({ action: 'manifesto', pastas: [pasta], skills: [] })
    const ouvido = await mandar({ action: 'ouvir', texto: 'Implementar a busca no app' })
    const aceito = await mandar({ action: 'aceitar', id: ouvido.planner.demandas[0].id })
    assert.equal(aceito.planner.despacho, true)
    await ate(() => falso.chamadas.length === 2)
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal((await mandar({ action: 'snapshot' })).planner.etapas[0].estado, 'aprovada')
  } finally {
    await server.close()
  }
})

test('a mesma pasta escrita de jeitos diferentes trava como uma só', async () => {
  const { chavePasta } = await import('../src/planner/despachante.ts')
  assert.equal(chavePasta('C:\\Codigo\\App\\'), chavePasta('c:/codigo/app'))
})
