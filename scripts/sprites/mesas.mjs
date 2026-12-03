// Conjunto de mesa (32x32): monitor de frente para quem olha, teclado e mouse.
// "coding" é a tela acesa com código; "up" é o monitor visto por trás.
import { Tela } from './tela.mjs'
import { sorteio } from './paleta.mjs'

const ACABAMENTO = {
  black: { corpo: '#3a3850', luz: '#57557a', sombra: '#27253a', tecla: '#5c5a80' },
  white: { corpo: '#e9e7f1', luz: '#ffffff', sombra: '#c3bfd3', tecla: '#cfcbe0' },
}
const TELA_DESLIGADA = '#1b2030'
const TELA_LIGADA = '#14202b'
const REFLEXO = '#2c3448'
const NUMERO_LINHA = '#3c5568'
const SINTAXE = ['#7ee0a1', '#7cc8ff', '#ff9ad5', '#ffd479', '#c3a6ff']

/** Cinco linhas de "código" com recuo variável e o cursor no fim. */
function codigo(t, semente) {
  const sorte = sorteio(semente)
  let recuo = 0
  let fimUltima = 7
  for (let y = 4; y <= 12; y += 2) {
    t.ponto(5, y, NUMERO_LINHA)
    let x = 7 + recuo
    const fim = Math.min(26, x + 5 + Math.floor(sorte() * 12))
    while (x < fim) {
      const tam = Math.min(2 + Math.floor(sorte() * 4), fim - x)
      t.linhaH(x, x + tam - 1, y, SINTAXE[Math.floor(sorte() * SINTAXE.length)])
      x += tam + 1
    }
    fimUltima = x
    recuo = Math.max(0, Math.min(6, recuo + (sorte() < 0.5 ? 2 : -2)))
  }
  t.ret(Math.min(fimUltima, 26), 12, 1, 2, '#ffffff')
}

function conjunto(cor, tela) {
  const a = ACABAMENTO[cor]
  const t = new Tela(32, 32)
  t.ret(6, 24, 20, 5, a.corpo) // teclado
  for (let x = 7; x <= 24; x += 2) t.ponto(x, 25, a.tecla)
  for (let x = 8; x <= 23; x += 2) t.ponto(x, 26, a.tecla)
  t.linhaH(11, 20, 27, a.tecla)
  t.elipse(28.5, 26.5, 1.6, 2.1, a.corpo) // mouse
  t.ret(14, 19, 4, 3, a.sombra) // pé
  t.ret(10, 21, 12, 2, a.corpo)
  t.ret(2, 1, 28, 18, a.corpo) // moldura
  t.linhaH(2, 29, 1, a.luz)
  t.ret(4, 3, 24, 12, tela === 'desligada' ? TELA_DESLIGADA : TELA_LIGADA)
  if (tela === 'desligada') {
    t.linha(6, 9, 11, 4, REFLEXO)
    t.linha(7, 9, 12, 4, REFLEXO)
    t.linha(13, 7, 16, 4, REFLEXO)
  } else {
    codigo(t, tela === 'codigo' ? 7 : 21)
  }
  t.ret(15, 16, 2, 1, a.luz) // logo
  t.contorno()
  return t
}

function costas(cor) {
  const a = ACABAMENTO[cor]
  const t = new Tela(32, 32)
  t.ret(10, 21, 12, 2, a.corpo)
  t.ret(13, 15, 6, 7, a.sombra)
  t.ret(3, 2, 26, 15, a.corpo)
  t.linhaH(3, 28, 2, a.luz)
  for (let y = 5; y <= 9; y += 2) t.linhaH(8, 23, y, a.sombra) // ventilação
  t.contorno()
  return t
}

export function mesas() {
  const saida = {}
  for (const cor of ['black', 'white']) {
    saida[`desks/desktop_set_${cor}_down.png`] = () => conjunto(cor, 'desligada')
    saida[`desks/desktop_set_${cor}_down_coding.png`] = () => conjunto(cor, 'codigo')
    saida[`desks/desktop_set_${cor}_down_coding-1.png`] = () => conjunto(cor, 'codigo-alt')
    saida[`desks/desktop_set_${cor}_up.png`] = () => costas(cor)
  }
  return saida
}
