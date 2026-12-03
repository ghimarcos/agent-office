/**
 * Contas do índice de consumo, sem disco nem estado: somas de tokens, a janela de
 * 5 h, o ranking de modelos e a série por minuto. O `uso.ts` guarda os agregados
 * e chama estas funções para montar o que vai para a tela.
 */
import type { BlocoUso, ModeloUso, SerieUso, TokensUso } from '../types/state'

export const MINUTO_MS = 60_000
export const HORA_MS = 60 * MINUTO_MS
export const DIA_MS = 24 * HORA_MS
/** Duração de um bloco de uso, no estilo do ccusage. */
export const BLOCO_MS = 5 * HORA_MS
/** Janela do ranking de modelos, em dias. */
export const JANELA_MODELOS_DIAS = 30
export const SERIE_MINUTOS = 60

export interface Contagem { tokens: number; mensagens: number }

export const iso = (ms: number) => new Date(ms).toISOString()
/** Início do dia em UTC. */
export const diaDe = (ms: number) => Math.floor(ms / DIA_MS) * DIA_MS

export function numero(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

export function totalDe(t: TokensUso): number {
  return t.entrada + t.saida + t.cacheEscrito + t.cacheLido
}

/** Basename do cwd — vale para caminho do Windows e do POSIX. */
export function nomeProjeto(cwd: unknown): string {
  return typeof cwd === 'string' ? (cwd.split(/[\\/]/).filter(Boolean).pop() ?? '') : ''
}

export function somarEm<K>(mapa: Map<K, Contagem>, chave: K, tokens: number, mensagens: number): void {
  const c = mapa.get(chave)
  if (c) { c.tokens += tokens; c.mensagens += mensagens } else mapa.set(chave, { tokens, mensagens })
}

function combinar(a: TokensUso, b: TokensUso, f: (x: number, y: number) => number): TokensUso {
  return {
    entrada: f(a.entrada, b.entrada),
    saida: f(a.saida, b.saida),
    cacheEscrito: f(a.cacheEscrito, b.cacheEscrito),
    cacheLido: f(a.cacheLido, b.cacheLido),
  }
}

/** A parte de `lido` que passa do maior valor já visto. */
export const excedente = (lido: TokensUso, antes: TokensUso) => combinar(lido, antes, (x, y) => Math.max(0, x - y))
export const maior = (a: TokensUso, b: TokensUso) => combinar(a, b, Math.max)

/**
 * Blocos de 5 h como o ccusage: começam na hora cheia da primeira mensagem e uma
 * mensagem depois do fim abre outro. O fim do bloco cai sempre em hora cheia, então
 * agrupar por minuto não muda o resultado. Devolve o bloco que termina depois de agora.
 */
export function blocoAtual(porMinuto: Map<number, Contagem>, agora: number): BlocoUso | null {
  const minutos = [...porMinuto.keys()].sort((a, b) => a - b)
  let inicio = 0
  let fim = -Infinity
  let tokens = 0
  let mensagens = 0
  for (const m of minutos) {
    if (m >= fim) {
      inicio = Math.floor(m / HORA_MS) * HORA_MS
      fim = inicio + BLOCO_MS
      tokens = 0
      mensagens = 0
    }
    const c = porMinuto.get(m)!
    tokens += c.tokens
    mensagens += c.mensagens
  }
  return fim > agora ? { inicio: iso(inicio), fim: iso(fim), tokens, mensagens } : null
}

/** Modelos dos últimos 30 dias, do que mais gastou tokens para o que menos gastou. */
export function rankingModelos(porModeloDia: Map<string, Map<number, Contagem>>, agora: number): ModeloUso[] {
  const desde = diaDe(agora) - (JANELA_MODELOS_DIAS - 1) * DIA_MS
  const lista: ModeloUso[] = []
  for (const [modelo, dias] of porModeloDia) {
    let tokens = 0
    let mensagens = 0
    for (const [d, c] of dias) if (d >= desde) { tokens += c.tokens; mensagens += c.mensagens }
    if (mensagens) lista.push({ modelo, tokens, mensagens })
  }
  return lista.sort((a, b) => b.tokens - a.tokens)
}

/** Tokens por minuto da última hora, terminando no minuto de `ate`. */
export function serieMinutos(porMinuto: Map<number, Contagem>, ate: number): SerieUso {
  const fim = Math.floor(ate / MINUTO_MS) * MINUTO_MS
  const inicio = fim - (SERIE_MINUTOS - 1) * MINUTO_MS
  const tokens = Array.from({ length: SERIE_MINUTOS }, (_, i) => porMinuto.get(inicio + i * MINUTO_MS)?.tokens ?? 0)
  return { inicio: iso(inicio), passoMs: MINUTO_MS, tokens }
}
