import type { Carimbo, Esforco, Papel, TipoEtapa } from './types.ts'

/** Quem escreve e quem audita. O auditor é outro provedor, e o esforço dele não fica abaixo. */
export const CARIMBOS: Record<TipoEtapa, { faz: Carimbo; audita: Carimbo }> = {
  mecanica: {
    faz: { provedor: 'codex', modelo: 'gpt-6-luna', esforco: 'low' },
    audita: { provedor: 'grok', modelo: 'grok-4.7-build-fast', esforco: 'low' },
  },
  implementar: {
    faz: { provedor: 'codex', modelo: 'gpt-6-astra', esforco: 'medium' },
    audita: { provedor: 'claude', modelo: 'claude-sonnet-5-5', esforco: 'high' },
  },
  arriscada: {
    faz: { provedor: 'codex', modelo: 'gpt-6.1-terra', esforco: 'high' },
    audita: { provedor: 'claude', modelo: 'claude-opus-5-5', esforco: 'xhigh' },
  },
  revisar: {
    faz: { provedor: 'claude', modelo: 'claude-sonnet-5-5', esforco: 'high' },
    audita: { provedor: 'grok', modelo: 'grok-4.7', esforco: 'high' },
  },
  planejar: {
    faz: { provedor: 'grok', modelo: 'grok-4.7', esforco: 'medium' },
    audita: { provedor: 'claude', modelo: 'claude-opus-5-5', esforco: 'high' },
  },
}

const ORDEM: Record<Esforco, number> = { low: 0, medium: 1, high: 2, xhigh: 3 }

export function carimbar(tipo: TipoEtapa): { faz: Carimbo; audita: Carimbo } {
  const par = CARIMBOS[tipo]
  if (par.faz.provedor === par.audita.provedor) throw new Error('same-provider')
  if (ORDEM[par.audita.esforco] < ORDEM[par.faz.esforco]) throw new Error('effort-below-writer')
  return {
    faz: { ...par.faz },
    audita: { ...par.audita },
  }
}

export function donoDe(tipo: TipoEtapa): Papel {
  if (tipo === 'revisar') return 'revisor'
  if (tipo === 'planejar') return 'estagiario'
  return 'implementador'
}

/** O estagiário é o Grok 4.7. Perguntar a pasta sobe o esforço. */
export function carimboEstagiario(perguntou: boolean): Carimbo {
  return { provedor: 'grok', modelo: 'grok-4.7', esforco: perguntou ? 'medium' : 'low' }
}
