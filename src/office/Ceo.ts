// O CEO no sofá: fica matutando melhorias e correções, de vez em quando pergunta se o
// time está trabalhando e pede pressa — e o time acelera. Clicar nele pergunta na hora.
import Phaser from 'phaser'
import { CEO_KEYS } from './assetKeys'
import { balao } from './Balao'

export type Pergunta = 'trabalhando' | 'rapido'

/** O que o CEO precisa do resto da sala. */
export interface Equipe {
  /** Cada especialista responde; devolve quantos estão trabalhando. */
  responder(pergunta: Pergunta): number
  /** O time inteiro acelera por `ms`. */
  acelerar(ms: number): void
  /** Assuntos das tarefas em aberto da sessão. */
  pendencias(): string[]
  /** Ideias do projeto (projetos.json): melhorias e correções. */
  ideias(): string[]
}

const IDEIAS_PADRAO = [
  'Melhoria: dá pra deixar isso mais rápido?',
  'Correção: aquele bug de ontem…',
  'E se a tela avisasse no celular?',
  'Hmm… dá pra simplificar esse fluxo?',
  'Correção: revisar os testes que falham',
  'Ideia: um relatório novo pro time',
  'Preciso de um café ☕',
]
const PENSAR_MS: [number, number] = [6000, 10000]
const PERGUNTAR_MS: [number, number] = [30000, 45000]
const TURBO_MS = 15000
const FALA_MS = 2600
const PENSAMENTO_MS = 4200
const RESPOSTA_MS = 1100
/** Fração das vezes em que o pensamento é uma tarefa real da sessão. */
const CHANCE_PENDENCIA = 0.45
const ESCALA = 1.25
const FONTE = '"Segoe UI", "Helvetica Neue", Arial, sans-serif'
const FONTE_PX = 16

const entre = ([a, b]: [number, number]) => Phaser.Math.Between(a, b)
const sortear = <T>(lista: T[]): T => lista[Math.floor(Math.random() * lista.length)]
const resumir = (s: string, max = 42) => (s.length > max ? s.slice(0, max - 1) + '…' : s)

export class Ceo {
  private scene: Phaser.Scene
  private equipe: Equipe
  private avatar: Phaser.GameObjects.Image
  private rotulo: Phaser.GameObjects.Container
  private fala?: Phaser.GameObjects.Container
  private boca?: Phaser.Time.TimerEvent
  private eventos: Phaser.Time.TimerEvent[] = []
  private conversando = false
  private vivo = true

  /** (x, y) é o assento: o pé do busto, no meio do sofá. */
  constructor(scene: Phaser.Scene, x: number, y: number, nome: string, equipe: Equipe) {
    this.scene = scene
    this.equipe = equipe
    // Na frente do sofá e das almofadas, que ficam um pouco abaixo do assento.
    this.avatar = scene.add.image(x, y, CEO_KEYS.think).setOrigin(0.5, 1).setScale(ESCALA).setDepth(y + 20)
    this.avatar.setInteractive({ useHandCursor: true })
    this.avatar.on('pointerover', () => this.avatar.setTint(0xffe9a8))
    this.avatar.on('pointerout', () => this.avatar.clearTint())
    this.avatar.on('pointerdown', () => this.perguntar(false))

    const texto = scene.add.text(0, 0, `${nome} · CEO`, {
      fontFamily: FONTE, fontSize: `${FONTE_PX}px`, fontStyle: 'bold', color: '#2f2436', resolution: 2,
    }).setOrigin(0.5, 0.5)
    const w = texto.width + 20
    const h = texto.height + 8
    const fundo = scene.add.graphics()
    fundo.fillStyle(0xf2c14e, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 7)
    fundo.lineStyle(1.5, 0x2f2436, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 7)
    this.rotulo = scene.add.container(x, this.topo() - 4 - h / 2, [fundo, texto]).setDepth(901)

    this.depois(entre(PENSAR_MS) / 2, () => this.pensar())
    this.depois(entre(PERGUNTAR_MS) / 2, () => this.perguntar(true))
  }

  /** Alguém terminou uma tarefa. */
  parabenizar(nome: string): void {
    if (!this.conversando) this.falar(`Boa, ${nome}! 👏`)
  }

  destroy(): void {
    this.vivo = false
    for (const e of this.eventos) e.destroy()
    this.boca?.destroy()
    this.fala?.destroy()
    this.avatar.destroy()
    this.rotulo.destroy()
  }

  private topo(): number {
    return this.avatar.y - this.avatar.displayHeight
  }

  private depois(ms: number, fn: () => void): void {
    this.eventos = this.eventos.filter((e) => !e.hasDispatched)
    this.eventos.push(this.scene.time.delayedCall(ms, () => { if (this.vivo) fn() }))
  }

  private pensar(): void {
    if (!this.conversando) {
      const pendencias = this.equipe.pendencias()
      const texto = pendencias.length && Math.random() < CHANCE_PENDENCIA
        ? `Pensando: ${resumir(sortear(pendencias))}`
        : sortear([...this.equipe.ideias(), ...IDEIAS_PADRAO])
      this.falar(resumir(texto, 60), true)
    }
    this.depois(entre(PENSAR_MS), () => this.pensar())
  }

  /** A rodada de perguntas; `automatica` reagenda a próxima, o clique não. */
  private perguntar(automatica: boolean): void {
    if (automatica) this.depois(entre(PERGUNTAR_MS), () => this.perguntar(true))
    if (this.conversando) return
    this.conversando = true
    this.falar('Pessoal, estão trabalhando?')
    this.depois(RESPOSTA_MS, () => {
      const trabalhando = this.equipe.responder('trabalhando')
      this.depois(FALA_MS + 900, () => {
        if (!trabalhando) {
          this.falar('Hmm… sem demanda. Hora de pensar em melhoria!', true)
          this.conversando = false
          return
        }
        this.falar('Dá pra trabalhar mais rápido? 🚀')
        this.depois(RESPOSTA_MS, () => {
          this.equipe.responder('rapido')
          this.equipe.acelerar(TURBO_MS)
          this.depois(FALA_MS + 600, () => {
            this.falar('Isso! Assim que eu gosto 😎')
            this.conversando = false
          })
        })
      })
    })
  }

  /** Falando, a boca mexe (talk ↔ fala); pensando, mão no queixo. */
  private falar(texto: string, pensamento = false): void {
    const duracao = pensamento ? PENSAMENTO_MS : FALA_MS
    this.fala?.destroy()
    this.fala = balao(this.scene, this.avatar.x, this.rotulo.y - this.rotulo.getBounds().height / 2 - 4, texto, { pensamento, duracao })
    this.boca?.destroy()
    this.boca = undefined
    if (pensamento) {
      this.avatar.setTexture(CEO_KEYS.think)
      return
    }
    let aberta = false
    this.boca = this.scene.time.addEvent({
      delay: 160, repeat: Math.floor(duracao / 160),
      callback: () => {
        aberta = !aberta
        this.avatar.setTexture(aberta ? CEO_KEYS.talk : CEO_KEYS.fala)
      },
    })
    this.depois(duracao, () => this.avatar.setTexture(CEO_KEYS.think))
  }
}
