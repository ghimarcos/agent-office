import { useOfficeStore, type AmostraEntrega } from '@/store/useOfficeStore'
import type { OfficeState, UsoState } from '@/types/state'
import { estimarEntrega } from './ritmoEntrega'
import { estaAtivo } from './estadoAgente'
import { conclusoesDeHoje, type Conclusao } from './conclusoes'
import { compacto, duracao, hora, inteiro, nomeModelo, porcento, quantas } from './formato'

const SEM_AMOSTRAS: AmostraEntrega[] = []
const SEM_CONCLUSOES: Conclusao[] = []

interface Indicador {
  rotulo: string
  valor: string
  detalhe: string
}

function Cartao({ rotulo, valor, detalhe }: Indicador) {
  return (
    <div className="indicador">
      <span className="indicador-rotulo">{rotulo}</span>
      <span className="indicador-valor">{valor}</span>
      <span className="indicador-detalhe">{detalhe}</span>
    </div>
  )
}

function agentes(sessao: OfficeState): Indicador {
  const ativos = sessao.agents.filter((a) => estaAtivo(a.status)).length
  const pensando = sessao.agents.filter((a) => a.status === 'checkpoint').length
  const concluidos = sessao.agents.filter((a) => a.status === 'done').length
  // Rótulos curtos: em 1280 px os sete cartões dividem 940 px e um rótulo longo encurtaria.
  return {
    rotulo: 'Agentes ativos',
    valor: `${ativos} de ${sessao.agents.length}`,
    detalhe: `${pensando} pensando · ${concluidos} concluídos`,
  }
}

function tarefas(sessao: OfficeState, amostras: AmostraEntrega[], agora: number): Indicador {
  if (!sessao.tasks.length) return { rotulo: 'Tarefas', valor: '—', detalhe: 'sem tarefas registradas' }
  const e = estimarEntrega(sessao.tasks, amostras, sessao.tarefasDesde, agora)
  const prazo = e.faltaMs === 0 ? 'todas concluídas' : e.faltaMs === null ? 'prazo: calculando…' : `entrega em ~${duracao(e.faltaMs)}`
  return { rotulo: 'Tarefas', valor: `${e.feitas}/${e.total}`, detalhe: prazo }
}

function tokens(uso: UsoState | null, sessao: OfficeState): Indicador {
  const r = uso?.sessoes[sessao.sessionId]
  if (!uso || uso.indexando) return { rotulo: 'Tokens da conversa', valor: '…', detalhe: 'indexando o consumo' }
  if (!r) return { rotulo: 'Tokens da conversa', valor: '—', detalhe: 'nenhum consumo registrado' }
  return { rotulo: 'Tokens da conversa', valor: compacto(r.total), detalhe: `${inteiro(r.mensagens)} mensagens` }
}

function reset(uso: UsoState | null, agora: number): Indicador {
  const fim = uso?.bloco ? Date.parse(uso.bloco.fim) : NaN
  if (!uso || uso.indexando) return { rotulo: 'Reset da janela 5 h', valor: '…', detalhe: 'indexando o consumo' }
  if (!(fim > agora)) return { rotulo: 'Reset da janela 5 h', valor: '—', detalhe: 'sem janela aberta' }
  return { rotulo: 'Reset da janela 5 h', valor: duracao(fim - agora), detalhe: `às ${hora(fim)} (estimativa)` }
}

function modelo(uso: UsoState | null): Indicador {
  const lider = uso?.modelos[0]
  if (!uso || uso.indexando) return { rotulo: 'Modelo mais usado', valor: '…', detalhe: 'indexando o consumo' }
  if (!lider) return { rotulo: 'Modelo mais usado', valor: '—', detalhe: 'nenhum consumo em 30 dias' }
  const total = uso.modelos.reduce((s, m) => s + m.tokens, 0)
  return { rotulo: 'Modelo mais usado', valor: nomeModelo(lider.modelo), detalhe: `${porcento(total ? lider.tokens / total : 0)} dos tokens · 30 dias` }
}

function arquivos(sessao: OfficeState): Indicador {
  const lista = sessao.arquivos ?? []
  const editados = lista.filter((f) => f.edicoes > 0).length
  return { rotulo: 'Arquivos tocados', valor: inteiro(lista.length), detalhe: `${inteiro(editados)} editados · ${inteiro((sessao.ativos ?? []).length)} em uso agora` }
}

function conclusoes(lista: Conclusao[], agora: number): Indicador {
  const { total, finais, ultima } = conclusoesDeHoje(lista, agora)
  if (!total || !ultima) return { rotulo: 'Conclusões hoje', valor: '0', detalhe: 'nenhuma registrada ainda' }
  return {
    rotulo: 'Conclusões hoje',
    valor: inteiro(total),
    detalhe: `${quantas(finais, 'entrega final', 'entregas finais')} · última às ${hora(Date.parse(ultima.at))}`,
  }
}

/** A linha de números do topo do Painel. */
export function IndicadoresPainel({ sessao, agora }: { sessao: OfficeState; agora: number }) {
  const uso = useOfficeStore((s) => s.uso)
  const amostras = useOfficeStore((s) => s.amostras[sessao.sessionId]) ?? SEM_AMOSTRAS
  const registro = useOfficeStore((s) => s.conclusoes[sessao.sessionId]) ?? SEM_CONCLUSOES
  const lista = [
    agentes(sessao), tarefas(sessao, amostras, agora), tokens(uso, sessao), reset(uso, agora),
    modelo(uso), arquivos(sessao), conclusoes(registro, agora),
  ]
  return (
    <div className="indicadores">
      {lista.map((i) => <Cartao key={i.rotulo} {...i} />)}
    </div>
  )
}
