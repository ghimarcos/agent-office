// Adaptado de opensquad (MIT) — https://github.com/renatoasse/opensquad
// Mudanças: rótulos em português, linha de detalhe ao vivo (ferramenta · arquivo · tempo),
// a tela só "coda" quando o especialista trabalha, e ele se mexe conforme o que faz:
// busca → vai ao Banco de Dados, pega a pasta (na cor do departamento do arquivo) e volta
// para analisar; comando → vai até a estação do departamento; edição → digita.
import Phaser from 'phaser'
import { avatarKeys, DESK_KEYS, FURNITURE_KEYS, OBJETO_KEYS, type CharacterName } from './assetKeys'
import { COLORS } from './palette'
import type { OfficeAgent, AgentStatus } from '@/types/state'
import { bus } from './bus'
import { balao } from './Balao'
import type { Pergunta } from './Ceo'

const AVATAR_SCALE = 1.1
/** O busto senta atrás do monitor: o pé dele some atrás da tela. */
const AVATAR_ACIMA_DA_MESA = 74
/** Topo do rótulo acima do centro da mesa — acima da cabeça, com folga. */
const ROTULO_ACIMA_DA_MESA = 184
/** Onde o especialista fica de pé quando sai: ao lado da mesa, um pouco à frente. */
const LADO_DA_MESA = { x: 88, y: 46 }
const FONTE_NOME = 21
const FONTE_STATUS = 16
const FONTE_DETALHE = 14
/** Pixels por segundo andando, no ritmo normal. */
const VELOCIDADE = 120
/** Intervalo mínimo entre duas saídas da mesa. */
const PAUSA_VIAGEM_MS = 5000
const ANALISE_MS = 5000
const PARADO_NA_ESTACAO_MS = 900
const ACENDE_TRABALHANDO_MS = 4000
const CAFE_MS: [number, number] = [9000, 18000]

export interface Ponto { x: number; y: number }

/** O que o especialista precisa saber da sala para se mexer nela. */
export interface Mundo {
  /** Frente da estação de um departamento — aonde se vai a pé. */
  estacao(chave: string): Ponto | null
  /** A estação das pastas (o Banco de Dados). */
  arquivo(): (Ponto & { chave: string }) | null
  corDe(chave: string | null | undefined): number | null
  /** 1 normal, 2 enquanto o CEO pede pressa. */
  ritmo(): number
  acender(chave: string, ms: number): void
  aoTerminar(nome: string): void
}

type Respostas = Partial<Record<AgentStatus, string[]>> & { outro: string[] }
const RESPOSTAS: Record<Pergunta, Respostas> = {
  trabalhando: {
    working: ['Sim, chefe!', 'Sim! 💪', 'Tô no meio aqui!', 'Sim, a todo vapor!'],
    done: ['Já terminei ✓'],
    checkpoint: ['Pensando aqui…'],
    outro: ['Esperando demanda', 'Livre, pode mandar!'],
  },
  rapido: {
    working: ['Bora! 🚀', 'Acelerando!', 'Deixa comigo!', 'Modo turbo ⚡'],
    outro: ['Pode mandar que eu vou!'],
  },
}

const STATUS_COLORS: Record<AgentStatus, number> = {
  idle: COLORS.statusIdle,
  working: COLORS.statusWorking,
  done: COLORS.statusDone,
  checkpoint: COLORS.statusCheckpoint,
  delivering: COLORS.statusWorking,
}

const STATUS_LABELS: Record<AgentStatus, string> = {
  idle: 'aguardando',
  working: 'trabalhando',
  done: 'concluído',
  checkpoint: 'pensando',
  delivering: 'entregando',
}

const sortear = <T>(lista: T[]): T => lista[Math.floor(Math.random() * lista.length)]

