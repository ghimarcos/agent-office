/**
 * As chamadas de ferramenta de cada transcrição, para o Painel: o que cada agente
 * leu, editou, buscou e rodou, e o mapa dos arquivos tocados na sessão.
 *
 * O snapshot só lê os últimos 64 KB de cada transcrição, e um único resultado de
 * Read grande ocupa essa janela sozinho. Por isso cada chamada vista fica guardada
 * aqui, pela id do tool_use: enquanto o watcher roda, a lista cresce com o que entra
 * no fim do arquivo, e o que sai da janela não se perde. O que aconteceu antes do
 * watcher subir só aparece se ainda estiver nesses 64 KB.
 */
import os from 'node:os'
import type { AcaoAgente, ArquivoAtivo, ArquivoTocado, OfficeAgent, ToquesArquivo } from '../types/state'
import { describeTool } from './ferramentas'

/** Ferramentas cujo alvo é um arquivo de verdade. */
const DE_ARQUIVO = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
/** Teto guardado por transcrição — um dia inteiro de trabalho cabe com folga. */
const MAX_GUARDADAS = 400
/** Quantas vão por agente no snapshot: cobre a última hora de trabalho intenso. */
export const MAX_POR_AGENTE = 120
/** Quantos arquivos vão no snapshot, do toque mais recente para o mais antigo. */
const MAX_ARQUIVOS = 200
const ESTADOS_ATIVOS = new Set(['working', 'delivering'])

/** arquivo de transcrição → id do tool_use → ação, na ordem em que foram vistas. */
const guardadas = new Map<string, Map<string, AcaoAgente>>()
/** Transcrições lidas na volta atual; as outras saem da memória no fim dela. */
const vistasNaVolta = new Set<string>()

/** As ações de um agente, e de quem são — a origem do mapa de arquivos. */
export interface FonteAcoes {
  agente: string
  acoes: AcaoAgente[]
}

/** Caminho relativo ao cwd, com '/'. Fora do projeto, a pasta pessoal vira '~'. */
function relativo(caminho: string, cwd: string): string {
  const p = caminho.replace(/\\/g, '/')
  const raiz = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  if (raiz && p.toLowerCase().startsWith(raiz.toLowerCase() + '/')) return p.slice(raiz.length + 1)
  const casa = os.homedir().replace(/\\/g, '/')
  return p.toLowerCase().startsWith(casa.toLowerCase() + '/') ? '~' + p.slice(casa.length) : p
}

function montar(
  id: string, nome: string, input: unknown, at: string, cwd: string, departamentoDe: (alvo?: string) => string | null,
): AcaoAgente {
  const uso = describeTool(nome, input)
  const arquivo = DE_ARQUIVO.has(nome) && typeof uso.alvo === 'string' && uso.alvo !== ''
  return {
    id,
    at,
    tool: uso.tool,
    // Sem detalhe (TodoWrite, Skill…) fica vazio: repetir o nome da ferramenta não diz nada.
    alvo: arquivo ? relativo(uso.alvo!, cwd) : uso.detail,
    arquivo,
    acao: uso.acao,
    departamento: departamentoDe(uso.alvo),
  }
}

/** As chamadas do trecho lido, somadas às já guardadas desta transcrição, da mais antiga à mais nova. */
export function acoesDoTranscript(
  arquivo: string, linhas: any[], cwd: string, departamentoDe: (alvo?: string) => string | null,
): AcaoAgente[] {
  vistasNaVolta.add(arquivo)
  let mapa = guardadas.get(arquivo)
  if (!mapa) { mapa = new Map(); guardadas.set(arquivo, mapa) }
  for (const j of linhas) {
    if (j?.type !== 'assistant' || !Array.isArray(j.message?.content)) continue
    // Data inválida não entra: viraria NaN no eixo e derrubaria a formatação da hora.
    if (typeof j.timestamp !== 'string' || !Number.isFinite(Date.parse(j.timestamp))) continue
    j.message.content.forEach((c: any, i: number) => {
      if (c?.type !== 'tool_use' || typeof c.name !== 'string') return
      const chave = typeof c.id === 'string' ? c.id : `${j.timestamp}|${i}`
      if (!mapa.has(chave)) mapa.set(chave, montar(chave, c.name, c.input, j.timestamp, cwd, departamentoDe))
    })
  }
  // O Map guarda a ordem de chegada; o excesso sai pelo começo, que é o mais antigo.
  for (const chave of mapa.keys()) {
    if (mapa.size <= MAX_GUARDADAS) break
    mapa.delete(chave)
  }
  return [...mapa.values()]
}

