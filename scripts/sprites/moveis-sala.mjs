// Móveis de chão: a mesa de trabalho, o canto do sofá, o café e afins.
import { Tela } from './tela.mjs'
import { BRANCO, CONTORNO, misturar, sorteio, tons } from './paleta.mjs'

const MADEIRA = tons('#c68b57')
const CAMURCA = '#d9a96b'
const CAFE = '#5a3622'

/** 96x64, vista de cima em 3/4: o monitor senta no fundo do tampo e a caneca na frente. */
function mesaTrabalho() {
  const m = MADEIRA
  const t = new Tela(96, 64)
  t.ret(4, 44, 6, 18, m.escuro) // perna
  t.ret(10, 44, 52, 8, m.escuro) // painel frontal, recuado
  t.retB(62, 44, 28, 18, m.base) // gaveteiro
  t.linhaH(62, 89, 52, m.sombra)
  t.ret(73, 47, 6, 2, m.escuro)
  t.ret(73, 56, 6, 2, m.escuro)

  t.ret(1, 1, 94, 38, m.base) // tampo
  t.linhaH(1, 94, 1, m.luz)
  for (const y of [12, 25]) t.linhaH(2, 93, y, misturar(m.base, m.sombra, 0.5))
  const sorte = sorteio(3)
  for (let k = 0; k < 16; k++) {
    const x = 4 + Math.floor(sorte() * 84)
    const y = 3 + Math.floor(sorte() * 34)
    t.linhaH(x, x + 3 + Math.floor(sorte() * 6), y, misturar(m.base, m.sombra, 0.3))
  }
  t.ret(1, 39, 94, 5, m.sombra) // espessura do tampo
  t.linhaH(1, 94, 43, m.escuro)

  t.retB(8, 22, 16, 13, BRANCO) // caderno
  for (const y of [25, 28, 31]) t.linhaH(10, 21, y, '#c9c3d6')
  for (let y = 22; y <= 34; y += 2) t.ponto(8, y, '#8b84a0')
  t.linha(27, 34, 33, 28, '#4f7fd1') // caneta
  t.retB(70, 7, 8, 8, '#ffe27a') // lembrete
  t.linhaH(71, 76, 10, '#d9b84a')
  t.contorno()
  return t
}

/** `base` é a última linha da caneca — define onde ela pousa quando a cena a ancora pelo pé. */
function caneca(cor, base) {
  const c = tons(cor)
  const t = new Tela(32, 32)
  const topo = base - 7
  t.ret(12, topo, 7, 8, c.base)
  t.linhaV(18, topo, base, c.sombra)
  t.linhaH(12, 18, topo, CAFE)
  t.linhaV(20, topo + 2, topo + 5, c.base)
  t.ponto(19, topo + 2, c.base)
  t.ponto(19, topo + 5, c.base)
  t.contorno()
  return t
}

function sofa(cor) {
  const c = tons(cor)
  const t = new Tela(64, 32)
  t.ret(8, 27, 3, 4, c.escuro)
  t.ret(53, 27, 3, 4, c.escuro)
  t.retArredB(6, 3, 52, 15, 5, c.base) // encosto
  t.tingir(9, 3, 46, 2, c.luz)
  t.ret(8, 17, 48, 10, c.sombra)
  t.retArredB(8, 15, 24, 9, 2, c.base) // assentos
  t.retArredB(32, 15, 24, 9, 2, c.base)
  t.linhaH(10, 29, 15, c.luz)
  t.linhaH(34, 53, 15, c.luz)
  t.retArredB(2, 9, 8, 19, 3, c.base) // braços
  t.retArredB(54, 9, 8, 19, 3, c.base)
  t.tingir(3, 9, 6, 2, c.luz)
  t.tingir(55, 9, 6, 2, c.luz)
  t.contorno()
  return t
}

