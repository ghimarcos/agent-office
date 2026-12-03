import { useEffect, useState, type RefObject } from 'react'

/** Relógio: devolve `Date.now()` e re-renderiza o componente a cada `passoMs`. */
export function useAgora(passoMs: number): number {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), passoMs)
    return () => clearInterval(t)
  }, [passoMs])
  return agora
}

/**
 * Largura real do elemento, em px. A barra lateral ganha rolagem quando cresce, e o
 * gráfico desenha na largura que sobrou em vez de esticar o texto com viewBox.
 */
export function useLargura(ref: RefObject<HTMLElement | null>, inicial: number): number {
  const [largura, setLargura] = useState(inicial)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setLargura(Math.round(e.contentRect.width)))
    obs.observe(el)
    return () => obs.disconnect()
  }, [ref])
  return largura
}
