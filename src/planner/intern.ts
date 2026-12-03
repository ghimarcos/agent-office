import type { Manifesto, Pasta, TipoEtapa } from './types.ts'

const LIMITE_PEDIDO = 4000
const CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/

export interface Interpretacao {
  titulo: string
  pedido: string
  criterio: string | null
  tipo: TipoEtapa
  skill: string | null
  pasta: string | null
  caminhoFalado: string | null
  pastaPendente: boolean
  pergunta: string | null
}

function limpo(texto: string): string {
  const pedido = texto.replace(/\s+/g, ' ').trim()
  if (!pedido || pedido.length > LIMITE_PEDIDO || CONTROLE.test(pedido)) throw new Error('invalid-text')
  return pedido
}

function tituloDe(pedido: string): string {
  const corte = pedido.split(/[.!?]/)[0]?.trim() || pedido
  return corte.length > 80 ? `${corte.slice(0, 79).trimEnd()}…` : corte
}

function criterioDe(pedido: string): string | null {
  const pronto = pedido.match(/pronto quando\s+(.+)/i)
  if (pronto?.[1]) return pronto[1].trim().slice(0, 500)
  const aceite = pedido.match(/aceite\s*:\s*(.+)/i)
  return aceite?.[1] ? aceite[1].trim().slice(0, 500) : null
}

export function tipoDe(pedido: string): TipoEtapa {
  if (/\b(auth|autentica\w*|senha|segredo|schema|migra\w*|permiss[aã]o|pagamento)\b/i.test(pedido)) return 'arriscada'
  if (/\b(revis[ae]\w*|diff|auditoria)\b/i.test(pedido)) return 'revisar'
  if (/\b(planej\w*|desenha\w*|arquitetura)\b/i.test(pedido)) return 'planejar'
  if (/\b(renome\w*|formato|typo|script|acento|lint)\b/i.test(pedido)) return 'mecanica'
  return 'implementar'
}

function borda(nome: string): RegExp {
  const corpo = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${corpo}($|[^\\p{L}\\p{N}_])`, 'iu')
}

export function pastasCitadas(pedido: string, manifesto: Manifesto): Pasta[] {
  return manifesto.pastas.filter((pasta) => borda(pasta.nome).test(pedido) || (pasta.caminho.length > 2 && pedido.toLowerCase().includes(pasta.caminho.toLowerCase())))
}

function caminhoFaladoDe(pedido: string, manifesto: Manifesto): string | null {
  const achado = pedido.match(/[A-Za-z]:\\[^\s]+|\\\\[^\s]+/)
  if (!achado) return null
  const caminho = achado[0]
  if (manifesto.pastas.some((pasta) => pasta.caminho.toLowerCase() === caminho.toLowerCase())) return null
  return caminho
}

function perguntaPasta(manifesto: Manifesto, caminhoFalado: string | null): string {
  if (caminhoFalado) return `A pasta ${caminhoFalado} ainda não está no kit. Diz o nome de uma pasta já montada.`
  if (!manifesto.pastas.length) return 'Qual é a pasta de código? Ela precisa entrar no kit antes do aceite.'
  return `Qual pasta? Tenho ${manifesto.pastas.map((pasta) => pasta.nome).join(', ')}.`
}

export function interpretar(texto: string, manifesto: Manifesto): Interpretacao {
  const pedido = limpo(texto)
  const citadas = pastasCitadas(pedido, manifesto)
  const caminhoFalado = caminhoFaladoDe(pedido, manifesto)
  let pasta: string | null = null
  let pastaPendente = false
  let pergunta: string | null = null
  if (citadas.length === 1) pasta = citadas[0].nome
  else if (citadas.length > 1) {
    pastaPendente = true
    pergunta = `Ouvi mais de uma pasta (${citadas.map((item) => item.nome).join(', ')}). Qual delas?`
  } else if (manifesto.pastas.length === 1 && !caminhoFalado) pasta = manifesto.pastas[0].nome
  else {
    pastaPendente = true
    pergunta = perguntaPasta(manifesto, caminhoFalado)
  }
  const skill = manifesto.skills.find((nome) => borda(nome).test(pedido)) ?? null
  return {
    titulo: tituloDe(pedido),
    pedido,
    criterio: criterioDe(pedido),
    tipo: tipoDe(pedido),
    skill,
    pasta,
    caminhoFalado,
    pastaPendente,
    pergunta,
  }
}

export function resolverPasta(texto: string, manifesto: Manifesto): { pasta: string | null; caminhoFalado: string | null; pergunta: string } {
  const pedido = limpo(texto)
  const citadas = pastasCitadas(pedido, manifesto)
  const caminhoFalado = caminhoFaladoDe(pedido, manifesto)
  if (citadas.length === 1) return { pasta: citadas[0].nome, caminhoFalado: null, pergunta: '' }
  return { pasta: null, caminhoFalado, pergunta: perguntaPasta(manifesto, caminhoFalado) }
}

export function confirmar(titulo: string, pasta: string | null, tipo: TipoEtapa, pergunta: string | null): string {
  if (pergunta) return pergunta
  const onde = pasta ? ` na pasta ${pasta}` : ''
  return `Anotei: ${titulo}${onde}. Tipo ${tipo}. Fica em rascunho até você aceitar.`
}