function poltrona(cor, deFrente) {
  const c = tons(cor)
  const t = new Tela(32, 32)
  t.ret(6, 27, 2, 4, c.escuro)
  t.ret(24, 27, 2, 4, c.escuro)
  if (deFrente) {
    t.retArredB(5, 3, 22, 15, 5, c.base)
    t.tingir(8, 3, 16, 2, c.luz)
    t.ret(7, 17, 18, 10, c.sombra)
    t.retArredB(7, 15, 18, 9, 2, c.base)
    t.linhaH(9, 22, 15, c.luz)
  }
  t.retArredB(2, 9, 6, 18, 3, c.base)
  t.retArredB(24, 9, 6, 18, 3, c.base)
  if (!deFrente) {
    t.retArredB(5, 4, 22, 22, 6, c.base)
    t.tingir(8, 4, 16, 2, c.luz)
    t.tingir(8, 21, 16, 4, c.sombra)
  }
  t.contorno()
  return t
}

function almofada(cor) {
  const c = tons(cor)
  const t = new Tela(32, 32)
  t.retArredB(10, 10, 12, 11, 4, c.base)
  t.tingir(12, 10, 8, 2, c.luz)
  t.tingir(12, 19, 8, 2, c.sombra)
  t.linhaH(15, 16, 15, c.sombra)
  t.contorno()
  return t
}

function mesaCentro() {
  const m = MADEIRA
  const t = new Tela(64, 32)
  t.ret(6, 25, 3, 6, m.escuro)
  t.ret(55, 25, 3, 6, m.escuro)
  t.ret(3, 8, 58, 14, m.base)
  t.linhaH(3, 60, 8, m.luz)
  t.ret(3, 22, 58, 3, m.sombra)
  t.retB(9, 11, 12, 8, '#5b8fd8') // revista
  t.linhaH(11, 18, 13, BRANCO)
  t.linhaH(11, 16, 15, BRANCO)
  t.contorno()
  return t
}

function balcaoPreto() {
  const c = tons('#3b3a4c')
  const t = new Tela(64, 32)
  t.ret(4, 28, 3, 3, c.escuro)
  t.ret(57, 28, 3, 3, c.escuro)
  t.ret(2, 4, 60, 10, c.base)
  t.linhaH(2, 61, 4, c.luz)
  t.ret(2, 14, 60, 14, c.sombra)
  for (const x of [22, 42]) t.linhaV(x, 15, 27, c.escuro)
  for (const x of [19, 25, 39, 45]) t.ret(x, 19, 1, 4, c.luz)
  t.contorno()
  return t
}

/** A cena ancora a cafeteira 5 px abaixo do pé do balcão: o desenho fica no alto do quadro. */
function cafeteira() {
  const c = tons('#43425a')
  const t = new Tela(32, 64)
  t.ret(7, 32, 18, 3, c.sombra)
  t.ret(18, 14, 7, 18, c.base)
  t.linhaV(24, 14, 31, c.sombra)
  t.ret(8, 11, 17, 6, c.base)
  t.linhaH(8, 24, 11, c.luz)
  t.ret(10, 17, 6, 1, c.escuro)
  t.ret(9, 21, 8, 11, '#bfe3f2a0') // jarra de vidro
  t.ret(9, 26, 8, 6, CAFE)
  t.linhaH(9, 16, 21, '#e8f6fc')
  t.ret(10, 22, 1, 3, '#ffffff80')
  t.ponto(21, 20, '#ff5a5a')
  t.contorno()
  return t
}

function bebedouro() {
  const corpo = tons('#e9ebf0')
  const agua = tons('#7cc4ee')
  const t = new Tela(32, 64)
  t.retArredB(7, 21, 18, 40, 2, corpo.base)
  t.tingir(22, 22, 2, 38, corpo.sombra)
  t.ret(10, 27, 12, 10, corpo.sombra)
  t.ret(12, 28, 2, 3, '#4a90e2')
  t.ret(18, 28, 2, 3, '#e25a4a')
  t.ret(10, 35, 12, 2, '#9aa0ae')
  t.linhaH(9, 21, 44, corpo.sombra)
  t.ret(14, 47, 4, 1, corpo.sombra)
  t.ret(13, 18, 6, 3, agua.sombra) // gargalo
  t.retArredB(9, 3, 14, 16, 4, agua.base) // galão
  t.tingir(11, 4, 3, 13, agua.luz)
  t.linhaH(10, 21, 8, agua.sombra)
  t.linhaH(10, 21, 13, agua.sombra)
  t.contorno()
  return t
}

