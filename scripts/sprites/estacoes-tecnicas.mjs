// Estações dos departamentos técnicos (64x64; quadro 'a' parado, 'b' animando):
// Notificações, Segurança, Banco de Dados, Front-end, Back-end e Testes.
import { Tela } from './tela.mjs'
import { BRANCO, CONTORNO, tons } from './paleta.mjs'

const MADEIRA = tons('#b07a4a')
const TELA_ESCURA = '#14202b'
const VERDE = '#7ee0a1'
const VERMELHO = '#e25a4a'
const PASTAS = ['#e25a4a', '#4f7fd1', '#f2c14e', '#4caf62', '#a98bd6']

/** Notificações: a caixa de correio; animando, a bandeira sobe e um envelope sai. */
function notificacoes(q) {
  const t = new Tela(64, 64)
  const caixa = tons('#4f7fd1')
  t.ret(29, 40, 6, 22, tons('#8a5a3c').base) // poste
  t.retArredB(12, 22, 38, 20, 9, caixa.base)
  t.ret(12, 32, 38, 10, caixa.base) // fundo reto
  t.tingir(15, 22, 32, 3, caixa.luz)
  t.ret(16, 30, 14, 2, caixa.escuro) // abertura
  if (q === 'a') {
    t.ret(50, 34, 8, 2, '#6b6f80')
    t.ret(55, 32, 4, 4, VERMELHO)
  } else {
    t.ret(51, 20, 2, 16, '#6b6f80')
    t.ret(51, 18, 6, 5, VERMELHO)
    t.retB(20, 6, 18, 11, BRANCO)
    t.linha(20, 6, 29, 12, '#c9c3d6')
    t.linha(37, 6, 29, 12, '#c9c3d6')
  }
  t.contorno()
  return t
}

/** Segurança: o cofre com escudo; animando, o segredo gira e a luz fica verde. */
function seguranca(q) {
  const t = new Tela(64, 64)
  const aco = tons('#5a6070')
  t.ret(14, 58, 4, 4, aco.escuro)
  t.ret(46, 58, 4, 4, aco.escuro)
  t.retB(12, 16, 40, 42, aco.base)
  t.tingir(12, 16, 40, 2, aco.luz)
  t.retB(16, 20, 32, 34, aco.sombra, aco.escuro)
  const escudo = ['.XXXXX.', 'XXXXXXX', 'XX.X.XX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...']
  t.mapa(27, 22, escudo, { X: q === 'a' ? VERMELHO : '#4caf62' })
  t.elipseB(30, 39, 6, 6, '#c9ccd4')
  t.elipse(30, 39, 2, 2, aco.escuro)
  const ang = q === 'a' ? -Math.PI / 2 : Math.PI / 5
  t.linha(30, 39, Math.round(30 + Math.cos(ang) * 5), Math.round(39 + Math.sin(ang) * 5), VERMELHO)
  t.ret(42, 33, 3, 14, '#c9ccd4') // maçaneta
  t.elipse(44, 26, 1.6, 1.6, q === 'a' ? VERMELHO : VERDE)
  t.contorno()
  return t
}

function cilindro(t, x, y, w, h, cor) {
  const c = tons(cor)
  t.ret(x, y, w, h, c.base)
  t.elipse(x + w / 2, y + h, w / 2, 2.5, c.sombra)
  t.elipse(x + w / 2, y, w / 2, 2.5, c.luz)
  t.linhaV(x + w - 2, y + 1, y + h - 1, c.sombra)
  t.ponto(x + 3, y + Math.floor(h / 2), VERDE) // led
}

/** Banco de Dados: a pilha de discos e o arquivo; animando, a gaveta abre com as pastas. */
function banco(q) {
  const t = new Tela(64, 64)
  for (let i = 0; i < 3; i++) cilindro(t, 6, 46 - i * 12, 20, 9, '#7a8396')
  const gav = tons('#a9adb8')
  t.retB(32, 18, 24, 42, gav.base)
  for (let i = 0; i < 3; i++) {
    const y0 = 20 + i * 13
    const aberta = q === 'b' && i === 1
    if (aberta) {
      t.ret(33, y0, 22, 4, gav.escuro) // o fundo da gaveta aparece
      PASTAS.forEach((cor, k) => t.ret(34 + k * 4, y0 - 3, 3, 5, cor))
    }
    const dx = aberta ? 3 : 0
    t.retB(34 + dx, y0 + (aberta ? 3 : 0), 20, 11, gav.luz, gav.escuro)
    t.ret(42 + dx, y0 + 5 + (aberta ? 3 : 0), 4, 2, gav.escuro) // puxador
    t.ret(36 + dx, y0 + 2 + (aberta ? 3 : 0), 4, 2, BRANCO) // etiqueta
  }
  t.contorno()
  return t
}

