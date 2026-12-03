// O registro de conclusões de cada sessão: o que `detectarConclusoes` acha entre dois
// snapshots entra aqui com hora e autor, e fica no navegador (localStorage, por
// sessionId) para sobreviver a um recarregar da página.
import type { OfficeState } from '@/types/state'
import { detectarConclusoes, type Conclusao } from '@/components/conclusoes'

/** Teto por sessão: um dia de trabalho intenso cabe com folga. */
const MAX_POR_SESSAO = 200
const PREFIXO_CHAVE = 'agent-office:conclusoes:'

export type RegistroConclusoes = Record<string, Conclusao[]>

function eConclusao(c: unknown): c is Conclusao {
  if (!c || typeof c !== 'object') return false
  const x = c as Partial<Conclusao>
  return typeof x.id === 'string' && typeof x.at === 'string' && typeof x.titulo === 'string'
}

/** O que ficou gravado da sessão; sem storage (aba anônima, site bloqueado) começa vazio. */
function carregar(sessionId: string): Conclusao[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(PREFIXO_CHAVE + sessionId) ?? '[]')
    return Array.isArray(lista) ? lista.filter(eConclusao) : []
  } catch {
    return []
  }
}

function gravar(sessionId: string, lista: Conclusao[]): void {
  try {
    localStorage.setItem(PREFIXO_CHAVE + sessionId, JSON.stringify(lista))
  } catch {
    // Sem storage o registro vale só enquanto a aba estiver aberta.
  }
}

/**
 * Compara cada sessão com o snapshot anterior dela e acrescenta o que concluiu.
 * Sessão vista pela primeira vez entra com o que estava gravado, sem detectar nada:
 * não há "antes" para comparar, e o passado não se comemora de novo.
 */
export function atualizarRegistro(registro: RegistroConclusoes, antes: OfficeState[], depois: OfficeState[]): RegistroConclusoes {
  let saida = registro
  for (const sessao of depois) {
    const lista = saida[sessao.sessionId] ?? carregar(sessao.sessionId)
    const anterior = antes.find((s) => s.sessionId === sessao.sessionId)
    const novas = anterior ? detectarConclusoes(anterior, sessao) : []
    const atual = novas.length ? [...lista, ...novas].slice(-MAX_POR_SESSAO) : lista
    if (novas.length) gravar(sessao.sessionId, atual)
    if (atual !== saida[sessao.sessionId]) saida = { ...saida, [sessao.sessionId]: atual }
  }
  return saida
}
