// Plantas e flores. As folhas compridas são cadeias de elipses, assim saem em qualquer ângulo.
import { Tela } from './tela.mjs'
import { sorteio, tons } from './paleta.mjs'

const TERRA = '#5a3e2b'
const CAULE = '#6b4a2f'
const MIOLO = '#ffe27a'
const BORDA_AMARELA = '#c9c45a'

function vaso(t, cx, topo, larg, alt, cor) {
  const c = tons(cor)
  const meia = Math.floor(larg / 2)
  for (let r = 3; r < alt; r++) {
    const m = meia - 1 - Math.floor((r - 3) / 4)
    t.linhaH(cx - m, cx + m - 1, topo + r, c.base)
    t.linhaH(cx + m - 2, cx + m - 1, topo + r, c.sombra)
  }
  t.ret(cx - meia, topo, larg, 3, c.luz) // borda
  t.linhaH(cx - meia + 1, cx + meia - 2, topo, TERRA)
}

/** Folha afilada de (x0,y0) até (x1,y1), mais larga no meio, com nervura. */
function folhaLonga(t, x0, y0, x1, y1, largura, c) {
  const passos = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5)
  const raio = (s) => Math.max(0.6, largura * Math.sin(Math.PI * Math.min(1, s * 1.15)))
  const em = (s) => [x0 + (x1 - x0) * s, y0 + (y1 - y0) * s]
  for (const [cor, extra] of [[c.escuro, 1], [c.base, 0]]) {
    for (let i = 0; i <= passos; i++) {
      const [x, y] = em(i / passos)
      const r = raio(i / passos) + extra
      t.elipse(x, y, r, r, cor)
    }
  }
  const [mx, my] = em(0.75)
  t.linha(Math.round(x0), Math.round(y0), Math.round(mx), Math.round(my), c.sombra)
}

function folhaLarga(t, cx, cy, rx, ry, c) {
  t.elipseB(cx, cy, rx, ry, c.base, c.escuro)
  t.elipse(cx - rx * 0.35, cy - ry * 0.35, rx * 0.45, ry * 0.4, c.luz)
  t.linha(Math.round(cx - rx + 1), Math.round(cy + ry - 2), Math.round(cx + rx - 2), Math.round(cy - ry + 1), c.sombra)
  // Os recortes da costela-de-adão.
  for (const k of [-1, 1]) {
    t.linha(Math.round(cx + k * rx), Math.round(cy - 1), Math.round(cx + k * 2), Math.round(cy), c.escuro)
    t.linha(Math.round(cx + k * (rx - 1)), Math.round(cy + 2), Math.round(cx + k * 2), Math.round(cy + 1), c.escuro)
  }
}

function monstera(grande) {
  const t = new Tela(32, 64)
  const f = tons('#3f9a5a')
  const topoVaso = grande ? 48 : 50
  const folhas = grande
    ? [[16, 9, 6, 5], [9, 19, 6.5, 5], [23, 17, 6.5, 5], [10, 31, 6.5, 5], [23, 29, 6.5, 5], [16, 39, 6, 4]]
    : [[16, 27, 5, 4], [10, 34, 5.5, 4], [22, 33, 5.5, 4], [12, 43, 5, 3.5], [21, 42, 5, 3.5]]
  for (const [x, y] of folhas) t.linha(16, topoVaso, Math.round(x), Math.round(y), f.escuro)
  for (const [x, y, rx, ry] of folhas) folhaLarga(t, x, y, rx, ry, f)
  vaso(t, 16, topoVaso, 14, 62 - topoVaso, grande ? '#eeeae2' : '#c96f4a')
  t.contorno()
  return t
}

/** Leque de folhas compridas saindo do vaso; as de fora são desenhadas primeiro. */
function folhagem({ cor, folhas, comprimento, largura, abertura, semente, corVaso }) {
  const t = new Tela(32, 64)
  const c = tons(cor)
  const sorte = sorteio(semente)
  const topoVaso = 46
  const meio = (folhas - 1) / 2
  const ordem = [...Array(folhas).keys()].sort((a, b) => Math.abs(b - meio) - Math.abs(a - meio))
  for (const k of ordem) {
    const ang = -Math.PI / 2 + (k / (folhas - 1) - 0.5) * abertura + (sorte() - 0.5) * 0.25
    const comp = comprimento * (0.7 + sorte() * 0.3)
    const x1 = Math.min(28, Math.max(3, 16 + Math.cos(ang) * comp))
    const y1 = Math.max(3, topoVaso + 1 + Math.sin(ang) * comp)
    folhaLonga(t, 16, topoVaso + 1, x1, y1, largura, c)
  }
  vaso(t, 16, topoVaso, 14, 62 - topoVaso, corVaso)
  t.contorno()
  return t
}

