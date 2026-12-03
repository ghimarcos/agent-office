import { useState } from 'react'
import type { ArquivoAtivo, ArquivoTocado, OfficeDepartamento } from '@/types/state'
import { Avatar } from './PainelPecas'
import { MarcaAcao } from './MarcaAcao'
import { COR_SEM_DEPTO, arquivosDaVisao, nomeDe, pastaDe, type LinhaArquivo } from './painelDados'
import { hora, horaCompleta, inteiro, quantas } from './formato'

/** Quantos arquivos aparecem antes do "mostrar mais", e quantos cada clique acrescenta. */
const LIMITE_INICIAL = 40
const PASSO_MAIS = 40
/** Cabem quatro círculos na coluna; com mais agentes, três e um "+N". */
const MAX_AVATARES = 4
const FERRAMENTAS_DE_EDICAO = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

interface Props {
  arquivos: ArquivoTocado[]
  ativos: ArquivoAtivo[]
  filtro: string | null
  nomes: Map<string, string>
  cores: Map<string, string>
  deptos: Map<string, OfficeDepartamento>
}

interface Grupo { pasta: string; linhas: LinhaArquivo[] }

/** Agrupa por pasta sem perder a ordem: a pasta tocada mais recentemente vem primeiro. */
function agrupar(linhas: LinhaArquivo[]): Grupo[] {
  const grupos = new Map<string, LinhaArquivo[]>()
  for (const l of linhas) grupos.set(pastaDe(l.caminho), [...(grupos.get(pastaDe(l.caminho)) ?? []), l])
  return [...grupos].map(([pasta, ls]) => ({ pasta, linhas: ls }))
}

function LinhaMapa({ linha, ativos, mostrarPasta, props }: {
  linha: LinhaArquivo
  ativos: ArquivoAtivo[]
  mostrarPasta: boolean
  props: Props
}) {
  const d = linha.departamento ? props.deptos.get(linha.departamento) : undefined
  const cor = d?.cor ?? COR_SEM_DEPTO
  const t = Date.parse(linha.ultimoToque)
  const visiveis = linha.agentes.length > MAX_AVATARES ? linha.agentes.slice(0, MAX_AVATARES - 1) : linha.agentes
  const escondidos = linha.agentes.length - visiveis.length
  return (
    <li className={`arquivo ${ativos.length ? 'ativo' : ''}`}>
      <i className="arquivo-barra" style={{ background: cor }} />
      <span className="arquivo-nome" title={linha.caminho}>
        <strong>{nomeDe(linha.caminho)}</strong>
        {mostrarPasta && <small>{pastaDe(linha.caminho) || '(raiz do projeto)'}</small>}
        {ativos.map((a) => (
          <span className="selo-agente" key={a.agente}>
            <i className="pulso" style={{ background: props.cores.get(a.agente) }} />
            {props.nomes.get(a.agente) ?? a.agente} {FERRAMENTAS_DE_EDICAO.has(a.tool) ? 'editando' : 'lendo'}
          </span>
        ))}
      </span>
      <span className="arquivo-depto">{d?.nome ?? 'sem departamento'}</span>
      <span className="arquivo-contagem">
        <span title={`${linha.leituras} leituras`}><MarcaAcao marca="leitura" cor={cor} />{inteiro(linha.leituras)}</span>
        <span title={`${linha.edicoes} edições`}><MarcaAcao marca="edicao" cor={cor} />{inteiro(linha.edicoes)}</span>
      </span>
      <span className="arquivo-agentes">
        {visiveis.map((id) => (
          <Avatar key={id} nome={props.nomes.get(id) ?? id} cor={props.cores.get(id) ?? COR_SEM_DEPTO} pequeno />
        ))}
        {escondidos > 0 && (
          <span className="arquivo-mais" title={linha.agentes.slice(visiveis.length).map((id) => props.nomes.get(id) ?? id).join(', ')}>
            +{escondidos}
          </span>
        )}
      </span>
      <time title={horaCompleta(t)}>{hora(t)}</time>
    </li>
  )
}

/** Os arquivos tocados na sessão: quem está mexendo agora no topo, o resto por pasta. */
export function MapaArquivos(props: Props) {
  const { arquivos, ativos, filtro, nomes } = props
  const [limite, setLimite] = useState(LIMITE_INICIAL)
  const linhas = arquivosDaVisao(arquivos, filtro)
  const ativosDaVisao = filtro ? ativos.filter((a) => a.agente === filtro) : ativos
  const ativosDe = (caminho: string) => ativosDaVisao.filter((a) => a.caminho === caminho)
  const emUso = linhas.filter((l) => ativosDe(l.caminho).length)
  const resto = linhas.filter((l) => !ativosDe(l.caminho).length)
  const grupos = agrupar(resto.slice(0, limite))
  const editados = linhas.filter((l) => l.edicoes > 0).length

  return (
    <section className="bloco mapa">
      <header className="bloco-topo">
        <h3>Mapa de arquivos</h3>
        <span className="bloco-resumo">
          {quantas(linhas.length, 'arquivo', 'arquivos')} · {quantas(editados, 'editado', 'editados')} · {inteiro(emUso.length)} em uso agora
        </span>
        <span className="legenda-mini">
          <MarcaAcao marca="leitura" cor="var(--muted)" /> leituras
          <MarcaAcao marca="edicao" cor="var(--muted)" /> edições
        </span>
      </header>

      {!linhas.length && (
        <p className="vazio">
          {filtro ? `${nomes.get(filtro) ?? filtro} ainda não tocou em nenhum arquivo.` : 'Nenhum arquivo tocado ainda nesta sessão.'}
        </p>
      )}

      {emUso.length > 0 && (
        <div className="mapa-grupo em-uso">
          <div className="mapa-pasta">Mexendo agora</div>
          <ul>{emUso.map((l) => <LinhaMapa key={l.caminho} linha={l} ativos={ativosDe(l.caminho)} mostrarPasta props={props} />)}</ul>
        </div>
      )}

      <div className="mapa-colunas">
        {grupos.map((g) => (
          <div className="mapa-grupo" key={g.pasta}>
            <div className="mapa-pasta">{g.pasta || '(raiz do projeto)'}</div>
            <ul>{g.linhas.map((l) => <LinhaMapa key={l.caminho} linha={l} ativos={[]} mostrarPasta={false} props={props} />)}</ul>
          </div>
        ))}
      </div>

      {resto.length > limite && (
        <button type="button" className="botao-mais" onClick={() => setLimite(limite + PASSO_MAIS)}>
          mostrar mais {inteiro(Math.min(PASSO_MAIS, resto.length - limite))} de {inteiro(resto.length - limite)} restantes
        </button>
      )}
    </section>
  )
}
