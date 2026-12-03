// Bustos dos personagens (48x54): cabeça grande e ombros, de frente para quem olha.
// A cena alterna talk e blink na animação; wave é o aceno, carregado mas pouco usado.
import { Tela } from './tela.mjs'
import { BRANCO, tons } from './paleta.mjs'

const LARG = 48
const ALT = 54
/** Corpo inteiro, para quando o especialista anda pela sala. */
const ALT_CORPO_INTEIRO = 78
/** Eixo de simetria do rosto: a fronteira entre as colunas 23 e 24. */
const CX = 24
const CABECA = { cy: 19, rx: 12.5, ry: 12 }
const CAPA = { cy: 17, rx: 13.5, ry: 11.5 }

const OLHO = '#2a2230'
const BOCA = '#6e2a35'
const LINGUA = '#e07a80'
const BOCHECHA = '#f28a8a70'
const ARMACAO = '#3b3346'
const GRAVATA = '#c84a4a'
const ELASTICO = '#f2c14e'
const CALCA = tons('#3d4a6b')
const SAPATO = '#2a2230'
const LENCO = '#e25a4a'

const PELES = {
  clara: '#f7d6bc', media: '#e8b48c', morena: '#c98a5e', escura: '#8d5a3b', retinta: '#6b4029',
}
const CABELOS = {
  castanho: '#6b4428', castanhoClaro: '#9a6a3f', preto: '#3a3340', ruivo: '#c8602e',
}

/** A cena dá Male1 ao Orquestrador, Female1 ao Arquiteto, Male2 ao Dev e Female2 ao QA. */
export const PERSONAGENS = {
  Male1: { pele: 'clara', cabelo: 'castanho', estilo: 'curto', roupa: '#4f7fd1', gola: 'camisa' },
  Male2: { pele: 'morena', cabelo: 'preto', estilo: 'espetado', roupa: '#4caf7a', gola: 'moletom' },
  Male3: { pele: 'escura', cabelo: 'preto', estilo: 'raspado', barba: true, roupa: '#e0a83a', gola: 'redonda' },
  Male4: { pele: 'media', cabelo: 'ruivo', estilo: 'topete', oculos: true, roupa: '#f1ede4', gola: 'gravata' },
  Female1: { pele: 'clara', cabelo: 'castanhoClaro', estilo: 'longo', cilios: true, roupa: '#ee7b6b', gola: 'v' },
  Female2: { pele: 'media', cabelo: 'preto', estilo: 'franja', cilios: true, roupa: '#3fa7a3', gola: 'redonda' },
  Female3: { pele: 'retinta', cabelo: 'preto', estilo: 'cacheado', cilios: true, roupa: '#f2c14e', gola: 'jaqueta' },
  Female4: { pele: 'clara', cabelo: 'ruivo', estilo: 'rabo', cilios: true, roupa: '#a98bd6', gola: 'redonda' },
  Female5: { pele: 'morena', cabelo: 'castanho', estilo: 'coque', cilios: true, oculos: true, roupa: '#6fbf73', gola: 'camisa' },
  Female6: { pele: 'escura', cabelo: 'preto', estilo: 'trancas', cilios: true, roupa: '#e889b5', gola: 'v' },
  // O CEO do sofá: cabelo preto, óculos, terno azul-marinho e gravata.
  Ceo: { pele: 'clara', cabelo: 'preto', estilo: 'topete', oculos: true, roupa: '#1f2a4a', gola: 'terno' },
}

const distEixo = (x) => Math.abs(x + 0.5 - CX)

function naCabeca(x, y) {
  const dx = (x + 0.5 - CX) / CABECA.rx
  const dy = (y + 0.5 - CABECA.cy) / CABECA.ry
  return dx * dx + dy * dy <= 1
}

/** Primeira linha do cabelo em cada coluna: o arco de cima da cabeça. */
function topoCapa(x) {
  const d = distEixo(x) / CAPA.rx
  return d >= 1 ? null : Math.ceil(CAPA.cy - CAPA.ry * Math.sqrt(1 - d * d) - 0.5)
}

