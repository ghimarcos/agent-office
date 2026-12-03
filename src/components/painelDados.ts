// Contas do Painel, sem React: a cor de cada agente, o tipo de cada marca, a trilha
// do caminho e os números por agente. Os componentes só desenham o que sai daqui.
import type { AcaoAgente, ArquivoTocado, OfficeAgent, OfficeDepartamento, OfficeState, ResumoSessaoUso } from '@/types/state'

/**
 * Uma cor por agente, na ordem fixa em que o time aparece (Orquestrador, Arquiteto,
 * Dev, QA e os extras). São os passos escuros da paleta categórica de referência,
 * validados contra o --panel: CVD ΔE ≥ 8,4, visão normal ≥ 19,3, contraste ≥ 3:1.
 * Do nono agente em diante, cinza: uma cor gerada se confundiria com as outras.
 */
const CORES_AGENTE = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767']
const COR_AGENTE_EXTRA = '#6b5f80'
export const COR_SEM_DEPTO = '#6b5f80'
const MAX_PASTAS_TRILHA = 3
const MINUTO_MS = 60_000

/** A cor segue o agente, nunca a posição num filtro: sai da ordem do time inteiro. */
export function coresDosAgentes(agentes: OfficeAgent[]): Map<string, string> {
  return new Map(agentes.map((a, i) => [a.id, CORES_AGENTE[i] ?? COR_AGENTE_EXTRA]))
}

export const inicial = (nome: string) => (nome.trim()[0] ?? '?').toUpperCase()

/** O papel como se lê: o Orquestrador é a conversa principal. */
export const rotuloPapel = (a: OfficeAgent) => (a.role === 'orquestrador' ? 'conversa principal' : a.role)

export type Marca = 'leitura' | 'edicao' | 'busca' | 'comando' | 'outra'

export const ROTULO_MARCA: Record<Marca, string> = {
  leitura: 'leitura',
  edicao: 'edição',
  busca: 'busca',
  comando: 'comando',
  outra: 'delegação e outras',
}
export const ORDEM_MARCAS: Marca[] = ['leitura', 'edicao', 'busca', 'comando', 'outra']

/** Leitura é o Read de um arquivo; busca é Grep, Glob e web. */
export function marcaDa(a: AcaoAgente): Marca {
  if (a.acao === 'edicao') return 'edicao'
  if (a.acao === 'execucao') return 'comando'
  if (a.acao === 'busca') return a.arquivo ? 'leitura' : 'busca'
  return 'outra'
}

export const nomeDe = (caminho: string) => caminho.slice(caminho.lastIndexOf('/') + 1)
export const pastaDe = (caminho: string) => {
  const i = caminho.lastIndexOf('/')
  return i < 0 ? '' : caminho.slice(0, i)
}

/** templates/cadastros/index.html → pastas [templates, cadastros] + nome; caminho fundo encurta no meio. */
export function trilha(caminho: string): { pastas: string[]; nome: string } {
  const partes = caminho.split('/').filter(Boolean)
  const nome = partes.pop() ?? caminho
  const pastas = partes.length > MAX_PASTAS_TRILHA
    ? [partes[0], '…', ...partes.slice(-(MAX_PASTAS_TRILHA - 1))]
    : partes
  return { pastas, nome }
}

export interface Contagem {
  leituras: number
  edicoes: number
  buscas: number
  comandos: number
  outras: number
  total: number
}

export function contar(acoes: AcaoAgente[]): Contagem {
  const c = { leituras: 0, edicoes: 0, buscas: 0, comandos: 0, outras: 0, total: acoes.length }
  const campo: Record<Marca, keyof Omit<Contagem, 'total'>> = {
    leitura: 'leituras', edicao: 'edicoes', busca: 'buscas', comando: 'comandos', outra: 'outras',
  }
  for (const a of acoes) c[campo[marcaDa(a)]]++
  return c
}

export const arquivosDistintos = (acoes: AcaoAgente[]) => new Set(acoes.filter((a) => a.arquivo).map((a) => a.alvo)).size

export interface FatiaDepto {
  chave: string
  nome: string
  cor: string
  n: number
}

/** Ações por departamento, da mais tocada para a menos; o que não casou com nenhum vai no fim. */
export function porDepartamento(acoes: AcaoAgente[], deptos: Map<string, OfficeDepartamento>): FatiaDepto[] {
  const n = new Map<string, number>()
  for (const a of acoes) n.set(a.departamento ?? '', (n.get(a.departamento ?? '') ?? 0) + 1)
  const fatias = [...n].map(([chave, qtd]): FatiaDepto => {
    const d = deptos.get(chave)
    return { chave, nome: d?.nome ?? 'Sem departamento', cor: d?.cor ?? COR_SEM_DEPTO, n: qtd }
  })
  return fatias.sort((a, b) => (a.chave === '' ? 1 : b.chave === '' ? -1 : b.n - a.n))
}

/** Tokens de todas as vezes que o papel foi chamado nesta conversa; null enquanto o índice não souber. */
export function tokensDoAgente(a: OfficeAgent, resumo: ResumoSessaoUso | undefined): number | null {
  const p = resumo?.porAgente
  if (!p) return null
  if (a.role === 'orquestrador') return p.principal
  const ids = a.agentIds?.length ? a.agentIds : a.agentId ? [a.agentId] : []
  const conhecidos = ids.filter((id) => id in p.subagents)
  return conhecidos.length ? conhecidos.reduce((s, id) => s + p.subagents[id], 0) : null
}

/** Uma linha do mapa: o arquivo inteiro, ou só o que um agente fez nele. */
export interface LinhaArquivo {
  caminho: string
  departamento: string | null
  leituras: number
  edicoes: number
  agentes: string[]
  ultimoToque: string
}

export function arquivosDaVisao(arquivos: ArquivoTocado[], filtro: string | null): LinhaArquivo[] {
  if (!filtro) return arquivos
  return arquivos
    .flatMap((f) => {
      const t = f.porAgente[filtro]
      return t ? [{ caminho: f.caminho, departamento: f.departamento, ...t, agentes: [filtro] }] : []
    })
    .sort((a, b) => b.ultimoToque.localeCompare(a.ultimoToque))
}

export interface Ritmo {
  primeira: number
  ultima: number
  /** null quando as ações vistas cabem em menos de um minuto: não dá taxa honesta. */
  porMinuto: number | null
}

export function ritmo(acoes: AcaoAgente[]): Ritmo | null {
  if (!acoes.length) return null
  const primeira = Date.parse(acoes[0].at)
  const ultima = Date.parse(acoes[acoes.length - 1].at)
  const minutos = (ultima - primeira) / MINUTO_MS
  return { primeira, ultima, porMinuto: minutos >= 1 ? acoes.length / minutos : null }
}

/** A ação mais recente de qualquer agente da sessão, e de quem é; null se ninguém agiu ainda. */
export function ultimaAcaoDaSessao(sessao: OfficeState): { agente: OfficeAgent; acao: AcaoAgente } | null {
  let melhor: { agente: OfficeAgent; acao: AcaoAgente } | null = null
  for (const agente of sessao.agents) {
    const acao = agente.acoes?.[agente.acoes.length - 1]
    if (acao && (!melhor || acao.at > melhor.acao.at)) melhor = { agente, acao }
  }
  return melhor
}

export const mapaDeptos = (deptos: OfficeDepartamento[]) => new Map(deptos.map((d) => [d.chave, d]))
