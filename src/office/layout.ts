// Arranjo da sala: quantas mesas por fileira e quantas fileiras de estações cabem
// melhor no palco. Tela larga pede sala larga; a busca fica com o maior zoom.
import { CELL_W, CELL_H, MARGIN, WALL_H } from './palette'

// Células folgadas: o rótulo de cada mesa usa letra grande e precisa caber sem
// encostar no vizinho nem na mesa da fileira de cima.
export const CELULA_W = CELL_W + 124
export const CELULA_H = CELL_H + 124
export const ESTACAO_W = 150
export const ESTACAO_H = 165
/** Folga em volta da sala ao enquadrar a câmera. */
export const RESPIRO = 32
const LARGURA_MIN = 580
const MAX_COLUNAS = 6
const MAX_FILEIRAS_ESTACOES = 3
/** A sala de estar no fundo: sofá, poltronas, café e o espaço da etiqueta e dos balões do CEO. */
const SALA_DE_ESTAR = CELL_H + 80
/** Quanto a estação sobe a partir do fim da sua faixa — o pé do objeto. */
const PE_DA_ESTACAO = 26

export interface Arranjo {
  colunas: number
  fileiras: number
  estacoesPorFileira: number
  roomW: number
  roomH: number
}

function medir(nAgentes: number, nEstacoes: number, colunas: number, fileirasPedidas: number): Arranjo {
  const fileiras = Math.ceil(nAgentes / colunas)
  const estacoesPorFileira = fileirasPedidas ? Math.ceil(nEstacoes / fileirasPedidas) : 0
  const fileirasEst = estacoesPorFileira ? Math.ceil(nEstacoes / estacoesPorFileira) : 0
  return {
    colunas,
    fileiras,
    estacoesPorFileira,
    roomW: Math.max(Math.max(colunas * CELULA_W, estacoesPorFileira * ESTACAO_W) + MARGIN * 2, LARGURA_MIN),
    roomH: fileiras * CELULA_H + fileirasEst * ESTACAO_H + MARGIN * 2 + WALL_H + SALA_DE_ESTAR,
  }
}

/** O arranjo que deixa a sala maior no palco. Na dúvida (ganho < 1%), fica com o mais compacto. */
export function arranjar(nAgentes: number, nEstacoes: number, telaW: number, telaH: number): Arranjo {
  const maxColunas = Math.min(MAX_COLUNAS, Math.max(2, nAgentes))
  const maxFileirasEst = Math.min(MAX_FILEIRAS_ESTACOES, nEstacoes)
  let melhor = medir(nAgentes, nEstacoes, 2, maxFileirasEst ? 1 : 0)
  let zoomMelhor = 0
  for (let c = 2; c <= maxColunas; c++) {
    for (let r = maxFileirasEst ? 1 : 0; r <= maxFileirasEst; r++) {
      const a = medir(nAgentes, nEstacoes, c, r)
      const zoom = Math.min(telaW / (a.roomW + RESPIRO), telaH / (a.roomH + RESPIRO))
      if (zoom > zoomMelhor + 0.01) {
        melhor = a
        zoomMelhor = zoom
      }
    }
  }
  return melhor
}

/** Centro da mesa do i-ésimo especialista; as fileiras ficam centralizadas na sala. */
export function posicaoMesa(a: Arranjo, i: number): { x: number; y: number } {
  const inicioX = (a.roomW - a.colunas * CELULA_W) / 2
  return {
    x: inicioX + (i % a.colunas) * CELULA_W + CELULA_W / 2,
    y: Math.floor(i / a.colunas) * CELULA_H + MARGIN + WALL_H + CELULA_H / 2,
  }
}

/** Pé da k-ésima estação, logo abaixo das mesas; a última fileira incompleta fica centralizada. */
export function posicaoEstacao(a: Arranjo, k: number, total: number): { x: number; y: number } {
  const fileira = Math.floor(k / a.estacoesPorFileira)
  const naFileira = Math.min(a.estacoesPorFileira, total - fileira * a.estacoesPorFileira)
  const inicioX = (a.roomW - naFileira * ESTACAO_W) / 2
  const topo = MARGIN + WALL_H + a.fileiras * CELULA_H
  return {
    x: inicioX + (k % a.estacoesPorFileira) * ESTACAO_W + ESTACAO_W / 2,
    y: topo + fileira * ESTACAO_H + ESTACAO_H - PE_DA_ESTACAO,
  }
}
