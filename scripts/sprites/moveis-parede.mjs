// O que fica na parede ou encostado nela: janelas, estantes, quadros e cartazes.
import { Tela } from './tela.mjs'
import { BRANCO, CONTORNO, misturar, sorteio, tons } from './paleta.mjs'

const MOLDURA = tons('#f3efe9')
const METAL = tons('#9aa0ae')
const CEU = ['#8ccbf0', '#c8e9f8']
const LIVROS = ['#e25a4a', '#4f7fd1', '#f2c14e', '#4caf7a', '#ee9a5b', '#7cc8ff', '#e889b5', '#f4f1ea']
const PAPEIS = ['#ffe27a', '#a0e0f0', '#f8b4c8', '#c6f0a8']
const CANETA = ['#e25a4a', '#4f7fd1']

function ceu(t, x, y, w, h) {
  for (let j = 0; j < h; j++) t.linhaH(x, x + w - 1, y + j, misturar(CEU[0], CEU[1], j / Math.max(1, h - 1)))
  const nx = x + Math.round(w * 0.3)
  const ny = y + Math.round(h * 0.3)
  t.elipse(nx, ny, 5, 2, '#ffffff')
  t.elipse(nx + 4, ny - 1, 4, 2.5, '#ffffff')
}

/** Janela com persiana fechada, a meio ou recolhida. O desenho começa na linha 11 do quadro. */
function janela(persiana) {
  const t = new Tela(64, 64)
  const x = 7
  const y = 15
  const w = 50
  const h = 44
  t.retB(x, y, w, h, MOLDURA.base)
  ceu(t, x + 3, y + 3, w - 6, h - 6)
  t.ret(x + w / 2 - 1, y + 3, 2, h - 6, MOLDURA.base)
  const fim = { fechada: y + h - 4, meia: y + h / 2, aberta: y + 5 }[persiana]
  for (let j = y + 3; j <= fim; j++) t.linhaH(x + 3, x + w - 4, j, (j - y) % 3 === 2 ? '#d8d1c6' : '#faf7f2')
  if (persiana !== 'aberta') {
    const ponta = Math.min(fim + 5, y + h - 3)
    t.linhaV(x + w - 7, y + 3, ponta, '#bdb3a6')
    t.ponto(x + w - 7, ponta + 1, '#9a8f82')
  }
  t.retB(x - 1, y - 3, w + 2, 4, MOLDURA.luz) // bandô
  t.retB(x - 2, y + h - 1, w + 4, 3, MOLDURA.luz) // peitoril
  t.contorno()
  return t
}

function livros(t, x, chao, largura, alturaMax, sorte) {
  let cx = x
  while (cx < x + largura - 1) {
    if (sorte() < 0.1) {
      cx += 3
      continue
    }
    const lw = Math.min(2 + Math.floor(sorte() * 3), x + largura - cx)
    const lh = Math.max(3, alturaMax - Math.floor(sorte() * 4))
    const c = tons(LIVROS[Math.floor(sorte() * LIVROS.length)])
    t.ret(cx, chao - lh + 1, lw, lh, c.base)
    t.linhaV(cx, chao - lh + 1, chao, c.luz)
    t.linhaH(cx, cx + lw - 1, chao - lh + 3, c.sombra)
    cx += lw + 1
  }
}

function estante({ w, h, x, y, larg, alt, cor, niveis, semente }) {
  const t = new Tela(w, h)
  const c = tons(cor)
  const sorte = sorteio(semente)
  t.retB(x, y, larg, alt, c.base)
  t.ret(x + 2, y + 3, larg - 4, alt - 5, c.escuro) // fundo
  t.retB(x - 1, y - 1, larg + 2, 3, c.luz) // coroa
  const passo = Math.floor((alt - 5) / niveis)
  for (let n = 1; n <= niveis; n++) {
    const prateleira = y + 3 + passo * n - 2
    livros(t, x + 3, prateleira - 1, larg - 6, passo - 3, sorte)
    t.ret(x + 2, prateleira, larg - 4, 2, c.base)
    t.linhaH(x + 2, x + larg - 3, prateleira, c.luz)
  }
  t.contorno()
  return t
}

function quadroGrafico() {
  const t = new Tela(64, 64)
  for (const [[ax, ay], [bx, by]] of [[[14, 40], [9, 59]], [[49, 40], [54, 59]]]) {
    t.linha(ax, ay, bx, by, METAL.sombra)
    t.linha(ax + 1, ay, bx + 1, by, METAL.sombra)
  }
  t.linhaH(12, 52, 53, METAL.base)
  t.elipse(10, 61, 1.6, 1.6, '#4a4458')
  t.elipse(55, 61, 1.6, 1.6, '#4a4458')
  t.retB(4, 4, 56, 36, METAL.base)
  t.ret(6, 6, 52, 32, '#fbfbfd')
  t.linhaV(10, 9, 34, '#6a6f80')
  t.linhaH(10, 54, 34, '#6a6f80')
  const barras = [8, 14, 11, 19, 16, 23]
  const picos = barras.map((alt, i) => {
    const x = 13 + i * 7
    t.ret(x, 34 - alt, 4, alt, i % 2 ? '#4f7fd1' : '#7cc8ff')
    return [x + 2, 30 - alt]
  })
  for (let i = 1; i < picos.length; i++) t.linha(...picos[i - 1], ...picos[i], '#e25a4a')
  t.ret(8, 40, 48, 2, METAL.sombra)
  t.ret(14, 39, 5, 1, CANETA[0])
  t.ret(21, 39, 5, 1, CANETA[1])
  t.contorno()
  return t
}

