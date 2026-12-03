// Adaptado de opensquad (MIT) — https://github.com/renatoasse/opensquad
// Mudanças: renderiza o time de programação (orquestrador/arquiteto/dev/qa), atualiza
// sprites no lugar de recriar a cena a cada snapshot, avatar estável por papel, sala que
// se arranja pela largura do palco, estações dos departamentos e o CEO no sofá.
import Phaser from 'phaser'
import {
  CHARACTER_NAMES, MALE_CHARACTERS, FEMALE_CHARACTERS, avatarKeys, avatarPath,
  DESK_PATHS, FURNITURE_PATHS, CEO_PATHS, ESTACAO_PATHS, OBJETO_PATHS, type CharacterName,
} from './assetKeys'
import { RoomBuilder } from './RoomBuilder'
import { AgentSprite, type Mundo } from './AgentSprite'
import { Estacao } from './Estacao'
import { Ceo, type Equipe, type Pergunta } from './Ceo'
import { arranjar, posicaoEstacao, posicaoMesa, RESPIRO, type Arranjo } from './layout'
import type { OfficeAgent } from '@/types/state'
import { bus, type Quadro } from './bus'

const ZOOM_MAX = 2
const ESPERA_ENTRE_RESPOSTAS_MS = 350
const POSES = ['blink', 'talk', 'wave1', 'wave2', 'walk1', 'walk2'] as const

/** Escritório vazio — o que aparece antes de qualquer demanda. */
const TIME_PARADO: OfficeAgent[] = [
  { id: 'orquestrador', role: 'orquestrador', name: 'Orquestrador', status: 'idle', gender: 'male', desk: { col: 1, row: 1 } },
  { id: 'arquiteto', role: 'arquiteto', name: 'Arquiteto', status: 'idle', gender: 'female', desk: { col: 2, row: 1 } },
  { id: 'dev', role: 'dev', name: 'Dev', status: 'idle', gender: 'male', desk: { col: 1, row: 2 } },
  { id: 'qa', role: 'qa', name: 'QA', status: 'idle', gender: 'female', desk: { col: 2, row: 2 } },
]

const QUADRO_VAZIO: Quadro = { agents: null, logo: null, departamentos: [], tarefas: [], ceo: { nome: 'CEO', ideias: [] } }

/** Avatar fixo por papel — o mesmo bonequino sempre no mesmo cargo. */
function assignCharacters(agents: OfficeAgent[]): Map<string, CharacterName> {
  const map = new Map<string, CharacterName>()
  let m = 0, f = 0
  for (const a of agents) {
    if (a.gender === 'male') map.set(a.id, MALE_CHARACTERS[m++ % MALE_CHARACTERS.length])
    else map.set(a.id, FEMALE_CHARACTERS[f++ % FEMALE_CHARACTERS.length])
  }
  return map
}

export class OfficeScene extends Phaser.Scene {
  private sprites = new Map<string, AgentSprite>()
  private estacoes = new Map<string, Estacao>()
  private ceo?: Ceo
  private roomBuilder!: RoomBuilder
  /** Assinatura do elenco e do arranjo atuais — só reconstrói a sala quando ela muda. */
  private layoutKey = ''
  private desassinar?: () => void
  private arranjo?: Arranjo
  private quadro: Quadro = QUADRO_VAZIO
  private current: OfficeAgent[] = []
  private logoUrl: string | null = null
  private quadroLogo?: Phaser.GameObjects.Container
  private logosCarregando = new Set<string>()
  /** Falso depois que a cena cai — o logo pode terminar de carregar depois disso. */
  private viva = true
  /** Até quando vale o "mais rápido" que o CEO pediu. */
  private turboAte = 0

  /** O que os especialistas consultam da sala. */
  private readonly mundo: Mundo = {
    estacao: (chave) => this.estacoes.get(chave)?.frente ?? null,
    arquivo: () => {
      const e = this.estacoes.get('banco') ?? [...this.estacoes.values()].find((x) => x.objeto === 'arquivo')
      return e ? { ...e.frente, chave: e.chave } : null
    },
    corDe: (chave) => (chave ? this.estacoes.get(chave)?.cor ?? null : null),
    ritmo: () => (this.time.now < this.turboAte ? 2 : 1),
    acender: (chave, ms) => this.estacoes.get(chave)?.ativar(ms),
    aoTerminar: (nome) => this.ceo?.parabenizar(nome),
  }

