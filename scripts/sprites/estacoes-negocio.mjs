// Estações dos departamentos de negócio (64x64; quadro 'a' parado, 'b' animando):
// Consulta, Motor, Cadastros, Suprimentos, PCP, Análises e Integrações.
import { Tela } from './tela.mjs'
import { BRANCO, tons } from './paleta.mjs'

const METAL = tons('#9aa0ae')
const MADEIRA = tons('#b07a4a')
const TELA_ESCURA = '#14202b'
const VERDE = '#7ee0a1'
const VERMELHO = '#e25a4a'
const AMARELO = '#ffe27a'
const CABO = '#6b4a2f'

/** Haste e base oval de um totem. */
function totem(t, x, topo, base) {
  t.ret(x - 2, topo, 4, base - topo - 2, METAL.sombra)
  t.elipseB(x, base - 1, 9, 2.5, METAL.base)
}

/** Consulta: totem de busca com a barra de pesquisa; a lupa grande passa pelos resultados. */
function consulta(q) {
  const t = new Tela(64, 64)
  totem(t, 30, 40, 62)
  t.retB(12, 12, 38, 28, METAL.base)
  t.ret(14, 14, 34, 24, '#fbfbfd')
  t.retB(17, 17, 28, 4, BRANCO, '#c3bfd3')
  t.ponto(42, 18, '#6a6f80')
  t.ponto(43, 19, '#6a6f80')
  const resultados = [[26, 22], [30, 18], [34, 24]]
  resultados.forEach(([y, w], i) => {
    if (q === 'b' && i === 1) t.ret(16, y - 1, 30, 3, AMARELO)
    t.linhaH(17, 17 + w, y, i === 0 ? '#4f7fd1' : '#6a6f80')
  })
  const [lx, ly] = q === 'a' ? [47, 44] : [37, 29]
  t.linha(lx + 4, ly + 4, lx + 9, ly + 10, CABO)
  t.linha(lx + 5, ly + 4, lx + 10, ly + 10, CABO)
  t.elipseB(lx, ly, 6, 6, '#bfe3f2b0', '#3b3346')
  t.ponto(lx - 2, ly - 3, '#ffffff')
  t.contorno()
  return t
}

function engrenagem(t, cx, cy, r, dentes, fase, cor) {
  const c = tons(cor)
  for (let k = 0; k < dentes; k++) {
    const a = fase + (k / dentes) * Math.PI * 2
    t.elipse(cx + Math.cos(a) * (r + 1), cy + Math.sin(a) * (r + 1), 1.8, 1.8, c.base)
  }
  t.elipse(cx, cy, r, r, c.base)
  t.elipse(cx - 1, cy - 1, r * 0.55, r * 0.55, c.luz)
  t.elipse(cx, cy, r * 0.3, r * 0.3, c.escuro)
}

/** Motor do site: a máquina de engrenagens, com chaminé, mostrador e luz de funcionando. */
function motor(q) {
  const t = new Tela(64, 64)
  const corpo = tons('#6b6f80')
  t.ret(43, 10, 6, 18, corpo.sombra) // chaminé
  t.retArredB(8, 24, 48, 36, 3, corpo.base)
  t.tingir(11, 24, 42, 3, corpo.luz)
  const fase = q === 'a' ? 0 : Math.PI / 10
  engrenagem(t, 24, 42, 9, 10, fase, '#e0a83a')
  engrenagem(t, 41, 37, 6, 8, 0.2 - fase * 1.6, '#c9ccd4')
  t.ret(36, 50, 14, 6, corpo.escuro) // mostrador
  t.ret(37, 51, q === 'a' ? 5 : 11, 4, q === 'a' ? '#e0a83a' : VERDE)
  t.elipse(49, 29, 2, 2, q === 'a' ? VERMELHO : VERDE)
  t.contorno()
  if (q === 'b') {
    t.elipse(46, 7, 4, 3, '#ffffff9a') // vapor, sem contorno
    t.elipse(50, 3, 3, 2.5, '#ffffff80')
  }
  return t
}

/** Cadastros: a pilha de fichas e o carimbo; animando, ele desce e a ficha é aprovada. */
function cadastros(q) {
  const t = new Tela(64, 64)
  t.ret(10, 48, 3, 14, MADEIRA.escuro)
  t.ret(51, 48, 3, 14, MADEIRA.escuro)
  t.retB(6, 42, 52, 6, MADEIRA.base)
  t.linhaH(6, 57, 42, MADEIRA.luz)
  const pilha = [[2, 2], [1, 1], [0, 0]]
  for (const [dx, dy] of pilha) t.retB(10 + dx, 27 + dy, 22, 13, BRANCO, '#c9c3d6')
  for (const y of [30, 33, 36]) t.linhaH(13, 28, y, '#c9c3d6')
  t.retB(37, 36, 16, 5, BRANCO, '#c9c3d6') // a ficha do carimbo
  if (q === 'b') {
    t.ret(39, 37, 12, 3, '#e25a4a90')
    t.linha(14, 34, 17, 37, '#4caf62')
    t.linha(17, 37, 24, 29, '#4caf62')
    t.linha(18, 37, 25, 29, '#4caf62')
  }
  const y = q === 'a' ? 12 : 19
  t.elipseB(45, y, 4, 3.5, '#8a5a3c')
  t.ret(43, y + 3, 5, 6, CABO)
  t.retB(39, y + 9, 13, 4, '#a98bd6')
  t.ret(39, y + 13, 13, 2, VERMELHO)
  t.contorno()
  return t
}