function quadroBranco() {
  const t = new Tela(128, 64)
  const sorte = sorteio(9)
  t.retB(4, 6, 120, 48, METAL.base)
  t.ret(6, 8, 116, 44, '#fbfbfd')
  for (let y = 14; y <= 40; y += 6) {
    let x = 12
    while (x < 70) {
      const tam = 3 + Math.floor(sorte() * 8)
      t.linhaH(x, Math.min(x + tam, 72), y, y === 14 ? CANETA[1] : '#6a6f80')
      x += tam + 3
    }
  }
  PAPEIS.forEach((cor, i) => t.retB(82 + (i % 2) * 18, 13 + Math.floor(i / 2) * 18, 14, 13, cor))
  t.ret(10, 54, 108, 2, METAL.sombra)
  t.contorno()
  return t
}

function mural() {
  const t = new Tela(64, 64)
  const sorte = sorteio(4)
  t.retB(6, 8, 52, 40, '#a8774a')
  t.ret(9, 11, 46, 34, '#d4a373')
  for (let k = 0; k < 40; k++) t.ponto(9 + Math.floor(sorte() * 46), 11 + Math.floor(sorte() * 34), '#c08f5f')
  const notas = [[12, 14, 10, 9], [26, 16, 11, 10], [41, 13, 10, 12], [15, 30, 14, 10], [36, 31, 13, 9]]
  notas.forEach(([x, y, w, h], i) => {
    t.retB(x, y, w, h, i === 3 ? BRANCO : PAPEIS[i % PAPEIS.length])
    t.linhaH(x + 2, x + w - 3, y + 4, '#00000030')
    t.ponto(x + Math.floor(w / 2), y + 1, '#e25a4a')
  })
  t.contorno()
  return t
}

function relogio() {
  const t = new Tela(32, 64)
  t.elipseB(16, 18, 11, 11, '#4a4458')
  t.elipse(16, 18, 9, 9, BRANCO)
  for (const [x, y] of [[15, 9], [15, 26], [7, 17], [24, 17]]) t.ret(x, y, 2, 2, '#6a6f80')
  t.linha(16, 18, 16, 12, CONTORNO)
  t.linha(16, 18, 21, 18, CONTORNO)
  t.ponto(16, 18, '#e25a4a')
  t.contorno()
  return t
}

function portaRetrato() {
  const t = new Tela(32, 64)
  t.retB(6, 12, 20, 26, '#b07a4a')
  ceu(t, 8, 14, 16, 22)
  t.elipse(20, 18, 2, 2, '#ffd479')
  for (let x = 8; x < 24; x++) {
    const alt = 6 + Math.round(3 * Math.sin(x / 2.2))
    t.linhaV(x, 36 - alt, 35, '#5fae6b')
  }
  t.contorno()
  return t
}

function poster() {
  const azul = tons('#3f6fc2')
  const t = new Tela(96, 160)
  t.retB(10, 8, 76, 140, azul.base)
  for (let j = 0; j < 90; j++) t.linhaH(12, 83, 10 + j, misturar(azul.sombra, azul.base, j / 89))
  t.elipse(48, 52, 20, 20, '#ffd479') // sol
  t.elipse(48, 52, 14, 14, '#ffe9a8')
  for (let x = 12; x <= 83; x++) {
    const alt = 28 + Math.round(14 * Math.abs(Math.sin((x - 12) / 14)))
    t.linhaV(x, 100 - alt, 99, azul.escuro) // montanhas
  }
  t.ret(12, 100, 72, 46, azul.base)
  t.ret(22, 110, 52, 7, BRANCO)
  t.ret(28, 122, 40, 4, azul.luz)
  t.ret(34, 130, 28, 4, azul.luz)
  for (const x of [8, 80]) t.ret(x, 6, 8, 5, '#f4f1eacc') // fita adesiva
  t.contorno()
  return t
}

export function moveisParede() {
  return {
    'furniture/blinds_large_closed_white.png': () => janela('fechada'),
    'furniture/blinds.png': () => janela('meia'),
    'furniture/window_blinds_open.png': () => janela('aberta'),
    'furniture/bookshelf_purple_tall.png': () =>
      estante({ w: 64, h: 64, x: 14, y: 4, larg: 36, alt: 57, cor: '#7b5ea7', niveis: 4, semente: 11 }),
    'furniture/bookshelf.png': () =>
      estante({ w: 128, h: 64, x: 4, y: 8, larg: 120, alt: 54, cor: '#b07a4a', niveis: 3, semente: 5 }),
    'furniture/whiteboard_stand_graph.png': quadroGrafico,
    'furniture/whiteboard.png': quadroBranco,
    'furniture/bulletin_board.png': mural,
    'furniture/clock.png': relogio,
    'furniture/picture_frame.png': portaRetrato,
    'furniture/poster_blue.png': poster,
  }
}
