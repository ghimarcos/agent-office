import { create } from 'zustand'
import type { OfficeState, EntradaTranscript, UsoState } from '@/types/state'
import { atualizarRegistro, type RegistroConclusoes } from './registroConclusoes'
import type { ObservationSnapshot } from '../observability/contract'
import type { CommunicationSnapshot } from '../communication/types'
import { plannerVazio, type PlannerSnapshot } from '../planner/types'

/** Quantas tarefas estavam feitas num instante — a base do ritmo de entrega. */
export interface AmostraEntrega {
  t: number
  feitas: number
  total: number
}

/** Teto por sessão: com uma amostra por minuto parado, cobre 12 h. */
const MAX_AMOSTRAS = 720
/** Sem mudança, uma amostra por minuto basta. */
const AMOSTRA_MIN_MS = 60_000

interface Store {
  communication: CommunicationSnapshot
  agentResult: string | null
  agentCommand: (command: Record<string, unknown>) => void
  planner: PlannerSnapshot
  plannerFala: string | null
  plannerErro: string | null
  plannerCommand: (command: Record<string, unknown>) => void
  observations: ObservationSnapshot | null
  importResult: string | null
  importObservation: (value: unknown) => void
  clearObservations: () => void
  configurePricing: (value: unknown) => void
  sessions: OfficeState[]
  selectedId: string | null
  connected: boolean
  transcript: { agentId: string; nome: string; entradas: EntradaTranscript[] } | null
  carregandoTranscript: boolean
  /** Consumo de tokens; null até o watcher mandar o primeiro `USO`. */
  uso: UsoState | null
  /** Amostras de entrega por sessão, guardadas desde que o painel abriu. */
  amostras: Record<string, AmostraEntrega[]>
  /** Conclusões por sessão: as vistas desde que o painel abriu mais as gravadas no navegador. */
  conclusoes: RegistroConclusoes

  select: (id: string) => void
  connect: () => void
  abrirTranscript: (agentId: string, nome: string, silencioso?: boolean) => void
  fecharTranscript: () => void
}

let ws: WebSocket | null = null
/**
 * A conexão vive fora do ciclo do React. Em StrictMode o efeito monta, limpa e
 * monta de novo; fechar o socket na limpeza disparava o `onclose`, que agendava
 * uma reconexão — e aí sobravam dois sockets entregando cada mensagem duas vezes.
 */
let conexaoIniciada = false
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let retries = 0
if (import.meta.hot) import.meta.hot.dispose(() => {
  conexaoIniciada = false
  clearTimeout(reconnectTimer)
  if (ws) { ws.onclose = null; ws.onmessage = null; ws.onerror = null; ws.close(); ws = null }
})

const enviarWs = (msg: unknown) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
}

/** Uma amostra nova por sessão quando a contagem muda, ou a cada minuto. Lista que encolhe recomeça. */
function registrarAmostras(
  antes: Record<string, AmostraEntrega[]>,
  sessoes: OfficeState[],
  t: number,
): Record<string, AmostraEntrega[]> {
  const depois: Record<string, AmostraEntrega[]> = {}
  for (const s of sessoes) {
    const total = s.tasks.length
    const feitas = s.tasks.filter((x) => x.status === 'completed').length
    const lista = antes[s.sessionId] ?? []
    const ultima = lista[lista.length - 1]
    const nova = { t, feitas, total }
    if (!total) depois[s.sessionId] = []
    else if (!ultima || feitas < ultima.feitas) depois[s.sessionId] = [nova]
    else if (feitas !== ultima.feitas || total !== ultima.total || t - ultima.t >= AMOSTRA_MIN_MS) {
      depois[s.sessionId] = [...lista, nova].slice(-MAX_AMOSTRAS)
    } else depois[s.sessionId] = lista
  }
  return depois
}

