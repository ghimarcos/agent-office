import { useState } from 'react'
import { useOfficeStore } from '../store/useOfficeStore'
import './observations.css'
import type { Etapa, TipoEtapa } from '../planner/types'

const TIPO: Record<TipoEtapa, string> = {
  mecanica: 'mecânica',
  implementar: 'implementar',
  arriscada: 'arriscada',
  revisar: 'revisar',
  planejar: 'planejar',
}

const ESTADO_ETAPA: Record<Etapa['estado'], string> = {
  carimbada: 'Na fila do agente',
  executando: 'Fazendo',
  auditando: 'Em auditoria',
  aprovada: 'Aprovada na auditoria',
  reprovada: 'Reprovada na auditoria',
  falhou: 'Falhou',
  cancelada: 'Cancelada',
}

function EtapaAgente({ etapa, despacho, connected, cancelar }: { etapa: Etapa; despacho: boolean; connected: boolean; cancelar: () => void }) {
  const andando = etapa.estado === 'carimbada' || etapa.estado === 'executando' || etapa.estado === 'auditando'
  return <div className={`obs-etapa obs-etapa-${etapa.estado}`}>
    <p>Carimbo {etapa.carimbo.provedor} {etapa.carimbo.modelo} · {etapa.carimbo.esforco}. Auditoria {etapa.carimboAuditoria.provedor} {etapa.carimboAuditoria.modelo} · {etapa.carimboAuditoria.esforco}. Escrita em {etapa.escrita.join(', ')}.</p>
    <p role="status"><strong>{ESTADO_ETAPA[etapa.estado]}</strong>
      {etapa.estado === 'executando' && ` · ${etapa.carimbo.provedor} trabalhando`}
      {etapa.estado === 'auditando' && ` · ${etapa.carimboAuditoria.provedor} conferindo`}
      {etapa.estado === 'carimbada' && !despacho && ' · despacho desligado neste servidor'}
    </p>
    {etapa.relato && <details><summary>Relato de quem fez</summary><pre className="obs-message-text">{etapa.relato}</pre></details>}
    {etapa.parecer && <details open={etapa.estado === 'reprovada'}><summary>Parecer do auditor</summary><pre className="obs-message-text">{etapa.parecer}</pre></details>}
    {etapa.erro && <details open><summary>Erro</summary><pre className="obs-warning">{etapa.erro}</pre></details>}
    {andando && <div className="obs-actions"><button type="button" disabled={!connected} onClick={cancelar}>Cancelar etapa</button></div>}
  </div>
}

const ERRO: Record<string, string> = {
  'invalid-text': 'A fala veio vazia ou passou do limite.',
  'invalid-manifest': 'O kit precisa de pastas e skills com nome e caminho.',
  'unknown-demand': 'Não achei essa demanda.',
  'pending-folder': 'A pasta ainda não está no kit.',
  'not-draft': 'Essa demanda já saiu do rascunho.',
  capacity: 'O quadro chegou no limite de demandas.',
  'invalid-command': 'Comando do planner recusado.',
  'unknown-step': 'Não achei essa etapa.',
  'step-finished': 'Essa etapa já terminou.',
  'invalid-request': 'Não consegui anotar.',
  disconnected: 'Transporte desconectado. A demanda não foi anotada.',
  rejected: 'O estagiário recusou a anotação.',
}

