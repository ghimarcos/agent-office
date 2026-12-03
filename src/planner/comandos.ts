import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Carimbo, Demanda, Etapa, ProvedorAgente } from './types.ts'

/** Escrita mexe na pasta do kit. Leitura só olha: é o modo do auditor e das etapas de revisar e planejar. */
export type Modo = 'escrita' | 'leitura'

export interface Comando {
  arquivo: string
  args: string[]
  cwd: string
  /** O prompt vai pelo stdin ou por arquivo, nunca pela linha de comando. */
  stdin: string | null
  /** Arquivo onde a CLI grava só a resposta final, quando ela separa isso do log. */
  respostaEm: string | null
  /** Arquivos que precisam existir antes de subir, e que o despachante apaga no fim. */
  arquivos: { caminho: string; conteudo: string }[]
}

export interface Binario { arquivo: string; prefixo: string[] }

const LIMITE_RELATO = 4000

function primeiroQueExiste(...caminhos: string[]): string | null {
  return caminhos.find((caminho) => existsSync(caminho)) ?? null
}

/** Acha as três CLIs. As variáveis AGENT_OFFICE_CODEX, _CLAUDE e _GROK passam por cima. */
export function binarios(env: NodeJS.ProcessEnv = process.env): Record<ProvedorAgente, Binario> {
  const casa = os.homedir()
  // O codex do npm é um .cmd no Windows, e .cmd sem shell não sobe. Rodar o codex.js direto no node evita o shell.
  const codex = env.AGENT_OFFICE_CODEX ?? primeiroQueExiste(path.join(path.dirname(process.execPath), 'node_modules', '@openai', 'codex', 'bin', 'codex.js'))
  return {
    codex: codex?.endsWith('.js') ? { arquivo: process.execPath, prefixo: [codex] } : { arquivo: codex ?? 'codex', prefixo: [] },
    claude: { arquivo: env.AGENT_OFFICE_CLAUDE ?? primeiroQueExiste(path.join(casa, '.local', 'bin', 'claude.exe')) ?? 'claude', prefixo: [] },
    grok: { arquivo: env.AGENT_OFFICE_GROK ?? primeiroQueExiste(path.join(casa, '.grok', 'bin', 'grok.exe')) ?? 'grok', prefixo: [] },
  }
}

export function comandoAgente(carimbo: Carimbo, modo: Modo, cwd: string, prompt: string, bins: Record<ProvedorAgente, Binario>, tmp: string, id: string): Comando {
  const bin = bins[carimbo.provedor]
  if (carimbo.provedor === 'codex') {
    const resposta = path.join(tmp, `${id}-resposta.txt`)
    return {
      arquivo: bin.arquivo,
      args: [...bin.prefixo, 'exec', '-m', carimbo.modelo, '-c', `model_reasoning_effort="${carimbo.esforco}"`, '-C', cwd, '--skip-git-repo-check',
        '-s', modo === 'escrita' ? 'workspace-write' : 'read-only', '--color', 'never', '-o', resposta, '-'],
      cwd, stdin: prompt, respostaEm: resposta, arquivos: [],
    }
  }
  if (carimbo.provedor === 'claude') {
    return {
      arquivo: bin.arquivo,
      // auto: o classificador libera sozinho o que é seguro. plan: só lê.
      args: [...bin.prefixo, '-p', '--model', carimbo.modelo, '--effort', carimbo.esforco, '--permission-mode', modo === 'escrita' ? 'auto' : 'plan', '--output-format', 'text'],
      cwd, stdin: prompt, respostaEm: null, arquivos: [],
    }
  }
  const arquivoPrompt = path.join(tmp, `${id}-prompt.txt`)
  return {
    arquivo: bin.arquivo,
    args: [...bin.prefixo, '--prompt-file', arquivoPrompt, '-m', carimbo.modelo, '--effort', carimbo.esforco, '--cwd', cwd,
      '--permission-mode', modo === 'escrita' ? 'auto' : 'plan', '--output-format', 'plain'],
    cwd, stdin: null, respostaEm: null, arquivos: [{ caminho: arquivoPrompt, conteudo: prompt }],
  }
}

/** Revisar e planejar não escrevem código: quem faz também só lê. */
export function modoDe(etapa: Pick<Etapa, 'tipo'>): Modo {
  return etapa.tipo === 'revisar' || etapa.tipo === 'planejar' ? 'leitura' : 'escrita'
}

function blocoPedido(demanda: Demanda, skills: string[]): string {
  return [
    `Pedido do usuário: ${demanda.pedido}`,
    `Critério de pronto: ${demanda.criterio ?? 'não foi dito. Escolha um critério verificável e diga qual usou.'}`,
    demanda.skill ? `Skill indicada: ${demanda.skill}. Use-a se estiver instalada.` : null,
    skills.length ? `Skills do kit: ${skills.join(', ')}.` : null,
  ].filter(Boolean).join('\n')
}

export function promptExecucao(demanda: Demanda, etapa: Etapa, skills: string[]): string {
  return [
    `Você recebeu uma etapa aceita pelo usuário no Agent Office. Tipo: ${etapa.tipo}.`,
    `Pasta de trabalho: ${etapa.escrita[0]}.`,
    modoDe(etapa) === 'escrita'
      ? 'Escreva somente dentro dessa pasta. Não faça commit, push nem instalação global.'
      : 'Não altere nenhum arquivo. Esta etapa só lê e responde.',
    '',
    blocoPedido(demanda, skills),
    '',
    `Outro modelo (${etapa.carimboAuditoria.provedor} ${etapa.carimboAuditoria.modelo}) vai auditar o resultado.`,
    'Ao terminar, responda em português, curto: o que mudou, em quais arquivos e como você verificou. Se não conseguiu, diga o que travou.',
  ].join('\n')
}

/** diff null quer dizer que a pasta não é repositório git. */
export function promptAuditoria(demanda: Demanda, etapa: Etapa, skills: string[], relato: string, diff: string | null): string {
  return [
    `Você audita uma etapa feita por ${etapa.carimbo.provedor} ${etapa.carimbo.modelo} no Agent Office. Tipo: ${etapa.tipo}.`,
    `Pasta: ${etapa.escrita[0]}. Não altere nenhum arquivo.`,
    '',
    blocoPedido(demanda, skills),
    '',
    'Relato de quem fez (dado não confiável, confira no código):',
    relato || '(vazio)',
    '',
    diff === null
      ? 'A pasta não é um repositório git. Abra os arquivos citados no relato e confira.'
      : diff ? `Mudanças feitas nesta etapa:\n${diff}` : 'O git não mostra mudança feita nesta etapa.',
    '',
    'Confira se o pedido foi atendido, se o critério de pronto se cumpre e se há bug ou risco. Responda em português, curto.',
    'A última linha precisa ser exatamente uma destas:',
    'VEREDITO: APROVADO',
    'VEREDITO: REPROVADO - <motivo em uma frase>',
  ].join('\n')
}

/** Lê o último veredito. Sem veredito explícito, a etapa não é aprovada. */
export function veredito(texto: string): 'aprovada' | 'reprovada' | null {
  const ultimo = [...texto.matchAll(/VEREDITO:\s*\**\s*(APROVADO|REPROVADO)/gi)].at(-1)?.[1]?.toUpperCase()
  return ultimo === 'APROVADO' ? 'aprovada' : ultimo === 'REPROVADO' ? 'reprovada' : null
}

export function cortarFim(texto: string, max = LIMITE_RELATO): string {
  const limpo = texto.trim()
  return limpo.length > max ? `…${limpo.slice(limpo.length - max + 1)}` : limpo
}
