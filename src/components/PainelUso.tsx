import { useOfficeStore } from '@/store/useOfficeStore'
import type { BlocoUso, OfficeState, ResumoSessaoUso, UsoState } from '@/types/state'
import { Indexando } from './Indexando'
import { compacto, duracao, hora, inteiro, nomeModelo, porcento } from './formato'
import { useAgora } from './hooks'

/** A contagem regressiva anda de segundo em segundo. */
const PASSO_MS = 1000
const BLOCO_MS = 5 * 60 * 60_000

const PARTES: { chave: keyof ResumoSessaoUso['tokens']; rotulo: string }[] = [
  { chave: 'entrada', rotulo: 'Entrada' },
  { chave: 'saida', rotulo: 'Saída' },
  { chave: 'cacheEscrito', rotulo: 'Cache escrito' },
  { chave: 'cacheLido', rotulo: 'Cache lido' },
]

function TokensDaConversa({ resumo }: { resumo: ResumoSessaoUso | undefined }) {
  if (!resumo) return <p className="vazio">Nenhum consumo registrado nesta sessão.</p>
  const detalhe = [
    `${inteiro(resumo.mensagens)} mensagens`,
    resumo.modeloPrincipal ? nomeModelo(resumo.modeloPrincipal) : null,
    `desde ${hora(Date.parse(resumo.inicio))}`,
  ].filter(Boolean).join(' · ')
  return (
    <div className="cartao">
      <div className="numero-grande">{compacto(resumo.total)} <small>tokens</small></div>
      <div className="secundario">{detalhe}</div>
      <table className="quebra">
        <tbody>
          {PARTES.map(({ chave, rotulo }) => (
            <tr key={chave}>
              <th>{rotulo}</th>
              <td>{compacto(resumo.tokens[chave])}</td>
              <td className="parte">{resumo.total ? porcento(resumo.tokens[chave] / resumo.total) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const NOTA_LIMITE = 'Estimativa no estilo do ccusage: janelas de 5 h a partir da hora cheia da 1ª mensagem. ' +
  'O limite real do plano não fica gravado no disco.'

function LimiteDeUso({ bloco, agora }: { bloco: BlocoUso | null; agora: number }) {
  const fim = bloco ? Date.parse(bloco.fim) : NaN
  if (!bloco || !(fim > agora)) {
    return (
      <div className="cartao">
        <div className="secundario">Sem janela aberta.</div>
        <p className="nota">{NOTA_LIMITE}</p>
      </div>
    )
  }
  const inicio = Date.parse(bloco.inicio)
  const decorrido = Math.min(1, Math.max(0, (agora - inicio) / BLOCO_MS))
  return (
    <div className="cartao">
      <div className="secundario">Reseta em</div>
      <div className="numero-grande">{duracao(fim - agora)}</div>
      <div className="secundario">às {hora(fim)} · janela aberta às {hora(inicio)}</div>
      <div className="medidor janela" role="progressbar" aria-label="Tempo decorrido da janela de 5 h"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(decorrido * 100)}>
        <i style={{ width: porcento(decorrido) }} />
      </div>
      <div className="linha-valor">
        <span>Gasto na janela</span>
        <span><strong>{compacto(bloco.tokens)}</strong> tokens · {inteiro(bloco.mensagens)} msgs</span>
      </div>
      <p className="nota">{NOTA_LIMITE}</p>
    </div>
  )
}

function conteudo(uso: UsoState | null, sessao: OfficeState | null, agora: number) {
  if (!uso || uso.indexando) return { tokens: <Indexando uso={uso} />, limite: <Indexando uso={uso} /> }
  return {
    tokens: sessao
      ? <TokensDaConversa resumo={uso.sessoes[sessao.sessionId]} />
      : <p className="vazio">Nenhuma sessão selecionada.</p>,
    limite: <LimiteDeUso bloco={uso.bloco} agora={agora} />,
  }
}

/** Tokens da conversa selecionada e a janela de 5 h aberta agora. */
export function PainelUso({ sessao }: { sessao: OfficeState | null }) {
  const uso = useOfficeStore((s) => s.uso)
  const agora = useAgora(PASSO_MS)
  const { tokens, limite } = conteudo(uso, sessao, agora)
  return (
    <>
      <h2>Tokens desta conversa</h2>
      {tokens}
      <h2>Limite de uso</h2>
      {limite}
    </>
  )
}
