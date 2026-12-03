// Como cada estado de um especialista aparece na tela: a cor e o nome em português.
import type { AgentStatus } from '@/types/state'

export const COR_ESTADO: Record<AgentStatus, string> = {
  idle: 'var(--off)',
  working: 'var(--busy)',
  done: 'var(--ok)',
  checkpoint: 'var(--warn)',
  delivering: 'var(--busy)',
}

export const ROTULO_ESTADO: Record<AgentStatus, string> = {
  idle: 'aguardando',
  working: 'trabalhando',
  done: 'concluído',
  checkpoint: 'pensando',
  delivering: 'entregando',
}

/** Mexendo em alguma coisa agora — é o que pulsa no Painel. */
export function estaAtivo(status: AgentStatus): boolean {
  return status === 'working' || status === 'delivering'
}
