/**
 * O que cada chamada de ferramenta está fazendo, numa linha: o rótulo, o alvo e o
 * tipo de trabalho. A cena usa o tipo para animar o especialista; o Painel usa o
 * alvo para mostrar o arquivo, a busca ou o comando.
 */
import path from 'node:path'
import type { Acao } from '../types/state'

/** O tipo de trabalho de cada ferramenta — é o que a cena anima. */
export const ACOES: Record<string, Acao> = {
  Read: 'busca', Grep: 'busca', Glob: 'busca', WebFetch: 'busca', WebSearch: 'busca',
  Edit: 'edicao', Write: 'edicao', MultiEdit: 'edicao', NotebookEdit: 'edicao',
  Bash: 'execucao', PowerShell: 'execucao',
  Agent: 'delegacao', Task: 'delegacao',
}

export interface UsoFerramenta {
  tool: string
  detail: string
  /** Caminho, padrão de busca ou comando — de onde sai o departamento. */
  alvo?: string
  acao: Acao
}

/** Resume o que a ferramenta está fazendo, em uma linha legível. */
export function describeTool(name: string, input: any): UsoFerramenta {
  const base = (p?: string) => (p ? path.basename(p) : '')
  const acao = ACOES[name] ?? 'outra'
  if (name === 'Read' || name === 'Edit' || name === 'Write' || name === 'MultiEdit') {
    return { tool: name, detail: base(input?.file_path), alvo: input?.file_path, acao }
  }
  if (name === 'NotebookEdit') {
    return { tool: name, detail: base(input?.notebook_path), alvo: input?.notebook_path, acao }
  }
  if (name === 'Bash' || name === 'PowerShell') {
    const comando = String(input?.command || '')
    return { tool: name, detail: input?.description || comando.slice(0, 32), alvo: comando, acao }
  }
  if (name === 'Grep' || name === 'Glob') {
    const alvo = [input?.path, input?.glob, input?.pattern].filter(Boolean).join(' ')
    return { tool: name, detail: String(input?.pattern || '').slice(0, 32), alvo, acao }
  }
  if (name === 'Agent' || name === 'Task') {
    return { tool: 'Delega', detail: String(input?.subagent_type || ''), acao }
  }
  if (name.startsWith('mcp__claude-in-chrome__')) {
    return { tool: 'Chrome', detail: name.replace('mcp__claude-in-chrome__', ''), acao }
  }
  return { tool: name, detail: '', acao }
}