function caixa(t, x, y, w, h) {
  const c = tons('#c8a06a')
  t.retB(x, y, w, h, c.base)
  t.tingir(x, y, w, 2, c.luz)
  t.linhaV(x + Math.floor(w / 2), y, y + h - 1, c.sombra) // fita
  t.retB(x + 2, y + h - 6, 6, 4, BRANCO, c.escuro) // etiqueta
}

/** Suprimentos: caixas no pallet; animando, a de cima sobe e a seta verde aparece. */
function suprimentos(q) {
  const t = new Tela(64, 64)
  const pallet = tons('#9a7048')
  t.ret(8, 58, 48, 4, pallet.base)
  for (const x of [8, 30, 52]) t.ret(x, 58, 4, 4, pallet.escuro)
  caixa(t, 9, 40, 22, 18)
  caixa(t, 33, 40, 22, 18)
  caixa(t, 20, q === 'b' ? 18 : 23, 22, 16)
  if (q === 'b') t.mapa(50, 8, ['..X..', '.XXX.', 'X.X.X', '..X..', '..X..'], { X: '#4caf62' })
  t.contorno()
  return t
}

/** PCP e Ordens: o quadro kanban; animando, um cartão pula para "feito". */
function pcp(q) {
  const t = new Tela(64, 64)
  t.linha(16, 44, 12, 61, METAL.sombra)
  t.linha(48, 44, 52, 61, METAL.sombra)
  t.linhaH(14, 50, 54, METAL.base)
  t.retB(6, 8, 52, 36, BRANCO, METAL.escuro)
  for (const x of [23, 40]) t.linhaV(x, 9, 42, '#d6d3e0')
  const cabecalhos = [VERMELHO, '#f2c14e', '#4caf62']
  cabecalhos.forEach((cor, i) => t.ret(8 + i * 17, 10, 14, 2, cor))
  const cartoes = q === 'a' ? [2, 2, 1] : [2, 1, 2]
  const cores = ['#a0e0f0', AMARELO, '#f8b4c8', '#c6f0a8']
  cartoes.forEach((n, i) => {
    for (let k = 0; k < n; k++) t.retB(9 + i * 17, 15 + k * 8, 12, 5, cores[(i + k) % cores.length], '#9a8fae')
  })
  t.contorno()
  return t
}

/** Análises: monitor com pizza e barras; animando, a pizza gira e as barras mudam. */
function analises(q) {
  const t = new Tela(64, 64)
  totem(t, 32, 42, 62)
  t.retB(8, 10, 48, 32, '#3a3850')
  t.ret(10, 12, 44, 28, TELA_ESCURA)
  const giro = q === 'a' ? 0 : 0.9
  const fatias = [['#e889b5', 0.45], ['#7cc8ff', 0.3], ['#ffd479', 0.25]]
  for (let y = 16; y <= 36; y++) {
    for (let x = 13; x <= 33; x++) {
      const dx = x + 0.5 - 23
      const dy = y + 0.5 - 26
      if (dx * dx + dy * dy > 90) continue
      let a = (Math.atan2(dy, dx) + giro) / (Math.PI * 2)
      a -= Math.floor(a)
      let acum = 0
      for (const [cor, parte] of fatias) {
        acum += parte
        if (a <= acum) {
          t.ponto(x, y, cor)
          break
        }
      }
    }
  }
  const barras = q === 'a' ? [8, 14, 11] : [12, 9, 18]
  const coresBarras = [VERDE, '#7cc8ff', '#ff9ad5']
  barras.forEach((h, i) => t.ret(38 + i * 5, 36 - h, 3, h, coresBarras[i]))
  t.contorno()
  return t
}

/** Integrações TOTVS: a antena parabólica; animando, as ondas de sinal saem dela. */
function integracoes(q) {
  const t = new Tela(64, 64)
  const base = tons('#7a8396')
  t.retB(18, 48, 28, 12, base.base)
  t.tingir(18, 48, 28, 2, base.luz)
  t.elipse(40, 54, 1.6, 1.6, q === 'a' ? '#e0a83a' : VERDE)
  t.ret(30, 30, 4, 18, METAL.sombra)
  t.elipseB(28, 24, 14, 9, '#e9ebf0')
  t.elipse(29, 24, 9, 6, '#c3bfd3')
  t.linha(29, 24, 40, 13, '#6a6f80')
  t.elipseB(41, 12, 2, 2, VERMELHO)
  t.contorno()
  if (q === 'b') {
    // As ondas ficam sem contorno, finas.
    for (const r of [5, 9, 13]) {
      for (let k = 0; k <= 14; k++) {
        const a = -Math.PI / 3 + (k / 14) * (Math.PI / 2.4)
        t.ponto(41 + Math.cos(a) * r, 12 + Math.sin(a) * r, '#5fb3c2')
      }
    }
  }
  return t
}

const ESTACOES = {
  lupa: consulta,
  engrenagem: motor,
  carimbo: cadastros,
  caixas: suprimentos,
  kanban: pcp,
  grafico: analises,
  antena: integracoes,
}

export function estacoesNegocio() {
  const saida = {}
  for (const [objeto, desenhar] of Object.entries(ESTACOES)) {
    for (const q of ['a', 'b']) saida[`estacoes/${objeto}_${q}.png`] = () => desenhar(q)
  }
  return saida
}
