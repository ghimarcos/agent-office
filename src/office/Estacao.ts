// Estação de um departamento: tapete na cor dele, placa com o nome e o objeto que o
// representa. Acende e anima enquanto alguém mexe num arquivo daquele departamento.
import Phaser from 'phaser'
import { estacaoKey } from './assetKeys'
import { ESTACAO_W } from './layout'
import type { OfficeDepartamento } from '@/types/state'

const ESCALA = 1.55
const QUADRO_MS = 260
const FONTE = '"Segoe UI", "Helvetica Neue", Arial, sans-serif'
const FONTE_PX = 14
const TAPETE = { w: 120, h: 32 }
/** Acima disso a cor é clara demais para letra branca: a placa usa letra escura. */
const LUMINANCIA_CLARA = 165

/** Letra escura em placa clara (amarelo, lima), branca nas demais. */
function corDoTexto(hex: string): string {
  const { red, green, blue } = Phaser.Display.Color.HexStringToColor(hex)
  return 0.299 * red + 0.587 * green + 0.114 * blue > LUMINANCIA_CLARA ? '#2f2436' : '#ffffff'
}

export class Estacao {
  readonly chave: string
  readonly objeto: string
  readonly cor: number
  /** Onde o especialista para quando vem até aqui. */
  readonly frente: { x: number; y: number }
  private scene: Phaser.Scene
  private ritmo: () => number
  private imagem?: Phaser.GameObjects.Image
  private halo: Phaser.GameObjects.Graphics
  private placa: Phaser.GameObjects.Container
  private partes: Phaser.GameObjects.GameObject[]
  private timer: Phaser.Time.TimerEvent
  private ateMs = 0
  private tique = 0

  constructor(scene: Phaser.Scene, x: number, y: number, dep: OfficeDepartamento, ritmo: () => number) {
    this.scene = scene
    this.ritmo = ritmo
    this.chave = dep.chave
    this.objeto = dep.objeto
    this.cor = Phaser.Display.Color.HexStringToColor(dep.cor).color
    this.frente = { x, y: y + 22 }

    this.halo = scene.add.graphics().setDepth(y - 2)
    const tapete = scene.add.graphics().setDepth(y - 1)
    tapete.fillStyle(this.cor, 0.3).fillRoundedRect(x - TAPETE.w / 2, y - TAPETE.h / 2, TAPETE.w, TAPETE.h, 10)
    tapete.lineStyle(2, this.cor, 0.7).strokeRoundedRect(x - TAPETE.w / 2, y - TAPETE.h / 2, TAPETE.w, TAPETE.h, 10)

    // Sem o sprite (assets antigos), a estação fica só com tapete e placa.
    let topo = y - 60
    const quadroA = estacaoKey(dep.objeto, 'a')
    if (scene.textures.exists(quadroA)) {
      this.imagem = scene.add.image(x, y + 4, quadroA).setOrigin(0.5, 1).setScale(ESCALA).setDepth(y)
      topo = this.imagem.y - this.imagem.displayHeight + 8
    }

    // Nome comprido ("Integrações TOTVS") quebra em duas linhas em vez de invadir o vizinho.
    const nome = scene.add.text(0, 0, dep.nome.toUpperCase(), {
      fontFamily: FONTE, fontSize: `${FONTE_PX}px`, fontStyle: 'bold', color: corDoTexto(dep.cor),
      align: 'center', resolution: 2, wordWrap: { width: ESTACAO_W - 24 },
    }).setOrigin(0.5, 0.5)
    const fundo = scene.add.graphics()
    const w = nome.width + 16
    const h = nome.height + 8
    fundo.fillStyle(this.cor, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 6)
    fundo.lineStyle(1.5, 0x2f2436, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h, 6)
    this.placa = scene.add.container(x, topo - 4 - h / 2, [fundo, nome]).setDepth(898).setAlpha(0.85)

    this.partes = [this.halo, tapete, this.placa, ...(this.imagem ? [this.imagem] : [])]
    this.timer = scene.time.addEvent({ delay: QUADRO_MS, loop: true, callback: () => this.animar() })
  }

  ativa(): boolean {
    return this.scene.time.now < this.ateMs
  }

  /** Mantém a estação acesa por pelo menos mais `ms`. */
  ativar(ms: number): void {
    this.ateMs = Math.max(this.ateMs, this.scene.time.now + ms)
  }

  /** Acesa: alterna os dois quadros (mais rápido no turbo) e pulsa o halo. Apagada: quadro 'a'. */
  private animar(): void {
    const ativa = this.ativa()
    this.tique = ativa ? this.tique + this.ritmo() : 0
    if (this.imagem) {
      const quadro = Math.floor(this.tique / 2) % 2 === 1 ? 'b' : 'a'
      this.imagem.setTexture(estacaoKey(this.objeto, quadro))
    }
    this.halo.clear()
    if (ativa) {
      const brilho = 0.3 + 0.18 * Math.sin(this.scene.time.now / 180)
      this.halo.fillStyle(this.cor, brilho).fillEllipse(this.frente.x, this.frente.y - 22, TAPETE.w + 34, TAPETE.h + 22)
    }
    this.placa.setAlpha(ativa ? 1 : 0.85).setScale(ativa ? 1.08 : 1)
  }

  destroy(): void {
    this.timer.destroy()
    for (const p of this.partes) p.destroy()
  }
}