  /** O que o CEO consulta do time. */
  private readonly equipe: Equipe = {
    responder: (pergunta) => this.responder(pergunta),
    acelerar: (ms) => this.acelerar(ms),
    pendencias: () => this.quadro.tarefas.filter((t) => t.status !== 'completed').map((t) => t.subject),
    ideias: () => this.quadro.ceo.ideias,
  }

  constructor() { super({ key: 'OfficeScene' }) }

  preload(): void {
    for (const [key, p] of Object.entries(DESK_PATHS)) this.load.image(key, p)
    for (const [key, p] of Object.entries(FURNITURE_PATHS)) this.load.image(key, p)
    for (const name of CHARACTER_NAMES) {
      const k = avatarKeys(name)
      for (const pose of POSES) this.load.image(k[pose], avatarPath(name, pose))
    }
    for (const [key, p] of Object.entries({ ...CEO_PATHS, ...ESTACAO_PATHS, ...OBJETO_PATHS })) this.load.image(key, p)
    this.load.on('progress', (v: number) => bus.carregando(false, v))
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      console.error(
        `[agent-office] asset faltando: ${file.url}\n` +
        'Rode `npm run gerar:sprites` (ou `npm run setup:assets`) — os sprites não são versionados.',
      )
    })
  }

  create(): void {
    Object.values(this.textures.list).forEach((tex) => {
      if (tex.key !== '__DEFAULT' && tex.key !== '__MISSING') {
        tex.setFilter(Phaser.Textures.FilterMode.NEAREST)
      }
    })
    bus.carregando(true, 1)
    this.roomBuilder = new RoomBuilder(this)
    this.render(TIME_PARADO)
    this.desassinar = bus.assinar((q) => {
      this.quadro = q
      const trocouLogo = q.logo !== this.logoUrl
      this.logoUrl = q.logo
      const reconstruiu = this.render(q.agents?.length ? q.agents : TIME_PARADO)
      if (trocouLogo && !reconstruiu) this.colocarLogo()
    })
    const encerrar = () => {
      this.viva = false
      this.desassinar?.()
    }
    this.events.once('shutdown', encerrar)
    this.events.once('destroy', encerrar)
    // A área do palco muda (janela maximizada, DevTools, painel lateral): reenquadra,
    // e refaz a sala se outro arranjo couber melhor.
    const aoRedimensionar = () => {
      if (this.viva && !this.render(this.current)) this.enquadrar()
    }
    this.scale.on('resize', aoRedimensionar)
    this.events.once('shutdown', () => this.scale.off('resize', aoRedimensionar))
    // Redesenha o tempo decorrido mesmo sem snapshot novo.
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.refreshTimers() })
  }

  private refreshTimers(): void {
    for (const [id, sprite] of this.sprites) {
      const a = this.current.find((x) => x.id === id)
      if (a) sprite.update(a)
    }
  }

  /**
   * Monta a sala: mesas em cima, estações dos departamentos no meio, sala de estar
   * com o CEO embaixo. As mesas seguem a ordem do elenco — o `desk` que vem do
   * watcher não manda mais na posição. Devolve true quando reconstruiu tudo.
   */
  private render(agents: OfficeAgent[]): boolean {
    this.current = agents
    const deps = this.quadro.departamentos
    const arranjo = arranjar(agents.length, deps.length, this.scale.width, this.scale.height)
    const key = [
      arranjo.colunas, arranjo.estacoesPorFileira, this.quadro.ceo.nome,
      deps.map((d) => `${d.chave}/${d.objeto}/${d.cor}`).join(','),
      agents.map((a) => a.id).join('|'),
    ].join(':')

    // Mesmo elenco e mesmo arranjo: só atualiza os sprites, sem piscar a tela.
    if (key === this.layoutKey && this.sprites.size) {
      for (const a of agents) this.sprites.get(a.id)?.update(a)
      return false
    }
    this.layoutKey = key
    this.arranjo = arranjo
    this.desmontar()

    this.roomBuilder.build(arranjo.roomW, arranjo.roomH)
    this.colocarLogo()
    deps.forEach((d, k) => {
      const p = posicaoEstacao(arranjo, k, deps.length)
      this.estacoes.set(d.chave, new Estacao(this, p.x, p.y, d, this.mundo.ritmo))
    })
    const chars = assignCharacters(agents)
    agents.forEach((a, i) => {
      const p = posicaoMesa(arranjo, i)
      this.sprites.set(a.id, new AgentSprite(this, p.x, p.y, chars.get(a.id)!, i % 2 === 0 ? 'black' : 'white', a, this.mundo))
    })
    const assento = this.roomBuilder.assentoDoSofa(arranjo.roomW, arranjo.roomH)
    this.ceo = new Ceo(this, assento.x, assento.y, this.quadro.ceo.nome, this.equipe)

    this.enquadrar()
    return true
  }

  private desmontar(): void {
    for (const s of this.sprites.values()) s.destroy()
    this.sprites.clear()
    for (const e of this.estacoes.values()) e.destroy()
    this.estacoes.clear()
    this.ceo?.destroy()
    this.ceo = undefined
    this.children.removeAll(true)
  }

  /** Cada especialista responde em sequência; devolve quantos estão trabalhando. */
  private responder(pergunta: Pergunta): number {
    let trabalhando = 0
    let atraso = 0
    for (const s of this.sprites.values()) {
      if (s.estaTrabalhando()) trabalhando++
      this.time.delayedCall(atraso, () => s.responder(pergunta))
      atraso += ESPERA_ENTRE_RESPOSTAS_MS
    }
    return trabalhando
  }

  /** "Mais rápido": animações em dobro por `ms`. É teatro — o Claude não acelera. */
  private acelerar(ms: number): void {
    this.turboAte = this.time.now + ms
    for (const s of this.sprites.values()) s.ritmoMudou()
    this.time.delayedCall(ms + 50, () => {
      for (const s of this.sprites.values()) s.ritmoMudou()
    })
  }

  /** Câmera do tamanho do palco, com a sala inteira à vista e centralizada. */
  private enquadrar(): void {
    if (!this.arranjo) return
    const { roomW, roomH } = this.arranjo
    const { width, height } = this.scale
    const cam = this.cameras.main
    cam.setSize(width, height)
    cam.setZoom(Math.min(width / (roomW + RESPIRO), height / (roomH + RESPIRO), ZOOM_MAX))
    cam.centerOn(roomW / 2, roomH / 2)
  }

  /**
   * Quadro com o logo do projeto na parede. A imagem vem do watcher e não é pixel art,
   * então carrega fora do loader (que acenderia a barra de "montando o escritório")
   * e com filtro linear para não serrilhar na redução.
   */
  private colocarLogo(): void {
    this.quadroLogo?.destroy()
    this.quadroLogo = undefined
    const url = this.logoUrl
    if (!url || !this.arranjo) return

    const chave = `logo:${url}`
    if (this.textures.exists(chave)) {
      this.quadroLogo = this.roomBuilder.placeLogo(this.arranjo.roomW, chave)
      return
    }
    if (this.logosCarregando.has(url)) return // o onload abaixo coloca quando chegar
    this.logosCarregando.add(url)
    const img = new Image()
    img.onload = () => {
      this.logosCarregando.delete(url)
      if (!this.viva) return
      if (!this.textures.exists(chave)) {
        this.textures.addImage(chave, img)
        this.textures.get(chave).setFilter(Phaser.Textures.FilterMode.LINEAR)
      }
      if (this.logoUrl === url) this.colocarLogo()
    }
    img.onerror = () => {
      this.logosCarregando.delete(url)
      console.warn(`[agent-office] logo do projeto não carregou: ${url}`)
    }
    img.src = url
  }
}