export function Planner() {
  const { planner, plannerFala, plannerErro, plannerCommand, connected } = useOfficeStore()
  const [linhas, setLinhas] = useState('')
  const [skills, setSkills] = useState('')
  const [fala, setFala] = useState('')
  const ouvindo = planner.espera === 'ouvindo'
  return <section className="obs-planner" aria-label="Planner e estagiário">
    <h3>Estagiário</h3>
    <p className={ouvindo ? 'obs-escuta ouvindo' : 'obs-escuta'} role="status">
      {ouvindo ? 'Microfone aberto. Pode falar.' : 'Em espera. Microfone fechado.'} Atalho {planner.atalho}.
    </p>
    <p className="obs-muted">O Grok anota a demanda e para. O aceite é seu e acorda o agente do carimbo; outro provedor audita no fim. A espera global sobe com <code>npm run estagiario</code>, com o escritório em 127.0.0.1:4300.</p>
    <form onSubmit={(event) => {
      event.preventDefault()
      const pastas = linhas.split('\n').map((linha) => linha.trim()).filter(Boolean).map((linha) => {
        const corte = linha.indexOf('|')
        if (corte < 1) return null
        return { nome: linha.slice(0, corte).trim(), caminho: linha.slice(corte + 1).trim() }
      }).filter((pasta) => pasta !== null)
      plannerCommand({ action: 'manifesto', pastas, skills: skills.split(',').map((skill) => skill.trim()).filter(Boolean) })
    }}>
      <label>Pastas do kit, uma por linha, no formato nome | caminho
        <textarea value={linhas} onChange={(event) => setLinhas(event.target.value)} placeholder={'agent-office | C:\\codigo\\agent-office'} />
      </label>
      <label>Skills, separadas por vírgula
        <input value={skills} onChange={(event) => setSkills(event.target.value)} placeholder="react-patterns, vite-patterns" />
      </label>
      <button type="submit" disabled={!connected}>Montar kit</button>
    </form>
    {!!planner.manifesto.pastas.length && <p>Kit: {planner.manifesto.pastas.map((pasta) => pasta.nome).join(', ')}{planner.manifesto.skills.length ? ` · skills ${planner.manifesto.skills.join(', ')}` : ''}.</p>}
    <form onSubmit={(event) => {
      event.preventDefault()
      plannerCommand({ action: 'ouvir', texto: fala })
      setFala('')
    }}>
      <label>Fala para o estagiário
        <textarea value={fala} onChange={(event) => setFala(event.target.value)} placeholder="Renomear o botão de salvar no agent-office. Pronto quando o teste passar." />
      </label>
      <button type="submit" disabled={!connected || !fala.trim()}>Anotar demanda</button>
    </form>
    <p role="status">{plannerFala || (plannerErro ? ERRO[plannerErro] ?? 'Não consegui anotar.' : '')}</p>
    {!planner.demandas.length && <p className="obs-muted">Nenhum rascunho ainda.</p>}
    <div className="obs-grid">{planner.demandas.map((demanda) => {
      const etapa = planner.etapas.find((item) => item.demandaId === demanda.id)
      return <article className="obs-card" key={demanda.id}>
        <strong>{demanda.titulo}</strong>
        <p>{demanda.estado === 'rascunho' ? 'Rascunho' : demanda.estado === 'aceita' ? 'Aceita' : 'Recusada'} · {TIPO[demanda.tipo]}{demanda.pasta ? ` · ${demanda.pasta}` : ' · pasta pendente'}</p>
        <p className="obs-message-text">{demanda.pedido}</p>
        {demanda.criterio && <p>Pronto quando {demanda.criterio}</p>}
        {demanda.pergunta && <p className="obs-warning">{demanda.pergunta}</p>}
        {demanda.skill && <p>Skill {demanda.skill}</p>}
        {etapa && <EtapaAgente etapa={etapa} despacho={Boolean(planner.despacho)} connected={connected} cancelar={() => plannerCommand({ action: 'cancelar', id: etapa.id })} />}
        {demanda.estado === 'rascunho' && <div className="obs-actions">
          <button type="button" disabled={!connected || demanda.pastaPendente || Boolean(demanda.pergunta)} onClick={() => plannerCommand({ action: 'aceitar', id: demanda.id })}>Aceitar</button>
          <button type="button" disabled={!connected} onClick={() => plannerCommand({ action: 'recusar', id: demanda.id })}>Recusar</button>
        </div>}
      </article>
    })}</div>
    {!!planner.trilha.length && <details>
      <summary>Trilha ({planner.trilha.length})</summary>
      {planner.trilha.slice().reverse().map((evento) => <p key={evento.id}>{evento.autor} · {evento.tipo} · {evento.texto}</p>)}
    </details>}
  </section>
}
