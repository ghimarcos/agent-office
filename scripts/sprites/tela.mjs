// Tela de pixel art: as poucas primitivas que os sprites usam, e a saída em PNG.
import { codificarPng } from './png.mjs'
import { CONTORNO } from './paleta.mjs'

const cacheCores = new Map()

/** '#rrggbb' ou '#rrggbbaa' → [r, g, b, a]. */
function rgba(hex) {
  let c = cacheCores.get(hex)
  if (!c) {
    const h = hex.slice(1)
    c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
    c.push(h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255)
    cacheCores.set(hex, c)
  }
  return c
}

export class Tela {
  constructor(largura, altura) {
    this.w = largura
    this.h = altura
    this.px = Buffer.alloc(largura * altura * 4)
  }

  dentro(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h
  }

  alfa(x, y) {
    return this.dentro(x, y) ? this.px[(y * this.w + x) * 4 + 3] : 0
  }

  /** Pinta um pixel. Cor translúcida se mistura com o que já está ali. */
  ponto(x, y, cor) {
    x = Math.floor(x)
    y = Math.floor(y)
    if (!cor || !this.dentro(x, y)) return
    const [r, g, b, a] = rgba(cor)
    if (a === 0) return
    const p = this.px
    const i = (y * this.w + x) * 4
    if (a === 255) {
      p[i] = r
      p[i + 1] = g
      p[i + 2] = b
      p[i + 3] = 255
      return
    }
    const sa = a / 255
    const da = p[i + 3] / 255
    const oa = sa + da * (1 - sa)
    ;[r, g, b].forEach((v, k) => { p[i + k] = Math.round((v * sa + p[i + k] * da * (1 - sa)) / oa) })
    p[i + 3] = Math.round(oa * 255)
  }

  ret(x, y, w, h, cor) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.ponto(i, j, cor)
  }

  /** Retângulo com 1 px de borda por fora. */
  retB(x, y, w, h, cor, borda = CONTORNO) {
    this.ret(x - 1, y - 1, w + 2, h + 2, borda)
    this.ret(x, y, w, h, cor)
  }

  /** Só pinta onde já há desenho: serve para sombrear por dentro de uma forma. */
  tingir(x, y, w, h, cor) {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) if (this.alfa(i, j) > 0) this.ponto(i, j, cor)
    }
  }

  linhaH(x0, x1, y, cor) {
    for (let x = x0; x <= x1; x++) this.ponto(x, y, cor)
  }

  linhaV(x, y0, y1, cor) {
    for (let y = y0; y <= y1; y++) this.ponto(x, y, cor)
  }

  /** Bresenham; as pontas precisam ser inteiras. */
  linha(x0, y0, x1, y1, cor) {
    const dx = Math.abs(x1 - x0)
    const dy = -Math.abs(y1 - y0)
    const sx = x0 < x1 ? 1 : -1
    const sy = y0 < y1 ? 1 : -1
    let erro = dx + dy
    for (;;) {
      this.ponto(x0, y0, cor)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * erro
      if (e2 >= dy) { erro += dy; x0 += sx }
      if (e2 <= dx) { erro += dx; y0 += sy }
    }
  }

  /** Elipse cheia pelo centro de cada pixel; `corte` limita as linhas e colunas pintadas. */
  elipse(cx, cy, rx, ry, cor, corte = {}) {
    const { x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity } = corte
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      if (y < y0 || y > y1) continue
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (x < x0 || x > x1) continue
        const dx = (x + 0.5 - cx) / rx
        const dy = (y + 0.5 - cy) / ry
        if (dx * dx + dy * dy <= 1) this.ponto(x, y, cor)
      }
    }
  }

  elipseB(cx, cy, rx, ry, cor, borda = CONTORNO) {
    this.elipse(cx, cy, rx + 1, ry + 1, borda)
    this.elipse(cx, cy, rx, ry, cor)
  }

  retArred(x, y, w, h, raio, cor) {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const cx = i < x + raio ? x + raio : i >= x + w - raio ? x + w - raio : null
        const cy = j < y + raio ? y + raio : j >= y + h - raio ? y + h - raio : null
        if (cx !== null && cy !== null) {
          const dx = i + 0.5 - cx
          const dy = j + 0.5 - cy
          if (dx * dx + dy * dy > raio * raio) continue
        }
        this.ponto(i, j, cor)
      }
    }
  }

  retArredB(x, y, w, h, raio, cor, borda = CONTORNO) {
    this.retArred(x - 1, y - 1, w + 2, h + 2, raio + 1, borda)
    this.retArred(x, y, w, h, raio, cor)
  }

  /** Desenho em texto: cada caractere vira a cor da legenda; o que não está nela fica vazio. */
  mapa(x, y, linhas, legenda) {
    linhas.forEach((linha, j) => {
      ;[...linha].forEach((ch, i) => { if (legenda[ch]) this.ponto(x + i, y + j, legenda[ch]) })
    })
  }

  /** Contorno de 1 px em volta de tudo que é opaco — o acabamento de pixel art. */
  contorno(cor = CONTORNO, limiar = 160) {
    const solido = (x, y) => this.alfa(x, y) >= limiar
    const alvos = []
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (solido(x, y)) continue
        if (solido(x - 1, y) || solido(x + 1, y) || solido(x, y - 1) || solido(x, y + 1)) alvos.push([x, y])
      }
    }
    for (const [x, y] of alvos) this.ponto(x, y, cor)
  }

  png() {
    return codificarPng(this.w, this.h, this.px)
  }
}