function bau() {
  const m = tons('#9a5e34')
  const ouro = tons('#f2c14e')
  const t = new Tela(32, 64)
  t.retArredB(4, 37, 24, 12, 4, m.base) // tampa
  t.tingir(7, 37, 18, 2, m.luz)
  t.retB(4, 46, 24, 14, m.sombra)
  for (const x of [7, 23]) t.tingir(x, 37, 2, 23, ouro.base)
  t.retB(14, 43, 4, 5, ouro.base) // fechadura
  t.ponto(15, 45, CONTORNO)
  t.ponto(16, 45, CONTORNO)
  t.contorno()
  return t
}

function mochila(cor) {
  const c = tons(cor)
  const t = new Tela(32, 32)
  t.linhaH(14, 17, 5, c.escuro)
  t.linhaV(14, 5, 7, c.escuro)
  t.linhaV(17, 5, 7, c.escuro)
  t.retArredB(9, 8, 14, 19, 5, c.base)
  t.tingir(11, 8, 10, 2, c.luz)
  t.retArredB(11, 17, 10, 8, 3, c.sombra)
  t.linhaH(13, 18, 19, c.escuro)
  t.contorno()
  return t
}

function luminaria() {
  const c = tons('#e8c48f')
  const t = new Tela(32, 64)
  t.elipseB(16, 60, 6, 2, '#5a5468')
  t.ret(15, 18, 2, 41, '#6b6680')
  for (let r = 0; r <= 12; r++) {
    const m = 5 + Math.floor(r / 3)
    t.linhaH(16 - m, 15 + m, 6 + r, r < 2 ? c.luz : c.base)
  }
  t.linhaH(7, 24, 18, c.sombra)
  t.contorno()
  return t
}

function lanterna() {
  const m = tons('#4a4458')
  const t = new Tela(32, 64)
  t.elipse(16, 42, 13, 15, '#ffd76a22') // brilho
  t.linhaH(14, 17, 25, m.base)
  t.ponto(13, 26, m.base)
  t.ponto(18, 26, m.base)
  t.ret(10, 28, 12, 3, m.base)
  t.ret(11, 31, 10, 20, '#ffd76a')
  t.ret(11, 31, 3, 20, '#fff2b8')
  t.linhaV(16, 31, 50, m.base)
  t.ret(9, 51, 14, 4, m.base)
  t.linhaH(9, 22, 51, m.luz)
  t.contorno()
  return t
}

export function moveisSala() {
  return {
    'furniture/desk_wood.png': mesaTrabalho,
    'furniture/coffee_mug.png': () => caneca(BRANCO, 29),
    'furniture/coffee_mug_blue.png': () => caneca('#5b8fd8', 23),
    'furniture/couch_tan_down.png': () => sofa(CAMURCA),
    'furniture/couch.png': () => sofa('#7d8fb3'),
    'furniture/armchair_tan_down.png': () => poltrona(CAMURCA, true),
    'furniture/armchair_tan.png': () => poltrona(CAMURCA, false),
    'furniture/cushion_blue.png': () => almofada('#5b8fd8'),
    'furniture/cushion_tan.png': () => almofada('#e9c48f'),
    'furniture/coffee_table.png': mesaCentro,
    'furniture/coffeetable_black_horizontal.png': balcaoPreto,
    'furniture/coffeepot_right.png': cafeteira,
    'furniture/water_cooler_better.png': bebedouro,
    'furniture/treasurechest_closed_gold.png': bau,
    'furniture/backpack_blue.png': () => mochila('#4f7fd1'),
    'furniture/backpack_red.png': () => mochila('#e25a4a'),
    'furniture/lamp_tan.png': luminaria,
    'furniture/lantern.png': lanterna,
  }
}
