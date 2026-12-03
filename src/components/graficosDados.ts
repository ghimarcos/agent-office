// Contas dos gráficos do Painel, sem React: ações por agente no tempo, esforço por
// departamento, tokens por agente e o ritmo de um agente — cada um com a frase que o
// resume. Os componentes só desenham o que sai daqui.
import type { AcaoAgente, OfficeAgent, OfficeDepartamento, ResumoSessaoUso } from '@/types/state'
import { COR_SEM_DEPTO, marcaDa, tokensDoAgente } from './painelDados'
import { compacto, hora, inteiro, porcento, quantas } from './formato'

const MINUTO_MS = 60_000
const HORA_MS = 60 * MINUTO_MS
/** Janela mínima: abaixo disso uma coluna por minuto fica vazia demais. */
const JANELA_MIN_MS = 10 * MINUTO_MS
/** Tamanhos possíveis de uma coluna, em minutos; leva o menor que cabe em MAX_COLUNAS. */
const PASSOS_MIN = [1, 2, 5, 10]
const MAX_COLUNAS = 15
/** Departamentos além disso somam em "Outros". */
const MAX_DEPTOS = 7

// ------------------------------------------------------- ações por agente no tempo

export interface ColunaTempo {
  /** Início da fatia, em ms. */
  t: number
  /** OfficeAgent.id → ações na fatia. */
  porAgente: Record<string, number>
  total: number
}

export interface AcoesNoTempo {
  inicio: number
  passoMs: number
  colunas: ColunaTempo[]
}

/** A última hora, ou desde a primeira ação vista se ela for mais nova; nunca menos que a janela mínima. */
function janela(agentes: OfficeAgent[], agora: number): number {
  const primeira = Math.min(...agentes.flatMap((a) => (a.acoes ?? []).map((x) => Date.parse(x.at))))
  const desde = Number.isFinite(primeira) ? primeira : agora - HORA_MS
  return Math.min(agora - JANELA_MIN_MS, Math.max(agora - HORA_MS, desde))
}

/** As ações de todos os agentes somadas por fatia de tempo, alinhadas ao relógio. */
export function acoesNoTempo(agentes: OfficeAgent[], agora: number): AcoesNoTempo {
  const inicioBruto = janela(agentes, agora)
  const minutos = (agora - inicioBruto) / MINUTO_MS
  const passoMs = (PASSOS_MIN.find((p) => minutos / p <= MAX_COLUNAS) ?? PASSOS_MIN[PASSOS_MIN.length - 1]) * MINUTO_MS
  const inicio = Math.floor(inicioBruto / passoMs) * passoMs
  const n = Math.ceil((agora - inicio) / passoMs)
  const colunas: ColunaTempo[] = Array.from({ length: n }, (_, i) => ({ t: inicio + i * passoMs, porAgente: {}, total: 0 }))
  for (const a of agentes) {
    for (const acao of a.acoes ?? []) {
      const i = Math.floor((Date.parse(acao.at) - inicio) / passoMs)
      if (i < 0 || i >= n) continue
      const c = colunas[i]
      colunas[i] = { ...c, porAgente: { ...c.porAgente, [a.id]: (c.porAgente[a.id] ?? 0) + 1 }, total: c.total + 1 }
    }
  }
  return { inicio, passoMs, colunas }
}

/** "Dev fez 61% das ações desde 14:50 (29 de 48) · pico de 14 ações às 15:40". */
export function resumoAcoesNoTempo(serie: AcoesNoTempo, agentes: OfficeAgent[]): string {
  const total = serie.colunas.reduce((s, c) => s + c.total, 0)
  if (!total) return `Nenhuma ação vista desde ${hora(serie.inicio)}.`
  const porAgente = agentes
    .map((a) => ({ a, n: serie.colunas.reduce((s, c) => s + (c.porAgente[a.id] ?? 0), 0) }))
    .sort((x, y) => y.n - x.n)
  const lider = porAgente[0]
  const pico = serie.colunas.reduce((m, c) => (c.total > m.total ? c : m), serie.colunas[0])
  return `${lider.a.name} fez ${porcento(lider.n / total)} das ações desde ${hora(serie.inicio)} ` +
    `(${inteiro(lider.n)} de ${inteiro(total)}) · pico de ${quantas(pico.total, 'ação', 'ações')} às ${hora(pico.t)}`
}

// ------------------------------------------------------- esforço por departamento

export interface EsforcoDepto {
  chave: string
  nome: string
  cor: string
  leituras: number
  edicoes: number
}

