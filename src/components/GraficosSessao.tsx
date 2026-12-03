import type { ReactNode } from 'react'
import { useOfficeStore, type AmostraEntrega } from '@/store/useOfficeStore'
import type { OfficeAgent, OfficeDepartamento, OfficeState, ResumoSessaoUso, UsoState } from '@/types/state'
import { GraficoTarefas } from './GraficoAoVivo'
import { GraficoAcoesTempo } from './GraficoAcoesTempo'
import { BarrasHorizontais, type LinhaBarra } from './BarrasHorizontais'
import { Indexando } from './Indexando'
import { esforcoPorDepartamento, resumoEsforco, resumoTokens, tokensPorAgente } from './graficosDados'
import { estimarEntrega, type Estimativa } from './ritmoEntrega'
import { compacto, decimal, duracao, inteiro, porcento, quantas } from './formato'

/**
 * Os quatro gráficos da sessão, em cartões: tarefas concluídas no tempo, ações por
 * agente no tempo, esforço por departamento e tokens por agente. Cada um tem título,
 * legenda quando há mais de uma série, eixo legível, tabela e uma frase que o resume.
 */

const SEM_AMOSTRAS: AmostraEntrega[] = []
const ALTURA_TAREFAS = 96
/** As leituras ficam mais claras que as edições, na mesma cor do departamento. */
const OPACIDADE_LEITURAS = 0.4

interface Props {
  sessao: OfficeState
  agentes: OfficeAgent[]
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
  resumo: ResumoSessaoUso | undefined
  agora: number
}

function Cartao({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: ReactNode }) {
  return (
    <section className="grafico-cartao">
      <header className="grafico-cabeca">
        <h3>{titulo}</h3>
        <span className="bloco-resumo">{subtitulo}</span>
      </header>
      {children}
    </section>
  )
}

function fraseTarefas(e: Estimativa): string {
  if (e.faltaMs === 0) return `Todas as ${inteiro(e.total)} tarefas concluídas.`
  const feitas = `${inteiro(e.feitas)} de ${inteiro(e.total)} concluídas`
  if (e.faltaMs === null || e.ritmoPorHora === null) return `${feitas} · ritmo ainda sem medida (aparece após a 1ª conclusão observada)`
  return `${feitas} · ${decimal(e.ritmoPorHora)} tarefas/h · entrega em ~${duracao(e.faltaMs)}`
}

function CartaoTarefas({ sessao, agora }: { sessao: OfficeState; agora: number }) {
  const amostras = useOfficeStore((s) => s.amostras[sessao.sessionId]) ?? SEM_AMOSTRAS
  return (
    <Cartao titulo="Tarefas concluídas" subtitulo="ao longo desta sessão, em degraus">
      <GraficoTarefas sessao={sessao} amostras={amostras} agora={agora} semTitulo altura={ALTURA_TAREFAS} />
      {sessao.tasks.length > 0 && (
        <p className="grafico-frase">{fraseTarefas(estimarEntrega(sessao.tasks, amostras, sessao.tarefasDesde, agora))}</p>
      )}
    </Cartao>
  )
}

function CartaoEsforco({ agentes, deptos }: { agentes: OfficeAgent[]; deptos: Map<string, OfficeDepartamento> }) {
  const linhas = esforcoPorDepartamento(agentes, deptos)
  const barras: LinhaBarra[] = linhas.map((d) => ({
    chave: d.chave,
    nome: d.nome,
    cor: d.cor,
    segmentos: [
      { valor: d.edicoes, opacidade: 1, rotulo: 'edições' },
      { valor: d.leituras, opacidade: OPACIDADE_LEITURAS, rotulo: 'leituras' },
    ],
    valor: `${inteiro(d.edicoes)} ed · ${inteiro(d.leituras)} leit`,
    dica: [`${quantas(d.edicoes, 'edição', 'edições')} · ${quantas(d.leituras, 'leitura', 'leituras')}`, d.nome],
  }))
  return (
    <Cartao titulo="Esforço por departamento" subtitulo="leituras e edições de todos os agentes, na cor de cada área">
      <div className="legenda-grafico">
        <span><i className="amostra" style={{ background: 'var(--muted)' }} />edições (cheio)</span>
        <span><i className="amostra" style={{ background: 'var(--muted)', opacity: OPACIDADE_LEITURAS }} />leituras (claro)</span>
      </div>
      {barras.length
        ? <BarrasHorizontais
            linhas={barras} descricao={`Edições e leituras por departamento: ${linhas.map((d) => `${d.nome} ${d.edicoes} e ${d.leituras}`).join(', ')}`}
            tabela={{ colunas: ['Departamento', 'Edições', 'Leituras'], linhas: linhas.map((d) => [d.nome, inteiro(d.edicoes), inteiro(d.leituras)]) }}
          />
        : <p className="vazio">Nenhuma leitura ou edição vista ainda.</p>}
      <p className="grafico-frase">{resumoEsforco(linhas)}</p>
    </Cartao>
  )
}

function CartaoTokens({ agentes, cores, resumo, uso }: {
  agentes: OfficeAgent[]
  cores: Map<string, string>
  resumo: ResumoSessaoUso | undefined
  uso: UsoState | null
}) {
  const linhas = tokensPorAgente(agentes, cores, resumo)
  const total = linhas.reduce((s, l) => s + l.tokens, 0)
  const parte = (t: number) => porcento(total ? t / total : 0)
  const barras: LinhaBarra[] = linhas.map((l) => ({
    chave: l.id,
    nome: l.nome,
    cor: l.cor,
    segmentos: [{ valor: l.tokens, opacidade: 1, rotulo: 'tokens' }],
    valor: `${compacto(l.tokens)} · ${parte(l.tokens)}`,
    dica: [`${compacto(l.tokens)} tokens`, `${l.nome} · ${parte(l.tokens)} da conversa`],
  }))
  const indexando = !uso || uso.indexando
  return (
    <Cartao titulo="Tokens por agente" subtitulo="todas as chamadas de cada papel nesta conversa">
      {indexando && <Indexando uso={uso} />}
      {!indexando && (barras.length
        ? <BarrasHorizontais
            linhas={barras} descricao={`Tokens por agente: ${linhas.map((l) => `${l.nome} ${compacto(l.tokens)}`).join(', ')}`}
            tabela={{ colunas: ['Agente', 'Tokens', 'Parte'], linhas: linhas.map((l) => [l.nome, inteiro(l.tokens), parte(l.tokens)]) }}
          />
        : <p className="vazio">Nenhum consumo indexado para os agentes desta conversa.</p>)}
      {!indexando && <p className="grafico-frase">{resumoTokens(linhas)}</p>}
    </Cartao>
  )
}

export function GraficosSessao({ sessao, agentes, cores, deptos, resumo, agora }: Props) {
  const uso = useOfficeStore((s) => s.uso)
  return (
    <section>
      <h2 className="painel-titulo">Gráficos da sessão <small>tarefas, ritmo por agente, esforço por área e tokens</small></h2>
      <div className="graficos">
        <CartaoTarefas sessao={sessao} agora={agora} />
        <Cartao titulo="Ações por agente ao longo do tempo" subtitulo="colunas empilhadas por fatia de tempo, uma cor por agente">
          <GraficoAcoesTempo agentes={agentes} cores={cores} agora={agora} />
        </Cartao>
        <CartaoEsforco agentes={agentes} deptos={deptos} />
        <CartaoTokens agentes={agentes} cores={cores} resumo={resumo} uso={uso} />
      </div>
    </section>
  )
}