/** Começo de uma volta: a anterior pode ter caído no meio e deixado vistas para trás. */
export function iniciarVolta(): void {
  vistasNaVolta.clear()
}

/** Fim de uma volta do snapshot: transcrição de sessão que acabou sai da memória. */
export function encerrarVolta(): void {
  for (const arquivo of guardadas.keys()) if (!vistasNaVolta.has(arquivo)) guardadas.delete(arquivo)
  vistasNaVolta.clear()
}

/** Várias listas do mesmo papel (o especialista chamado mais de uma vez) viram uma, em ordem de tempo. */
export function juntarAcoes(listas: AcaoAgente[][]): AcaoAgente[] {
  return listas.flat().sort((a, b) => a.at.localeCompare(b.at)).slice(-MAX_POR_AGENTE)
}

function somarToque(t: ToquesArquivo | undefined, a: AcaoAgente): ToquesArquivo {
  const edicao = a.acao === 'edicao'
  const base = t ?? { leituras: 0, edicoes: 0, ultimoToque: a.at }
  return {
    leituras: base.leituras + (edicao ? 0 : 1),
    edicoes: base.edicoes + (edicao ? 1 : 0),
    ultimoToque: a.at > base.ultimoToque ? a.at : base.ultimoToque,
  }
}

/** Os arquivos tocados por todos os agentes da sessão, com leituras e edições de cada um. */
export function agregarArquivos(fontes: FonteAcoes[]): ArquivoTocado[] {
  const porCaminho = new Map<string, { departamento: string | null; porAgente: Record<string, ToquesArquivo> }>()
  for (const { agente, acoes } of fontes) {
    for (const a of acoes) {
      if (!a.arquivo) continue
      const atual = porCaminho.get(a.alvo) ?? { departamento: a.departamento, porAgente: {} }
      porCaminho.set(a.alvo, { ...atual, porAgente: { ...atual.porAgente, [agente]: somarToque(atual.porAgente[agente], a) } })
    }
  }
  const arquivos = [...porCaminho].map(([caminho, { departamento, porAgente }]): ArquivoTocado => {
    const toques = Object.entries(porAgente).sort((a, b) => b[1].ultimoToque.localeCompare(a[1].ultimoToque))
    return {
      caminho,
      departamento,
      leituras: toques.reduce((s, [, t]) => s + t.leituras, 0),
      edicoes: toques.reduce((s, [, t]) => s + t.edicoes, 0),
      agentes: toques.map(([id]) => id),
      ultimoToque: toques[0][1].ultimoToque,
      porAgente,
    }
  })
  return arquivos.sort((a, b) => b.ultimoToque.localeCompare(a.ultimoToque)).slice(0, MAX_ARQUIVOS)
}

/** Quem está trabalhando e tem um arquivo como última ação: é nele que está mexendo agora. */
export function arquivosAtivos(agentes: OfficeAgent[]): ArquivoAtivo[] {
  return agentes.flatMap((a) => {
    const ultima = a.acoes?.[a.acoes.length - 1]
    if (!ESTADOS_ATIVOS.has(a.status) || !ultima?.arquivo) return []
    return [{ agente: a.id, caminho: ultima.alvo, tool: ultima.tool, desde: ultima.at }]
  })
}