/** "Edit · NfeService.java · 1m12s" */
function detailLine(agent: OfficeAgent): string {
  if (agent.status === 'idle') return ''
  const parts: string[] = []
  if (agent.tool) parts.push(agent.tool)
  if (agent.detail) parts.push(agent.detail.length > 16 ? agent.detail.slice(0, 15) + '…' : agent.detail)
  if (agent.since) {
    const secs = Math.max(0, Math.round((Date.now() - new Date(agent.since).getTime()) / 1000))
    parts.push(secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m${String(secs % 60).padStart(2, '0')}s`)
  }
  return parts.join(' · ')
}

export class AgentSprite {
  private scene: Phaser.Scene
  private mundo: Mundo
  private deskTable: Phaser.GameObjects.Image
  private desk: Phaser.GameObjects.Image
  private coffeeMug: Phaser.GameObjects.Image
  private avatar: Phaser.GameObjects.Image
  /** Corpo inteiro: aparece só quando o especialista sai da mesa. */
  private andador?: Phaser.GameObjects.Image
  private pasta: Phaser.GameObjects.Image
  private pastaMesa: Phaser.GameObjects.Image
  private lupa: Phaser.GameObjects.Image
  private nameText: Phaser.GameObjects.Text
  private turboText: Phaser.GameObjects.Text
  private badgeBg: Phaser.GameObjects.Graphics
  private statusDot: Phaser.GameObjects.Graphics
  private statusText: Phaser.GameObjects.Text
  private detailText: Phaser.GameObjects.Text
  private fala?: Phaser.GameObjects.Container
  private animTimer?: Phaser.Time.TimerEvent
  private timers: Phaser.Time.TimerEvent[] = []
  private agent: OfficeAgent
  private characterName: CharacterName
  private deskVariant: 'black' | 'white'
  private avatarDisplayH = 0
  private baseX: number
  private baseY: number
  private labelX: number
  private labelY: number
  private viajando = false
  private ultimaViagem = -Infinity
  private morto = false

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    characterName: CharacterName,
    deskVariant: 'black' | 'white',
    agent: OfficeAgent,
    mundo: Mundo,
  ) {
    this.scene = scene
    this.mundo = mundo
    this.agent = agent
    this.characterName = characterName
    this.deskVariant = deskVariant
    this.baseX = x
    this.baseY = y
    this.labelX = x
    this.labelY = y - ROTULO_ACIMA_DA_MESA
    const keys = avatarKeys(characterName)

    this.avatar = scene.add.image(x, y - AVATAR_ACIMA_DA_MESA, keys.talk)
      .setOrigin(0.5, 0.5).setScale(AVATAR_SCALE).setDepth(y)
    this.avatarDisplayH = this.avatar.displayHeight

    // O orquestrador não abre painel — ele é o próprio chat.
    if (agent.role !== 'orquestrador') {
      this.avatar.setInteractive({ useHandCursor: true })
      this.avatar.on('pointerover', () => this.avatar.setTint(0xbfd8ff))
      this.avatar.on('pointerout', () => this.avatar.clearTint())
      this.avatar.on('pointerdown', () => bus.clicar(this.agent))
    }

    this.deskTable = scene.add.image(x, y, FURNITURE_KEYS.deskWood)
      .setOrigin(0.5, 0.5).setScale(1.3).setDepth(y + 1)

    this.desk = scene.add.image(x, y - 30, this.getDeskKey(agent.status))
      .setOrigin(0.5, 0.5).setScale(1.3).setDepth(y + 2)

    this.coffeeMug = scene.add.image(x + 42, y + 8, FURNITURE_KEYS.coffeeMug)
      .setOrigin(0.5, 1).setScale(1.4).setDepth(y + 3)

    // Sem os sprites de corpo inteiro (assets antigos), o especialista fica na mesa.
    if (scene.textures.exists(keys.walk1)) {
      this.andador = scene.add.image(x, y, keys.walk1).setOrigin(0.5, 1).setScale(AVATAR_SCALE).setVisible(false)
    }
    this.pasta = scene.add.image(x, y, OBJETO_KEYS.pasta).setScale(1.2).setVisible(false)
    this.pastaMesa = scene.add.image(x - 40, y - 4, OBJETO_KEYS.pastaAberta).setScale(1.4).setDepth(y + 3).setVisible(false)
    this.lupa = scene.add.image(x - 34, y - 18, OBJETO_KEYS.lupa).setScale(1.2).setDepth(y + 4).setVisible(false)

    const font = '"Segoe UI", "Helvetica Neue", Arial, sans-serif'

    this.badgeBg = scene.add.graphics()

    this.nameText = scene.add.text(x, this.labelY + 5, agent.name, {
      fontFamily: font, fontSize: `${FONTE_NOME}px`, fontStyle: 'bold',
      color: '#ffffff', align: 'center', stroke: '#000000', strokeThickness: 4, resolution: 2,
    }).setOrigin(0.5, 0).setDepth(901)

    this.turboText = scene.add.text(x, this.labelY + 4, '⚡', {
      fontFamily: font, fontSize: `${FONTE_NOME - 2}px`, resolution: 2,
    }).setOrigin(0, 0).setDepth(902).setVisible(false)

    this.statusText = scene.add.text(x, this.labelY + 32, STATUS_LABELS[agent.status], {
      fontFamily: font, fontSize: `${FONTE_STATUS}px`, fontStyle: 'bold',
      color: this.hex(agent.status), align: 'center', stroke: '#000000', strokeThickness: 3, resolution: 2,
    }).setOrigin(0.5, 0).setDepth(901)

    this.detailText = scene.add.text(x, this.labelY + 54, detailLine(agent), {
      fontFamily: font, fontSize: `${FONTE_DETALHE}px`,
      color: '#d8cfe8', align: 'center', stroke: '#000000', strokeThickness: 3, resolution: 2,
    }).setOrigin(0.5, 0).setDepth(901)

    this.statusDot = scene.add.graphics()
    this.redrawLabel()
    this.startAnimation(agent.status)
    this.agendarCafe()
  }

  estaTrabalhando(): boolean {
    return this.agent.status === 'working'
  }

  /** Responde ao CEO conforme o que está fazendo de verdade. */
  responder(pergunta: Pergunta): void {
    if (this.morto) return
    const opcoes = RESPOSTAS[pergunta]
    this.falar(sortear(opcoes[this.agent.status] ?? opcoes.outro))
  }

  /** O ritmo do time mudou (o CEO pediu pressa, ou a pressa acabou). */
  ritmoMudou(): void {
    if (this.morto) return
    this.animTimer?.destroy()
    this.startAnimation(this.agent.status)
    this.redrawLabel()
  }

  falar(texto: string, ms = 2600): void {
    this.fala?.destroy()
    const fora = this.viajando && this.andador
    const x = fora ? this.andador!.x : this.labelX
    const y = fora ? this.andador!.y - this.andador!.displayHeight - 4 : this.labelY - 4
    this.fala = balao(this.scene, x, y, texto, { duracao: ms })
  }

  private hex(status: AgentStatus): string {
    return '#' + (STATUS_COLORS[status] ?? COLORS.statusIdle).toString(16).padStart(6, '0')
  }

  /** Tela acesa só quando está trabalhando de verdade; `alt` é o segundo quadro do código. */
  private getDeskKey(status: AgentStatus, alt = false): string {
    const working = status === 'working' || status === 'delivering'
    if (this.deskVariant === 'black') {
      return working ? (alt ? DESK_KEYS.blackCodingAlt : DESK_KEYS.blackCoding) : DESK_KEYS.blackIdle
    }
    return working ? (alt ? DESK_KEYS.whiteCodingAlt : DESK_KEYS.whiteCoding) : DESK_KEYS.whiteIdle
  }

  private redrawLabel(): void {
    const x = this.labelX
    const y = this.labelY
    const hasDetail = this.detailText.text.length > 0
    const w = Math.max(this.nameText.width, this.statusText.width + 22, this.detailText.width) + 26
    const h = hasDetail ? 78 : 58

    this.badgeBg.clear()
    this.badgeBg.fillStyle(0x1a1225, 0.95)
    this.badgeBg.fillRoundedRect(x - w / 2, y, w, h, 5)
    this.badgeBg.lineStyle(1, 0x6a5a80, 0.4)
    this.badgeBg.strokeRoundedRect(x - w / 2, y, w, h, 4)
    this.badgeBg.setDepth(900)

    this.statusDot.clear()
    const textW = Math.max(this.statusText.width, 24)
    this.statusDot.fillStyle(STATUS_COLORS[this.agent.status] ?? COLORS.statusIdle, 1)
    this.statusDot.fillCircle(x - textW / 2 - 8, this.statusText.y + this.statusText.height / 2, 4)
    this.statusDot.setDepth(901)

    this.turboText.setPosition(x + this.nameText.width / 2 + 4, y + 4).setVisible(this.mundo.ritmo() > 1)
  }

  private setAvatarFrame(key: string): void {
    this.avatar.setTexture(key)
    this.avatar.setScale(this.avatarDisplayH / this.avatar.height)
  }

  /** Trabalhando: pisca rápido e a tela rola código. Parado: quase não se mexe. */
  private startAnimation(status: AgentStatus): void {
    const keys = avatarKeys(this.characterName)
    const working = status === 'working' || status === 'delivering'
    let frame = 0
    this.animTimer = this.scene.time.addEvent({
      delay: (working ? 420 : 1800) / this.mundo.ritmo(),
      loop: true,
      callback: () => {
        frame = (frame + 1) % 2
        this.setAvatarFrame(frame === 0 ? keys.talk : keys.blink)
        if (working) this.desk.setTexture(this.getDeskKey(status, frame === 1))
      },
    })
  }

  /** Chamado a cada snapshot — atualiza status, a linha de detalhe e reage ao que mudou. */
  update(agent: OfficeAgent): void {
    const anterior = this.agent
    const statusChanged = anterior.status !== agent.status
    this.agent = agent

    if (statusChanged) {
      this.desk.setTexture(this.getDeskKey(agent.status))
      this.statusText.setText(STATUS_LABELS[agent.status])
      this.statusText.setColor(this.hex(agent.status))
      this.animTimer?.destroy()
      this.startAnimation(agent.status)
      if (agent.status === 'done' && anterior.status === 'working') this.comemorar()
    }

    const line = detailLine(agent)
    if (line !== this.detailText.text) this.detailText.setText(line)
    this.redrawLabel()
    if (agent !== anterior) this.reagir(agent, anterior)
  }

  /** Cada ferramenta nova vira um gesto: buscar pasta, ir à estação, chamar um colega. */
  private reagir(agent: OfficeAgent, anterior: OfficeAgent): void {
    if (agent.status !== 'working') return
    if (agent.departamento) this.mundo.acender(agent.departamento, ACENDE_TRABALHANDO_MS)
    const ferramentaNova = agent.since !== anterior.since || agent.tool !== anterior.tool
    if (!ferramentaNova || this.viajando) return

    const descansou = this.scene.time.now - this.ultimaViagem > PAUSA_VIAGEM_MS / this.mundo.ritmo()
    if (agent.acao === 'busca' && descansou) {
      const arquivo = this.mundo.arquivo()
      if (arquivo) this.viajar(arquivo, arquivo.chave, agent.departamento ?? null)
    } else if (agent.acao === 'execucao' && agent.departamento && descansou) {
      const estacao = this.mundo.estacao(agent.departamento)
      if (estacao) this.viajar(estacao, agent.departamento, undefined)
    } else if (agent.acao === 'delegacao' && agent.detail) {
      this.falar(`Chamando ${agent.detail}…`)
    }
  }

  /**
   * Levanta, vai até `destino`, para um instante e volta. Com `pastaDe` definido
   * (busca), volta carregando a pasta na cor desse departamento e a analisa na mesa.
   */
  private viajar(destino: Ponto, chaveDestino: string, pastaDe: string | null | undefined): void {
    const andador = this.andador
    if (!andador) return
    this.viajando = true
    const casa = { x: this.baseX + LADO_DA_MESA.x, y: this.baseY + LADO_DA_MESA.y }
    this.avatar.setVisible(false)
    this.lupa.setVisible(false)
    andador.setTexture(avatarKeys(this.characterName).walk1).setPosition(casa.x, casa.y).setDepth(casa.y).setVisible(true)

    const parada = { x: destino.x + Phaser.Math.Between(-18, 18), y: destino.y }
    this.andar(parada, () => {
      this.mundo.acender(chaveDestino, 2500)
      this.depois(PARADO_NA_ESTACAO_MS / this.mundo.ritmo(), () => {
        const carrega = pastaDe !== undefined
        const cor = this.mundo.corDe(pastaDe)
        if (carrega) {
          this.pasta.setVisible(true)
          if (cor === null) this.pasta.clearTint()
          else this.pasta.setTint(cor)
        }
        this.andar(casa, () => {
          andador.setVisible(false)
          this.pasta.setVisible(false)
          this.avatar.setVisible(true)
          this.viajando = false
          this.ultimaViagem = this.scene.time.now
          if (carrega) this.analisar(cor)
        })
      })
    })
  }

  private andar(alvo: Ponto, fim: () => void): void {
    const andador = this.andador!
    const keys = avatarKeys(this.characterName)
    const ritmo = this.mundo.ritmo()
    const dist = Phaser.Math.Distance.Between(andador.x, andador.y, alvo.x, alvo.y)
    andador.setFlipX(alvo.x < andador.x)
    let passo = 0
    const pe = this.scene.time.addEvent({
      delay: 150 / ritmo, loop: true,
      callback: () => {
        passo ^= 1
        andador.setTexture(passo ? keys.walk2 : keys.walk1)
      },
    })
    this.timers.push(pe)
    this.scene.tweens.add({
      targets: andador,
      x: alvo.x,
      y: alvo.y,
      duration: Math.max(300, ((dist / VELOCIDADE) * 1000) / ritmo),
      onUpdate: () => {
        andador.setDepth(andador.y + 1)
        this.pasta.setPosition(andador.x + (andador.flipX ? -12 : 12), andador.y - 28).setDepth(andador.y + 2)
      },
      onComplete: () => {
        pe.destroy()
        andador.setTexture(keys.walk1)
        if (!this.morto) fim()
      },
    })
  }

  /** A pasta aberta na mesa e a lupa passando por cima dela. */
  private analisar(cor: number | null): void {
    this.pastaMesa.setVisible(true)
    if (cor === null) this.pastaMesa.clearTint()
    else this.pastaMesa.setTint(cor)
    const base = { x: this.baseX - 34, y: this.baseY - 18 }
    this.scene.tweens.killTweensOf(this.lupa)
    this.lupa.setPosition(base.x, base.y).setVisible(true)
    this.scene.tweens.add({
      targets: this.lupa, x: base.x + 10, y: base.y - 3,
      duration: 420 / this.mundo.ritmo(), yoyo: true, repeat: -1, ease: 'Sine.InOut',
    })
    this.depois(ANALISE_MS, () => {
      this.scene.tweens.killTweensOf(this.lupa)
      this.lupa.setVisible(false)
    })
  }

  /** Terminou: acena, comemora e o CEO elogia. */
  private comemorar(): void {
    const keys = avatarKeys(this.characterName)
    this.falar(sortear(['Pronto! ✓', 'Feito!', 'Entregue 🎉']))
    this.mundo.aoTerminar(this.agent.name)
    let n = 0
    this.timers.push(this.scene.time.addEvent({
      delay: 220, repeat: 7,
      callback: () => {
        n++
        if (!this.viajando) this.setAvatarFrame(n >= 8 ? keys.talk : n % 2 ? keys.wave1 : keys.wave2)
      },
    }))
  }

  /** De tempos em tempos, parado, toma um gole de café. */
  private agendarCafe(): void {
    this.depois(Phaser.Math.Between(...CAFE_MS), () => {
      if (!this.estaTrabalhando() && !this.viajando) this.tomarCafe()
      this.agendarCafe()
    })
  }

  private tomarCafe(): void {
    const caneca = this.coffeeMug
    const de = { x: caneca.x, y: caneca.y }
    caneca.setDepth(this.baseY + 5)
    this.scene.tweens.add({
      targets: caneca, x: this.baseX + 16, y: this.baseY - 56,
      duration: 450, yoyo: true, hold: 700, ease: 'Sine.InOut',
      onComplete: () => caneca.setPosition(de.x, de.y).setDepth(this.baseY + 3),
    })
  }

  private depois(ms: number, fn: () => void): void {
    this.timers = this.timers.filter((t) => !t.hasDispatched)
    this.timers.push(this.scene.time.delayedCall(ms, () => { if (!this.morto) fn() }))
  }

  destroy(): void {
    this.morto = true
    this.animTimer?.destroy()
    for (const t of this.timers) t.destroy()
    this.scene.tweens.killTweensOf([this.coffeeMug, this.lupa, ...(this.andador ? [this.andador] : [])])
    this.fala?.destroy()
    this.deskTable.destroy()
    this.desk.destroy()
    this.coffeeMug.destroy()
    this.avatar.destroy()
    this.andador?.destroy()
    this.pasta.destroy()
    this.pastaMesa.destroy()
    this.lupa.destroy()
    this.nameText.destroy()
    this.turboText.destroy()
    this.badgeBg.destroy()
    this.statusDot.destroy()
    this.statusText.destroy()
    this.detailText.destroy()
  }
}
