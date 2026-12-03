import type { UsoState } from '@/types/state'

/** Enquanto a primeira varredura das transcrições não termina, os números estão incompletos. */
export function Indexando({ uso }: { uso: UsoState | null }) {
  const p = uso?.progresso
  return (
    <p className="vazio">
      indexando…{p?.total ? ` ${p.lidos} de ${p.total} transcrições` : ''}
    </p>
  )
}
