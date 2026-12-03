// Balão de fala (com rabicho) ou de pensamento (com bolinhas), que some sozinho.
// (x, y) é a ponta de baixo: o balão cresce para cima a partir dali.
import Phaser from 'phaser'

const FONTE = '"Segoe UI", "Helvetica Neue", Arial, sans-serif'
const LARGURA_MAX = 220
const FONTE_PX = 16
const CONTORNO = 0x2f2436
const PROFUNDIDADE = 950

export interface OpcoesBalao {
  pensamento?: boolean
  duracao?: number
}

export function balao(
  scene: Phaser.Scene,
  x: number,
  y: number,
  texto: string,
  { pensamento = false, duracao = 2600 }: OpcoesBalao = {},
): Phaser.GameObjects.Container {
  const rotulo = scene.add.text(0, 0, texto, {
    fontFamily: FONTE, fontSize: `${FONTE_PX}px`, fontStyle: pensamento ? 'italic bold' : 'bold',
    color: '#2f2436', align: 'center', resolution: 2, wordWrap: { width: LARGURA_MAX },
  }).setOrigin(0.5, 1)
  const w = rotulo.width + 20
  const h = rotulo.height + 12
  const baseY = -9 // a base do balão; abaixo dela ficam o rabicho ou as bolinhas

  const g = scene.add.graphics()
  g.fillStyle(0xffffff, 0.97).fillRoundedRect(-w / 2, baseY - h, w, h, 8)
  g.lineStyle(2, CONTORNO, 1).strokeRoundedRect(-w / 2, baseY - h, w, h, 8)
  if (pensamento) {
    g.fillStyle(0xffffff, 0.97).fillCircle(-4, baseY + 4, 3).fillCircle(-8, baseY + 9, 2)
    g.lineStyle(1.5, CONTORNO, 1).strokeCircle(-4, baseY + 4, 3).strokeCircle(-8, baseY + 9, 2)
  } else {
    g.fillStyle(0xffffff, 0.97).fillTriangle(-6, baseY - 1, 6, baseY - 1, 0, 0)
    g.lineStyle(2, CONTORNO, 1).lineBetween(-6, baseY, 0, 0).lineBetween(6, baseY, 0, 0)
  }
  rotulo.setPosition(0, baseY - 6)

  const c = scene.add.container(x, y, [g, rotulo]).setDepth(PROFUNDIDADE).setAlpha(0).setScale(0.6)
  scene.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 170, ease: 'Back.Out' })
  scene.time.delayedCall(duracao, () => {
    if (!c.active) return
    scene.tweens.add({ targets: c, alpha: 0, y: y - 8, duration: 220, onComplete: () => c.destroy() })
  })
  return c
}
