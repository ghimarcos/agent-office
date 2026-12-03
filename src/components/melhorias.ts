// Sugestões de melhoria tiradas só das ações vistas do agente, por regras simples.
// Cada uma diz o número que a disparou e a regra que ela segue; sem dado
// suficiente, não sai sugestão nenhuma — nada aqui é palpite.
import type { AcaoAgente, OfficeDepartamento } from '@/types/state'
import { contar, marcaDa, nomeDe } from './painelDados'
import { duracao, hora, porcento } from './formato'

/** Abaixo disso, qualquer padrão é coincidência. */
const MIN_ACOES = 5
const RELEITURAS_MIN = 3
const REEDICOES_MIN = 5
const COMANDOS_SEGUIDOS_MIN = 6
const PAUSA_MIN_MS = 5 * 60_000
const CONCENTRACAO_MIN = 0.8
const CONCENTRACAO_ACOES_MIN = 10
const BUSCAS_MIN = 8
const BUSCAS_POR_LEITURA_MIN = 3
const FERRAMENTAS_DE_BUSCA = new Set(['Grep', 'Glob'])

export interface Sugestao {
  id: string
  /** O fato, com o número que disparou a regra. */
  titulo: string
  /** O que fazer com isso. */
  detalhe: string
  /** A regra, escrita por extenso. */
  regra: string
}

export interface Melhorias {
  sugestoes: Sugestao[]
  /** Por que não há sugestão — dado de menos ou nenhuma regra disparou. */
  motivoVazio: string | null
}

/** O arquivo mais repetido entre as ações filtradas, e quantas vezes. */
function maisRepetido(acoes: AcaoAgente[]): { caminho: string; n: number } | null {
  const n = new Map<string, number>()
  for (const a of acoes) n.set(a.alvo, (n.get(a.alvo) ?? 0) + 1)
  const [caminho, qtd] = [...n].sort((a, b) => b[1] - a[1])[0] ?? []
  return caminho ? { caminho, n: qtd } : null
}

function releitura(acoes: AcaoAgente[]): Sugestao | null {
  const topo = maisRepetido(acoes.filter((a) => marcaDa(a) === 'leitura'))
  if (!topo || topo.n < RELEITURAS_MIN) return null
  return {
    id: 'releitura',
    titulo: `Leu ${nomeDe(topo.caminho)} ${topo.n} vezes`,
    detalhe: 'Vale passar esse contexto no pedido, para ele não precisar reler.',
    regra: `${RELEITURAS_MIN} ou mais leituras do mesmo arquivo`,
  }
}

function reedicao(acoes: AcaoAgente[]): Sugestao | null {
  const topo = maisRepetido(acoes.filter((a) => a.acao === 'edicao'))
  if (!topo || topo.n < REEDICOES_MIN) return null
  return {
    id: 'reedicao',
    titulo: `Editou ${nomeDe(topo.caminho)} ${topo.n} vezes`,
    detalhe: 'Juntar as mudanças em menos edições (MultiEdit ou um Write) poupa idas e voltas.',
    regra: `${REEDICOES_MIN} ou mais edições do mesmo arquivo`,
  }
}

/** O maior trecho sem nenhuma edição, contado em comandos. */
function comandosSemEdicao(acoes: AcaoAgente[]): Sugestao | null {
  let atual = 0
  let maior = 0
  for (const a of acoes) {
    if (a.acao === 'edicao') atual = 0
    else if (a.acao === 'execucao') maior = Math.max(maior, ++atual)
  }
  if (maior < COMANDOS_SEGUIDOS_MIN) return null
  return {
    id: 'comandos',
    titulo: `${maior} comandos seguidos sem nenhuma edição`,
    detalhe: 'Se for tentativa e erro, vale parar e ler a saída do erro antes do próximo comando.',
    regra: `${COMANDOS_SEGUIDOS_MIN} ou mais comandos sem edição entre eles`,
  }
}

function pausaLonga(acoes: AcaoAgente[]): Sugestao | null {
  let maior = { ms: 0, de: 0, ate: 0 }
  for (let i = 1; i < acoes.length; i++) {
    const de = Date.parse(acoes[i - 1].at)
    const ate = Date.parse(acoes[i].at)
    if (ate - de > maior.ms) maior = { ms: ate - de, de, ate }
  }
  if (maior.ms < PAUSA_MIN_MS) return null
  return {
    id: 'pausa',
    titulo: `Ficou ${duracao(maior.ms)} sem ação (das ${hora(maior.de)} às ${hora(maior.ate)})`,
    detalhe: 'Pausa longa costuma ser espera por permissão, por um comando lento ou raciocínio comprido.',
    regra: `intervalo de ${duracao(PAUSA_MIN_MS)} ou mais entre duas ações`,
  }
}

function concentracao(acoes: AcaoAgente[], deptos: Map<string, OfficeDepartamento>): Sugestao | null {
  const comDepto = acoes.filter((a) => a.departamento)
  if (comDepto.length < CONCENTRACAO_ACOES_MIN) return null
  const topo = maisRepetido(comDepto.map((a) => ({ ...a, alvo: a.departamento! })))
  if (!topo || topo.n / comDepto.length < CONCENTRACAO_MIN) return null
  const nome = deptos.get(topo.caminho)?.nome ?? topo.caminho
  return {
    id: 'concentracao',
    titulo: `Concentrou ${porcento(topo.n / comDepto.length)} das ações em ${nome} (${topo.n} de ${comDepto.length})`,
    detalhe: 'Normal se a tarefa é dessa área; se ela cruza áreas, confira se as outras foram cobertas.',
    regra: `${porcento(CONCENTRACAO_MIN)} ou mais das ações num só departamento, com ${CONCENTRACAO_ACOES_MIN} ou mais ações`,
  }
}

function buscasDemais(acoes: AcaoAgente[]): Sugestao | null {
  const buscas = acoes.filter((a) => FERRAMENTAS_DE_BUSCA.has(a.tool)).length
  const leituras = contar(acoes).leituras
  if (buscas < BUSCAS_MIN || buscas < BUSCAS_POR_LEITURA_MIN * Math.max(1, leituras)) return null
  return {
    id: 'buscas',
    titulo: `${buscas} buscas (Grep/Glob) para ${leituras} ${leituras === 1 ? 'leitura' : 'leituras'}`,
    detalhe: 'Apontar no pedido os arquivos certos poupa a procura.',
    regra: `${BUSCAS_MIN} ou mais buscas e pelo menos ${BUSCAS_POR_LEITURA_MIN} por leitura`,
  }
}

export function sugerirMelhorias(acoes: AcaoAgente[], deptos: Map<string, OfficeDepartamento>): Melhorias {
  if (acoes.length < MIN_ACOES) {
    return {
      sugestoes: [],
      motivoVazio: `Sem sugestões por enquanto: só ${acoes.length} ${acoes.length === 1 ? 'ação vista' : 'ações vistas'} (o mínimo é ${MIN_ACOES}).`,
    }
  }
  const sugestoes = [
    releitura(acoes), reedicao(acoes), comandosSemEdicao(acoes),
    pausaLonga(acoes), concentracao(acoes, deptos), buscasDemais(acoes),
  ].filter((s): s is Sugestao => s !== null)
  return { sugestoes, motivoVazio: sugestoes.length ? null : 'Sem sugestões por enquanto: nenhuma regra disparou.' }
}