/** Leituras e edições de todos os agentes por departamento, do mais tocado ao menos; o excesso vira "Outros". */
export function esforcoPorDepartamento(agentes: OfficeAgent[], deptos: Map<string, OfficeDepartamento>): EsforcoDepto[] {
  const somas = new Map<string, EsforcoDepto>()
  for (const a of agentes) {
    for (const acao of a.acoes ?? []) {
      const marca = marcaDa(acao)
      if (marca !== 'leitura' && marca !== 'edicao') continue
      const chave = acao.departamento ?? ''
      const d = deptos.get(chave)
      const atual = somas.get(chave) ?? { chave, nome: d?.nome ?? 'Sem departamento', cor: d?.cor ?? COR_SEM_DEPTO, leituras: 0, edicoes: 0 }
      somas.set(chave, {
        ...atual,
        leituras: atual.leituras + (marca === 'leitura' ? 1 : 0),
        edicoes: atual.edicoes + (marca === 'edicao' ? 1 : 0),
      })
    }
  }
  const ordem = [...somas.values()].sort((x, y) => (y.leituras + y.edicoes) - (x.leituras + x.edicoes))
  const principais = ordem.slice(0, MAX_DEPTOS)
  const resto = ordem.slice(MAX_DEPTOS)
  if (!resto.length) return principais
  return [...principais, {
    chave: '+outros',
    nome: `Outros (${resto.length})`,
    cor: COR_SEM_DEPTO,
    leituras: resto.reduce((s, d) => s + d.leituras, 0),
    edicoes: resto.reduce((s, d) => s + d.edicoes, 0),
  }]
}

/** "Front-end concentrou 61% das edições (14 de 23) · 87 leituras no total". */
export function resumoEsforco(linhas: EsforcoDepto[]): string {
  const edicoes = linhas.reduce((s, d) => s + d.edicoes, 0)
  const leituras = linhas.reduce((s, d) => s + d.leituras, 0)
  if (!edicoes && !leituras) return 'Nenhuma leitura ou edição vista ainda.'
  if (!edicoes) return `${quantas(leituras, 'leitura', 'leituras')} e nenhuma edição até agora.`
  const lider = [...linhas].sort((x, y) => y.edicoes - x.edicoes)[0]
  return `${lider.nome} concentrou ${porcento(lider.edicoes / edicoes)} das edições ` +
    `(${inteiro(lider.edicoes)} de ${inteiro(edicoes)}) · ${quantas(leituras, 'leitura', 'leituras')} no total`
}

// -------------------------------------------------------------- tokens por agente

export interface TokensAgente {
  id: string
  nome: string
  cor: string
  tokens: number
}

/** Só os agentes com consumo conhecido, do maior para o menor. */
export function tokensPorAgente(agentes: OfficeAgent[], cores: Map<string, string>, resumo: ResumoSessaoUso | undefined): TokensAgente[] {
  return agentes
    .map((a) => ({ id: a.id, nome: a.name, cor: cores.get(a.id) ?? COR_SEM_DEPTO, tokens: tokensDoAgente(a, resumo) }))
    .filter((l): l is TokensAgente => l.tokens !== null)
    .sort((x, y) => y.tokens - x.tokens)
}

/** "Dev gastou 48% dos tokens da conversa (1,1 mi de 2,3 mi)". */
export function resumoTokens(linhas: TokensAgente[]): string {
  const total = linhas.reduce((s, l) => s + l.tokens, 0)
  if (!linhas.length || !total) return 'Nenhum consumo indexado para os agentes desta conversa.'
  const lider = linhas[0]
  return `${lider.nome} gastou ${porcento(lider.tokens / total)} dos tokens da conversa (${compacto(lider.tokens)} de ${compacto(total)})`
}

// ------------------------------------------------------------- ritmo de um agente

/** Ações de um agente por minuto nos últimos `minutos` minutos; o último índice é o minuto atual. */
export function acoesPorMinuto(acoes: AcaoAgente[], agora: number, minutos: number): number[] {
  const fim = Math.floor(agora / MINUTO_MS) * MINUTO_MS
  const inicio = fim - (minutos - 1) * MINUTO_MS
  const serie = new Array<number>(minutos).fill(0)
  for (const a of acoes) {
    const i = Math.floor((Date.parse(a.at) - inicio) / MINUTO_MS)
    if (i >= 0 && i < minutos) serie[i]++
  }
  return serie
}