/** Última linha do cabelo em cada coluna, por penteado; `a` é a distância ao eixo. */
const FRANJAS = {
  curto: (x, a) => (a <= 9 ? 14 + (x % 3 === 1 ? 1 : 0) : a <= 11 ? 17 : 21),
  espetado: (x, a) => (a <= 9 ? 14 + (x % 2) : a <= 11 ? 17 : 20),
  raspado: (x, a) => (a <= 10 ? 11 : 17),
  topete: (x, a) => (a <= 11 ? 12 + Math.max(0, Math.round((22 - x) / 2.5)) : 20),
  longo: (x, a) => (a <= 1 ? 9 : a <= 10.5 ? 10 + Math.round(a * 0.6) : 42),
  franja: (x, a) => (a <= 10.5 ? 15 : 30),
  rabo: (x, a) => (a <= 11 ? 13 + (x < CX ? 2 : 0) - (x % 4 === 0 ? 1 : 0) : 21),
  coque: (x, a) => (a <= 10 ? 11 + (a > 7 ? 2 : 0) : 20),
  cacheado: (x, a) => (a <= 10 ? 12 + (x % 2) : 22),
  trancas: (x, a) => (a <= 1 ? 9 : a <= 10.5 ? 10 + Math.round(a * 0.5) : 26),
}

/** O que fica atrás do corpo: cabelo comprido, coque, rabo de cavalo, cachos. */
function cabeloAtras(t, estilo, c) {
  if (estilo === 'longo') t.retArred(10, 12, 28, 32, 6, c.sombra)
  if (estilo === 'franja' || estilo === 'trancas') t.retArred(11, 12, 26, 20, 5, c.sombra)
  if (estilo === 'coque') t.elipseB(CX, 6, 6, 4.5, c.base)
  if (estilo === 'rabo') {
    t.elipseB(40, 24, 4, 8, c.base)
    t.elipseB(41, 34, 3, 6, c.sombra)
  }
  if (estilo === 'cacheado') {
    t.elipse(CX, 18, 16, 14, c.base)
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2
      t.elipse(CX + Math.cos(ang) * 15, 18 + Math.sin(ang) * 13, 3, 3, k % 2 ? c.base : c.sombra)
    }
  }
}

function colarinho(t, pele) {
  const c = tons(BRANCO)
  for (let r = 0; r < 4; r++) {
    const cor = r === 3 ? c.sombra : c.base
    t.linhaH(CX - 6 + r, CX - 1, 36 + r, cor)
    t.linhaH(CX, CX + 5 - r, 36 + r, cor)
  }
  if (pele) t.ret(CX - 1, 36, 2, 2, pele.sombra)
}

const GOLAS = {
  redonda(t, roupa, pele) {
    t.elipse(CX, 36, 6, 3, roupa.sombra, { y0: 36 })
    t.elipse(CX, 36, 4, 2, pele.sombra, { y0: 36 })
  },
  v(t, roupa, pele) {
    for (let r = 0; r <= 5; r++) {
      const m = 5 - r
      t.linhaH(CX - m, CX + m - 1, 36 + r, pele.sombra)
      t.ponto(CX - m - 1, 36 + r, roupa.sombra)
      t.ponto(CX + m, 36 + r, roupa.sombra)
    }
  },
  camisa(t, roupa, pele) {
    colarinho(t, pele)
    t.linhaV(CX - 1, 40, 53, roupa.sombra)
    for (const y of [42, 46, 50]) t.ponto(CX, y, roupa.luz)
  },
  gravata(t) {
    colarinho(t, null)
    const g = tons(GRAVATA)
    t.ret(CX - 2, 37, 4, 2, g.sombra)
    for (let y = 39; y <= 49; y++) {
      t.linhaH(CX - 2, CX + 1, y, g.base)
      t.ponto(CX + 1, y, g.sombra)
    }
    t.linhaH(CX - 1, CX, 50, g.base)
  },
  moletom(t, roupa, pele) {
    t.elipse(CX, 37, 9, 3.5, roupa.escuro, { y0: 35 })
    t.elipse(CX, 36.5, 5, 2.2, pele.sombra, { y0: 36 })
    t.linhaV(CX - 3, 39, 45, BRANCO)
    t.linhaV(CX + 2, 39, 45, BRANCO)
    t.linhaH(16, 31, 47, roupa.sombra)
    t.linhaV(16, 47, 53, roupa.sombra)
    t.linhaV(31, 47, 53, roupa.sombra)
  },
  terno(t, roupa) {
    // Camisa branca em V, a gravata por cima e as lapelas do paletó.
    for (let r = 0; r < 8; r++) {
      const m = 6 - Math.floor(r * 0.8)
      if (m > 0) t.linhaH(CX - m, CX + m - 1, 36 + r, BRANCO)
    }
    GOLAS.gravata(t)
    t.linha(CX - 7, 36, CX - 2, 45, roupa.escuro)
    t.linha(CX + 6, 36, CX + 1, 45, roupa.escuro)
    t.ret(31, 44, 3, 2, LENCO) // lenço no bolso
  },
  jaqueta(t, roupa, pele) {
    t.ret(CX - 5, 36, 10, 18, BRANCO)
    t.elipse(CX, 36, 3.5, 2, pele.sombra, { y0: 36 })
    for (let r = 0; r < 4; r++) {
      t.linhaH(CX - 5, CX - 2 - r, 36 + r, roupa.base)
      t.linhaH(CX + 1 + r, CX + 4, 36 + r, roupa.base)
    }
    t.linhaV(CX - 6, 36, 53, roupa.escuro)
    t.linhaV(CX + 5, 36, 53, roupa.escuro)
  },
}