export const useOfficeStore = create<Store>((set, get) => ({
  communication: { peers: [], messages: [] },
  agentResult: null,
  agentCommand: command => {
    if (ws?.readyState !== WebSocket.OPEN) { set({ agentResult: 'disconnected' }); return }
    set({ agentResult: null }); enviarWs({ ...command, type: 'AGENT_COMMAND' })
  },
  planner: plannerVazio,
  plannerFala: null,
  plannerErro: null,
  plannerCommand: command => {
    if (ws?.readyState !== WebSocket.OPEN) { set({ plannerErro: 'disconnected' }); return }
    set({ plannerErro: null, plannerFala: null })
    enviarWs({ ...command, type: 'PLANNER_COMMAND' })
  },
  observations: null,
  importResult: null,
  importObservation: (value) => {
    if (ws?.readyState !== WebSocket.OPEN) { set({ importResult: 'disconnected' }); return }
    set({ importResult: null })
    enviarWs({ type: 'IMPORT_OBSERVATION', observation: value })
  },
  clearObservations: () => enviarWs({ type: 'CLEAR_OBSERVATIONS' }),
  configurePricing: (value) => {
    if (ws?.readyState !== WebSocket.OPEN) { set({ importResult: 'disconnected' }); return }
    enviarWs({ type: 'CONFIGURE_PRICING', pricing: value })
  },
  sessions: [],
  selectedId: null,
  connected: false,
  transcript: null,
  carregandoTranscript: false,
  uso: null,
  amostras: {},
  conclusoes: {},

  select: (id) => set({ selectedId: id }),

  connect: () => {
    if (conexaoIniciada) return
    conexaoIniciada = true
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

    const open = () => {
      ws = new WebSocket(url)
      ws.onopen = () => { retries = 0; set({ connected: true }); enviarWs({ type: 'RESYNC' }) }

      ws.onmessage = (ev) => {
        let msg: any
        try { msg = JSON.parse(ev.data) } catch { return }
        if (!msg || typeof msg !== 'object') return
        if (msg.type === 'OBSERVATIONS' && msg.schemaVersion === 1 && Array.isArray(msg.agents) && Array.isArray(msg.conversations) && Array.isArray(msg.providers)) {
          // Replace the full ledger on resync, never add snapshot totals to previous totals.
          set({
            observations: msg,
            communication: msg.communication ?? { peers: [], messages: [] },
            planner: msg.planner ?? get().planner,
          })
          return
        }
        if (msg.type === 'IMPORT_RESULT') { set({ importResult: String(msg.result) }); return }
        if (msg.type === 'AGENT_RESULT') { set({ agentResult: String(msg.result) }); return }
        if (msg.type === 'PLANNER_RESULT') {
          set({
            plannerFala: msg.result === 'accepted' ? String(msg.fala ?? '') : null,
            plannerErro: msg.result === 'accepted' ? null : String(msg.error ?? 'rejected'),
            planner: msg.planner ?? get().planner,
          })
          return
        }

        if (msg.type === 'SNAPSHOT') {
          const { selectedId, sessions: anteriores, amostras, conclusoes } = get()
          const ainda = msg.sessions.some((s: OfficeState) => s.sessionId === selectedId)
          // Sem escolha sua, o painel segue quem está trabalhando agora.
          const proxima = msg.sessions.find((s: OfficeState) => s.status === 'running') ?? msg.sessions[0]
          set({
            sessions: msg.sessions,
            selectedId: ainda ? selectedId : (proxima?.sessionId ?? null),
            amostras: registrarAmostras(amostras, msg.sessions, Date.now()),
            // O que concluiu entre o snapshot anterior e este, em qualquer sessão viva.
            conclusoes: atualizarRegistro(conclusoes, anteriores, msg.sessions),
          })
          return
        }

        if (msg.type === 'USO') {
          set({ uso: msg.uso })
          return
        }

        if (msg.type === 'TRANSCRIPT') {
          const atual = get().transcript
          if (!atual || atual.agentId !== msg.agentId) return
          set({ transcript: { ...atual, entradas: msg.entradas ?? [] }, carregandoTranscript: false })
        }
      }

      ws.onclose = () => {
        set({ connected: false })
        if (conexaoIniciada) reconnectTimer = setTimeout(open, Math.min(30_000, 1000 * 2 ** retries++))
      }
      ws.onerror = () => ws?.close()
    }

    open()
    // Sem cleanup de propósito: o socket acompanha a página, não o componente.
  },

  abrirTranscript: (agentId, nome, silencioso = false) => {
    // O refresh periódico é silencioso: esvaziar a lista para recarregar
    // desmontava os itens e jogava o scroll de volta pro topo.
    if (!silencioso || get().transcript?.agentId !== agentId) {
      set({ transcript: { agentId, nome, entradas: [] }, carregandoTranscript: true })
    }
    enviarWs({ type: 'TRANSCRIPT', agentId })
  },

  fecharTranscript: () => set({ transcript: null }),
}))
