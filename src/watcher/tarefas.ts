/**
 * Tarefas da demanda de uma sessão, e desde quando a lista existe.
 *
 * A fonte principal é ~/.claude/tasks/<sessionId>/*.json (as ferramentas Task*).
 * Sem essa pasta, vale a última chamada de TodoWrite da transcrição principal,
 * procurada no fim do arquivo que o snapshot já leu.
 */
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import type { OfficeTask } from '../types/state'

const PASTA_TAREFAS = path.join(os.homedir(), '.claude', 'tasks')

export interface TarefasDaSessao {
  tarefas: OfficeTask[]
  /** ISO de quando a lista nasceu, se der para saber. */
  desde: string | null
}

const VAZIO: TarefasDaSessao = { tarefas: [], desde: null }

/**
 * Último TodoWrite visto de cada sessão. O fim do transcript anda, e a chamada sai
 * da janela lida — sem a memória, as tarefas sumiriam da tela.
 */
const ultimoTodo = new Map<string, TarefasDaSessao>()

async function lerPasta(sessionId: string): Promise<TarefasDaSessao> {
  const dir = path.join(PASTA_TAREFAS, sessionId)
  let files: string[]
  try { files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')) } catch { return VAZIO }
  const tarefas: OfficeTask[] = []
  let nasceu = Infinity
  for (const f of files.sort((a, b) => parseInt(a) - parseInt(b))) {
    try {
      const arquivo = path.join(dir, f)
      const j = JSON.parse(await fsp.readFile(arquivo, 'utf8'))
      tarefas.push({ id: j.id, subject: j.subject, status: j.status })
      const st = await fsp.stat(arquivo)
      nasceu = Math.min(nasceu, st.birthtimeMs || st.mtimeMs)
    } catch { /* arquivo em escrita — ignora nesta volta */ }
  }
  return { tarefas, desde: Number.isFinite(nasceu) ? new Date(nasceu).toISOString() : null }
}

interface ChamadaTodo { at: string; tarefas: OfficeTask[] }

/** As chamadas de TodoWrite do trecho lido, em ordem. */
function chamadasTodo(linhas: any[]): ChamadaTodo[] {
  const chamadas: ChamadaTodo[] = []
  for (const j of linhas) {
    if (j?.type !== 'assistant' || !Array.isArray(j.message?.content)) continue
    for (const c of j.message.content) {
      if (c?.type !== 'tool_use' || c.name !== 'TodoWrite' || !Array.isArray(c.input?.todos)) continue
      const tarefas = c.input.todos
        .filter((t: any) => typeof t?.content === 'string')
        .map((t: any, i: number) => ({ id: String(t.id ?? i + 1), subject: t.content, status: String(t.status ?? 'pending') }))
      chamadas.push({ at: j.timestamp, tarefas })
    }
  }
  return chamadas
}

/** Duas listas são da mesma demanda se dividem alguma tarefa. */
function mesmaDemanda(a: OfficeTask[], b: OfficeTask[]): boolean {
  const assuntos = new Set(a.map((t) => t.subject))
  return b.some((t) => assuntos.has(t.subject))
}

function doTodoWrite(sessionId: string, linhas: any[]): TarefasDaSessao {
  const chamadas = chamadasTodo(linhas)
  const anterior = ultimoTodo.get(sessionId)
  if (!chamadas.length) return anterior ?? VAZIO

  const ultima = chamadas[chamadas.length - 1]
  // A lista nasce na primeira chamada da sequência que ainda divide tarefas com a seguinte.
  let i = chamadas.length - 1
  while (i > 0 && mesmaDemanda(chamadas[i - 1].tarefas, chamadas[i].tarefas)) i--
  let desde: string | null = chamadas[i].at ?? null
  // Mesma demanda de antes: o começo dela pode já ter saído da janela lida.
  if (anterior?.desde && mesmaDemanda(anterior.tarefas, ultima.tarefas) && (!desde || anterior.desde < desde)) {
    desde = anterior.desde
  }
  const atual = { tarefas: ultima.tarefas, desde }
  ultimoTodo.set(sessionId, atual)
  return atual
}

/** Tarefas da pasta da sessão; sem pasta, as do último TodoWrite do transcript. */
export async function lerTarefas(sessionId: string, linhasPrincipais: any[]): Promise<TarefasDaSessao> {
  const pasta = await lerPasta(sessionId)
  return pasta.tarefas.length ? pasta : doTodoWrite(sessionId, linhasPrincipais)
}