/** Front-end: o cavalete com uma tela de site e a paleta; animando, as cores mudam. */
function frontend(q) {
  const t = new Tela(64, 64)
  const m = MADEIRA
  t.linha(20, 40, 12, 61, m.escuro)
  t.linha(21, 40, 13, 61, m.escuro)
  t.linha(44, 40, 52, 61, m.escuro)
  t.linha(43, 40, 51, 61, m.escuro)
  t.linha(32, 40, 32, 58, m.sombra)
  t.retB(10, 6, 44, 34, BRANCO)
  t.ret(12, 8, 40, 4, '#e9e7f1')
  const semaforo = [VERMELHO, '#f2c14e', '#4caf62']
  semaforo.forEach((c, i) => t.ret(14 + i * 3, 9, 2, 2, c))
  const [destaque, c1, c2, c3] = q === 'a'
    ? ['#ee7b6b', '#7cc8ff', '#ffd479', '#c3a6ff']
    : ['#7cc8ff', '#ee7b6b', '#c6f0a8', '#ffd479']
  t.ret(14, 14, 36, 9, destaque)
  t.ret(16, 17, 14, 2, BRANCO)
  const cartoes = [c1, c2, c3]
  cartoes.forEach((c, i) => t.ret(14 + i * 13, 26, 10, 10, c))
  if (q === 'b') t.mapa(40, 29, ['X..', 'XX.', 'XXX', 'X..'], { X: CONTORNO }) // cursor
  t.elipseB(48, 54, 9, 5, '#e8c48f') // paleta
  const tintas = [VERMELHO, '#4f7fd1', '#f2c14e', '#4caf62']
  tintas.forEach((c, i) => t.elipse(43 + i * 3.5, 53, 1.3, 1.3, c))
  t.contorno()
  return t
}

/** Back-end: o rack de servidores; animando, os leds piscam em outro padrão. */
function backend(q) {
  const t = new Tela(64, 64)
  const rack = tons('#2f3142')
  t.ret(18, 59, 4, 3, rack.escuro)
  t.ret(42, 59, 4, 3, rack.escuro)
  t.retB(16, 6, 32, 53, rack.base)
  t.tingir(17, 6, 30, 2, rack.luz)
  const leds = [VERDE, '#e0a83a', '#7cc8ff']
  for (let u = 0; u < 6; u++) {
    const y = 9 + u * 8
    t.ret(19, y, 26, 6, '#3d4054')
    t.linhaH(21, 31, y + 2, '#2a2c3a')
    t.linhaH(21, 31, y + 4, '#2a2c3a')
    for (let k = 0; k < 3; k++) {
      const aceso = (u + k + (q === 'a' ? 0 : 1)) % 2 === 0
      t.ret(35 + k * 3, y + 2, 2, 2, aceso ? leds[k] : '#4a4d60')
    }
  }
  t.contorno()
  return t
}

/** Testes: a bancada com a lista de testes e o besouro no pote; animando, tudo fica verde. */
function testes(q) {
  const t = new Tela(64, 64)
  const m = tons('#8a8f9e')
  t.ret(8, 46, 3, 16, m.escuro)
  t.ret(53, 46, 3, 16, m.escuro)
  t.retB(5, 41, 54, 5, m.base)
  t.linhaH(5, 58, 41, m.luz)
  t.retB(8, 12, 30, 24, '#3a3850') // monitor
  t.ret(10, 14, 26, 20, TELA_ESCURA)
  t.ret(20, 36, 6, 5, '#3a3850')
  const resultados = q === 'a' ? [true, true, false, true] : [true, true, true, true]
  resultados.forEach((ok, i) => {
    const y = 16 + i * 4
    if (ok) {
      t.ponto(12, y + 1, VERDE)
      t.ponto(13, y + 2, VERDE)
      t.ponto(14, y + 1, VERDE)
      t.ponto(15, y, VERDE)
    } else {
      t.ponto(12, y, VERMELHO)
      t.ponto(14, y, VERMELHO)
      t.ponto(13, y + 1, VERMELHO)
      t.ponto(12, y + 2, VERMELHO)
      t.ponto(14, y + 2, VERMELHO)
    }
    t.linhaH(17, 25 + ((i * 5) % 9), y + 1, '#6a7a90')
  })
  t.elipseB(23, 9, 3, 2.5, q === 'a' ? VERMELHO : VERDE) // lâmpada
  t.retArredB(43, 24, 12, 16, 3, '#bfe3f2a0') // o pote
  t.ret(42, 21, 14, 3, '#8a5a3c') // tampa
  const [bx, by] = q === 'a' ? [49, 32] : [48, 35]
  t.elipse(bx, by, 2.5, 2, '#3a3340') // o besouro (o bug)
  t.linha(bx - 3, by - 1, bx + 3, by + 1, '#3a3340')
  t.linha(bx - 3, by + 1, bx + 3, by - 1, '#3a3340')
  t.contorno()
  return t
}

const ESTACOES = {
  correio: notificacoes,
  cofre: seguranca,
  arquivo: banco,
  cavalete: frontend,
  servidor: backend,
  bancada: testes,
}

export function estacoesTecnicas() {
  const saida = {}
  for (const [objeto, desenhar] of Object.entries(ESTACOES)) {
    for (const q of ['a', 'b']) saida[`estacoes/${objeto}_${q}.png`] = () => desenhar(q)
  }
  return saida
}
