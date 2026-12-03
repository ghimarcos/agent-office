// Cores compartilhadas e o cálculo de luz e sombra a partir de uma cor base.
export const CONTORNO = '#2f2436'
export const BRANCO = '#f4f1ea'

const hex2 = (n) => Math.round(n).toString(16).padStart(2, '0')

export function misturar(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return '#' + pa.map((v, k) => hex2(v + (pb[k] - v) * t)).join('')
}

/** Quatro tons de uma cor: luz, base, sombra e escuro. */
export function tons(base) {
  return {
    luz: misturar(base, '#fff8ec', 0.3),
    base,
    sombra: misturar(base, CONTORNO, 0.25),
    escuro: misturar(base, CONTORNO, 0.5),
  }
}

/** Sorteio com semente (mulberry32): a mesma arte a cada execução. */
export function sorteio(semente) {
  let s = semente >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
