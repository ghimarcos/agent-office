// Números, horários e durações do jeito que se lê no Brasil: 1,2 mi · 15:42 · 2 h 13 min.

const DECIMAL = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const HORA_SEGUNDOS = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const DATA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })

const SEGUNDO_MS = 1000
const MINUTO_MS = 60 * SEGUNDO_MS

/** Da maior para a menor; o 0,9995 evita "1.000 mil" no lugar de "1 mi". */
const ESCALAS = [
  { base: 1e9, sufixo: 'bi' },
  { base: 1e6, sufixo: 'mi' },
  { base: 1e3, sufixo: 'mil' },
]
const QUASE_UM = 0.9995

/** 812 · 34,5 mil · 345 mil · 1,2 mi · 3,8 bi */
export function compacto(n: number): string {
  for (const { base, sufixo } of ESCALAS) {
    if (Math.abs(n) >= base * QUASE_UM) {
      const v = n / base
      return `${(Math.abs(v) >= 100 ? INTEIRO : DECIMAL).format(v)} ${sufixo}`
    }
  }
  return INTEIRO.format(n)
}

export const decimal = (n: number) => DECIMAL.format(n)
export const inteiro = (n: number) => INTEIRO.format(n)
export const porcento = (fracao: number) => `${INTEIRO.format(fracao * 100)}%`
export const hora = (ms: number) => HORA.format(ms)
/** 15:42:07 — para ações que acontecem a segundos uma da outra. */
export const horaCompleta = (ms: number) => HORA_SEGUNDOS.format(ms)
export const dataCurta = (ms: number) => DATA.format(ms)

/** 1 ação · 3 ações — o número já formatado, com a palavra concordando. */
export const quantas = (n: number, singular: string, plural: string) => `${INTEIRO.format(n)} ${n === 1 ? singular : plural}`

/** 45 s · 12 min · 2 h 13 min · 1 d 4 h. Arredonda para baixo — serve de contagem regressiva. */
export function duracao(ms: number): string {
  if (ms < MINUTO_MS) return `${Math.max(0, Math.floor(ms / SEGUNDO_MS))} s`
  const minutos = Math.floor(ms / MINUTO_MS)
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`
  const d = Math.floor(h / 24)
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`
}

/** claude-opus-5-5 → Opus 5.5 · claude-3-5-sonnet-20241022 → Sonnet 3.5 · …[1m] → … (1m) */
export function nomeModelo(id: string): string {
  const sufixo = id.match(/\[(.+)\]$/)?.[1]
  const partes = id.replace(/\[.+\]$/, '').replace(/^claude-/, '').replace(/-\d{8}$/, '').split('-')
  const familia = partes.filter((p) => !/^\d+$/.test(p))
  const versao = partes.filter((p) => /^\d+$/.test(p))
  if (!familia.length) return id
  const nome = familia.map((f) => f.charAt(0).toUpperCase() + f.slice(1)).join(' ')
  const comVersao = versao.length ? `${nome} ${versao.join('.')}` : nome
  return sufixo ? `${comVersao} (${sufixo})` : comVersao
}