function espadaSaoJorge() {
  const t = new Tela(32, 64)
  const c = { ...tons('#3b8f5a'), escuro: BORDA_AMARELA }
  const lancas = [[11, 18, 2.2], [22, 20, 2.2], [13, 10, 2.4], [20, 13, 2.3], [15, 15, 2.4], [17, 6, 2.6]]
  for (const [x, topo, larg] of lancas) folhaLonga(t, 16 + (x - 16) * 0.3, 47, x, topo, larg, c)
  vaso(t, 16, 46, 14, 16, '#8a8f9e')
  t.contorno()
  return t
}

function arbustoRedondo() {
  const t = new Tela(32, 64)
  const c = tons('#4caf62')
  const sorte = sorteio(8)
  const anel = (raioX, raioY, r, cor) => {
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2
      t.elipse(16 + Math.cos(a) * raioX, 30 + Math.sin(a) * raioY, r, r, cor)
    }
  }
  t.elipse(16, 30, 11, 12, c.escuro)
  anel(10, 11, 3.2, c.escuro)
  t.elipse(16, 30, 10, 11, c.base)
  anel(9.5, 10.5, 2.6, c.base)
  for (let k = 0; k < 10; k++) t.elipse(10 + sorte() * 10, 21 + sorte() * 14, 1.6, 1.4, c.luz)
  for (let k = 0; k < 8; k++) t.elipse(12 + sorte() * 10, 30 + sorte() * 10, 1.4, 1.2, c.sombra)
  vaso(t, 16, 45, 14, 17, '#e9e4da')
  t.contorno()
  return t
}

function galhosFinos() {
  const t = new Tela(32, 64)
  const c = tons('#5cb85c')
  const galhos = [[9, 12], [22, 9], [16, 5], [6, 24], [26, 22]]
  for (const [x1, y1] of galhos) {
    t.linha(16, 46, x1, y1, CAULE)
    for (let s = 0.35; s <= 1; s += 0.2) {
      const x = 16 + (x1 - 16) * s
      const y = 46 + (y1 - 46) * s
      t.elipseB(x + 1.5, y, 1.6, 1.2, c.base, c.escuro)
      t.elipseB(x - 1.5, y + 1, 1.4, 1.1, c.base, c.escuro)
    }
  }
  vaso(t, 16, 46, 12, 16, '#c96f4a')
  t.contorno()
  return t
}

function flores(cores, corVaso) {
  const t = new Tela(32, 32)
  const haste = tons('#4caf62')
  const pontas = [[11, 9], [16, 6], [21, 10], [13, 14], [19, 14]]
  for (const [x, y] of pontas) t.linha(16, 21, x, y, haste.sombra)
  pontas.forEach(([x, y], i) => {
    t.elipseB(x, y, 2.4, 2.2, cores[i % cores.length])
    t.ponto(x, y, MIOLO)
  })
  t.retArredB(12, 20, 9, 9, 2, corVaso)
  t.tingir(12, 20, 2, 9, '#ffffff60')
  t.contorno()
  return t
}

function suculenta(cor) {
  const t = new Tela(32, 32)
  const c = tons(cor)
  vaso(t, 16, 21, 14, 10, '#c96f4a')
  const petalas = [[-6, 0, 3.4, 2.2], [6, 0, 3.4, 2.2], [-3.5, -3, 2.6, 3], [3.5, -3, 2.6, 3], [0, -5, 2.4, 3.2], [-2, 1, 2.6, 2], [2, 1, 2.6, 2]]
  for (const [dx, dy, rx, ry] of petalas) t.elipseB(16 + dx, 19 + dy, rx, ry, c.base, c.escuro)
  t.elipse(16, 18, 1.6, 1.4, c.luz)
  t.contorno()
  return t
}

export function plantas() {
  return {
    'furniture/monstera.png': () => monstera(true),
    'furniture/monstera_small.png': () => monstera(false),
    'furniture/plant1.png': () =>
      folhagem({ cor: '#4caf62', folhas: 9, comprimento: 30, largura: 2.6, abertura: 2.4, semente: 1, corVaso: '#e9e4da' }),
    'furniture/plant2.png': () =>
      folhagem({ cor: '#5cb85c', folhas: 7, comprimento: 24, largura: 3.4, abertura: 2.2, semente: 2, corVaso: '#c96f4a' }),
    'furniture/plant3.png': espadaSaoJorge,
    'furniture/plant_poof.png': arbustoRedondo,
    'furniture/plant_spindly.png': galhosFinos,
    'furniture/flowers1.png': () => flores(['#e25a4a', '#f8b4c8', '#ffffff'], '#7cc8ff'),
    'furniture/flowers2.png': () => flores(['#ffd479', '#ee9a5b', '#c3a6ff'], '#e9e4da'),
    'furniture/succulent_green.png': () => suculenta('#6fbf73'),
    'furniture/succulent_blue.png': () => suculenta('#7fb8c9'),
  }
}