function corpo(t, gola, roupa, pele) {
  t.retArredB(7, 36, 34, 22, 8, roupa.base)
  t.tingir(12, 36, 24, 2, roupa.luz)
  t.tingir(7, 46, 3, 8, roupa.sombra)
  t.tingir(38, 46, 3, 8, roupa.sombra)
  t.linhaV(13, 45, 53, roupa.sombra)
  t.linhaV(34, 45, 53, roupa.sombra)
  t.ret(20, 28, 8, 9, pele.sombra) // pescoço
  GOLAS[gola](t, roupa, pele)
}

/** Quadril e pernas do corpo inteiro; a cada passo uma perna vai à frente (mais comprida). */
function pernas(t, esquerdaNaFrente) {
  t.ret(11, 52, 26, 10, CALCA.base) // quadril, meio escondido pelo tronco
  const perna = (x, naFrente) => {
    const fim = naFrente ? 75 : 72
    t.ret(x, 60, 9, fim - 62, CALCA.base)
    t.linhaV(x + 8, 60, fim - 3, CALCA.sombra)
    t.ret(x - (naFrente ? 1 : 0), fim - 2, 11, 3, SAPATO)
  }
  perna(13, esquerdaNaFrente)
  perna(26, !esquerdaNaFrente)
}

/** Pose de pensar: o antebraço sobe e a mão apoia o queixo. */
function maoNoQueixo(t, roupa, pele) {
  t.retArredB(30, 33, 7, 14, 3, roupa.base)
  t.tingir(34, 34, 2, 12, roupa.sombra)
  t.elipseB(29, 30, 3.5, 3, pele.base)
  t.ponto(27, 29, pele.sombra)
}

function cabeca(t, pele) {
  t.elipseB(10.5, 21, 2.2, 2.6, pele.base)
  t.elipseB(37.5, 21, 2.2, 2.6, pele.base)
  t.elipseB(CX, CABECA.cy, CABECA.rx, CABECA.ry, pele.base)
}

function barba(t, c) {
  for (let y = 18; y <= 31; y++) {
    for (let x = 0; x < LARG; x++) {
      if (!naCabeca(x, y)) continue
      const a = distEixo(x)
      const costeleta = a >= 10.5 && y >= 19
      const queixo = y >= 25 && !(y >= 26 && y <= 27 && a <= 2.5)
      if (costeleta || queixo) t.ponto(x, y, c.base)
    }
  }
}

