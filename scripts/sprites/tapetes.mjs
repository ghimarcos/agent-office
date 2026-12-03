// Tapetes: o persa da sala de estar (448x256, a cena o reduz a 70%), um menor e um redondo.
// Os desenhos usam traços de 3 px ou mais para sobreviver à redução sem serrilhar.
import { Tela } from './tela.mjs'
import { CONTORNO, misturar } from './paleta.mjs'

const PERSA = {
  campo: '#c25b4f',
  campoEscuro: '#a64a42',
  faixa: '#3d4f7a',
  faixaAlt: '#4b6196',
  creme: '#efe3c8',
  fio: '#2b3657',
}

function corPersa(x, y, w, h, c) {
  const borda = Math.min(x, y, w - 1 - x, h - 1 - y)
  if (borda < 3) return c.fio
  if (borda < 15) return Math.floor((x + y) / 5) % 2 ? c.faixa : c.faixaAlt
  if (borda < 18) return c.creme
  if (borda < 20) return c.fio
  // Medalhão em losango no centro e treliça no campo.
  const d = Math.abs(x - w / 2) / (w / 2) + Math.abs(y - h / 2) / (h / 2)
  if (d < 0.1) return c.faixa
  if (d < 0.2) return c.creme
  if (d < 0.32) return c.campoEscuro
  const a = (x + y) % 28
  const b = (x - y + 2800) % 28
  return a < 3 || b < 3 ? c.campoEscuro : c.campo
}

function tapetePersa(w, h) {
  const t = new Tela(w, h)
  const franja = 7
  const iw = w - franja * 2
  const ih = h - 8
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) t.ponto(franja + x, 4 + y, corPersa(x, y, iw, ih, PERSA))
  }
  for (let y = 8; y < h - 9; y += 5) {
    t.ret(1, y, franja - 1, 2, PERSA.creme)
    t.ret(w - franja, y, franja - 1, 2, PERSA.creme)
  }
  t.contorno(misturar(PERSA.fio, CONTORNO, 0.5))
  return t
}

function tapeteRedondo() {
  const t = new Tela(192, 192)
  const aneis = [[93, '#2b5d6b'], [90, '#3f8a9a'], [78, '#efe3c8'], [74, '#5fb3c2'], [52, '#efe3c8'], [48, '#3f8a9a'], [22, '#efe3c8']]
  for (const [r, cor] of aneis) t.elipse(96, 96, r, r, cor)
  t.contorno()
  return t
}

export function tapetes() {
  return {
    'furniture/fancy_rug_wide.png': () => tapetePersa(448, 256),
    'furniture/fancy_rug.png': () => tapetePersa(192, 224),
    'furniture/rug.png': tapeteRedondo,
  }
}
