import { useEffect, useRef, useState } from 'react'
import { useOfficeStore } from '@/store/useOfficeStore'
import type { OfficeState } from '@/types/state'
import type { Conclusao } from './conclusoes'

/** Quanto cada aviso fica na tela; o CSS some com ele um pouco antes. */
const NA_TELA_MS = 4200

/** Uma conclusão na fila, com o projeto quando veio de outra sessão que não a escolhida. */
interface Aviso extends Conclusao {
  projeto: string | null
}

/** As conclusões que entraram no registro de uma sessão desde a última olhada. */
function novidades(lista: Conclusao[], ultimoVisto: string | null): Conclusao[] {
  if (ultimoVisto === null) return lista
  const i = lista.findIndex((c) => c.id === ultimoVisto)
  // O id visto já saiu do registro (teto atingido): não dá para saber o que é novo.
  return i >= 0 ? lista.slice(i + 1) : []
}

/**
 * O check verde grande, sobre o escritório e o Painel, a cada coisa concluída em
 * qualquer sessão viva — vinda de outra sessão, diz o projeto. Várias ao mesmo tempo
 * entram em fila; clicar no cartão passa para a próxima.
 */
export function CheckConclusao({ sessao }: { sessao: OfficeState | null }) {
  const conclusoes = useOfficeStore((s) => s.conclusoes)
  const sessions = useOfficeStore((s) => s.sessions)
  /** sessionId → id da última conclusão já avisada (null = o registro estava vazio). */
  const vistos = useRef(new Map<string, string | null>())
  const [fila, setFila] = useState<Aviso[]>([])
  const selecionada = sessao?.sessionId ?? null

  useEffect(() => {
    const novas: Aviso[] = []
    for (const [sid, lista] of Object.entries(conclusoes)) {
      const ultimo = lista[lista.length - 1]?.id ?? null
      const visto = vistos.current.get(sid)
      // Primeira vez que a sessão aparece: vira a referência, sem comemorar o passado.
      if (visto === undefined) { vistos.current.set(sid, ultimo); continue }
      if (ultimo === visto) continue
      const projeto = sid === selecionada ? null : sessions.find((s) => s.sessionId === sid)?.project ?? null
      novas.push(...novidades(lista, visto).map((c) => ({ ...c, projeto })))
      vistos.current.set(sid, ultimo)
    }
    if (novas.length) setFila((f) => [...f, ...novas])
  }, [conclusoes, sessions, selecionada])

  const atual = fila[0]
  useEffect(() => {
    if (!atual) return
    const t = setTimeout(() => setFila((f) => f.slice(1)), NA_TELA_MS)
    return () => clearTimeout(t)
  }, [atual])

  if (!atual) return null
  return (
    <div className="conclusao" key={atual.id} role="status" aria-live="polite">
      <div className={`conclusao-cartao ${atual.final ? 'final' : ''}`} onClick={() => setFila((f) => f.slice(1))}>
        <svg className="conclusao-check" viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="54" />
          <path d="M34 62 L53 80 L88 42" />
        </svg>
        <div className="conclusao-titulo">{atual.titulo}</div>
        <div className="conclusao-texto">{atual.texto}</div>
        {atual.projeto && <div className="conclusao-projeto">em {atual.projeto}</div>}
        {fila.length > 1 && <div className="conclusao-fila">+{fila.length - 1} na fila</div>}
      </div>
    </div>
  )
}