function cabelo(t, p, c, pele) {
  const franja = FRANJAS[p.estilo]
  if (p.estilo === 'espetado') {
    for (const sx of [12, 16, 20, 24, 28, 32, 35]) {
      t.mapa(sx - 2, topoCapa(sx) - 3, ['..X..', '.XXX.', 'XXXXX'], { X: c.base })
    }
  }
  for (let x = 0; x < LARG; x++) {
    const topo = topoCapa(x)
    if (topo === null) continue
    const fundo = franja(x, distEixo(x))
    for (let y = topo; y <= fundo; y++) t.ponto(x, y, y === fundo ? c.escuro : c.base)
    // A sombra que o cabelo deixa na testa.
    if (naCabeca(x, fundo + 1)) t.ponto(x, fundo + 1, pele.sombra)
  }
  if (p.estilo !== 'raspado') {
    for (let x = CX - 9; x <= CX - 4; x++) t.ponto(x, topoCapa(x) + 2, c.luz)
  }
}

function trancas(t, c) {
  for (const x of [12, 36]) {
    for (let k = 0; k < 6; k++) t.elipseB(x, 29 + k * 4, 2.6, 2.4, k % 2 ? c.sombra : c.base, c.escuro)
    t.ret(x - 1, 52, 3, 2, ELASTICO)
  }
}

function rosto(t, p, pose, pele, c) {
  const franja = FRANJAS[p.estilo]
  for (const [x0, x1] of [[16, 19], [28, 31]]) {
    for (let x = x0; x <= x1; x++) if (franja(x, distEixo(x)) < 17) t.ponto(x, 17, c.escuro)
  }

  if (pose === 'blink') {
    t.linhaH(16, 19, 22, OLHO)
    t.linhaH(28, 31, 22, OLHO)
  } else {
    for (const x of [17, 29]) {
      t.ret(x, 20, 2, 3, OLHO)
      t.ponto(x, 20, '#ffffff')
    }
    if (p.cilios) {
      t.ponto(16, 20, OLHO)
      t.ponto(31, 20, OLHO)
    }
  }

  t.ponto(24, 24, pele.sombra) // nariz
  if (!p.barba) {
    t.linhaH(15, 16, 25, BOCHECHA)
    t.linhaH(31, 32, 25, BOCHECHA)
  }

  t.ponto(22, 26, BOCA)
  t.ponto(25, 26, BOCA)
  t.linhaH(23, 24, 27, BOCA)
  // Boca aberta só falando ou acenando; andando, pensando ou na pausa da fala, sorri.
  if (pose === 'talk' || pose.startsWith('wave')) t.linhaH(23, 24, 26, LINGUA)

  if (p.oculos) {
    for (const x0 of [15, 27]) {
      t.linhaH(x0, x0 + 5, 19, ARMACAO)
      t.linhaH(x0, x0 + 5, 23, ARMACAO)
      t.linhaV(x0, 19, 23, ARMACAO)
      t.linhaV(x0 + 5, 19, 23, ARMACAO)
    }
    t.linhaH(21, 26, 20, ARMACAO)
  }
}

function aceno(t, pose, roupa, pele) {
  const d = pose === 'wave2' ? 1 : 0
  t.retArredB(36 + d, 27, 7, 16, 3, roupa.base)
  t.tingir(40 + d, 28, 2, 14, roupa.sombra)
  t.elipseB(40 + d * 2, 21, 3.5, 4.5, pele.base)
  t.ponto(37 + d * 2, 23, pele.sombra)
}

export function desenharAvatar(nome, pose) {
  const p = PERSONAGENS[nome]
  if (!p) throw new Error(`personagem sem desenho: ${nome}`)
  const pele = tons(PELES[p.pele])
  const c = tons(CABELOS[p.cabelo])
  const roupa = tons(p.roupa)
  const andando = pose.startsWith('walk')
  const t = new Tela(LARG, andando ? ALT_CORPO_INTEIRO : ALT)

  cabeloAtras(t, p.estilo, c)
  if (andando) pernas(t, pose === 'walk1')
  corpo(t, p.gola, roupa, pele)
  cabeca(t, pele)
  if (p.barba) barba(t, c)
  cabelo(t, p, c, pele)
  if (p.estilo === 'trancas') trancas(t, c)
  rosto(t, p, pose, pele, c)
  if (pose.startsWith('wave')) aceno(t, pose, roupa, pele)
  if (pose === 'think') maoNoQueixo(t, roupa, pele)
  t.contorno()
  return t
}
