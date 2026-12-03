import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import { OfficeScene } from './office/OfficeScene'
import { bus } from './office/bus'
import { useOfficeStore } from './store/useOfficeStore'
import { PainelTranscript } from './components/PainelTranscript'
import { Entrega } from './components/Entrega'
import { GraficoAoVivo } from './components/GraficoAoVivo'
import { PainelUso } from './components/PainelUso'
import { Modelos } from './components/Modelos'
import { Historico } from './components/Historico'
import { CheckConclusao } from './components/CheckConclusao'
import { Painel } from './components/Painel'
import { Observations } from './components/Observations'
import { Planner } from './components/Planner'
import { AlternadorModo } from './components/AlternadorModo'
import { useModoVisao, type ModoVisao } from './components/modoVisao'
import { COR_ESTADO, ROTULO_ESTADO } from './components/estadoAgente'

/**
 * O jogo Phaser vive fora do React de propósito.
 *
 * Em StrictMode o efeito roda duas vezes; como `game.destroy()` do Phaser é
 * adiado para o próximo frame, o destroy do primeiro jogo chegava depois da
 * criação do segundo e levava o canvas junto — tela preta.
 *
 * E fica no `window`, não no escopo do módulo: o HMR troca o módulo e zeraria
 * uma variável de módulo, nascendo um segundo jogo por cima do primeiro.
 */
declare global {
  interface Window { __agentOfficeGame?: Phaser.Game }
}

/** Em desenvolvimento, derruba o jogo antes do módulo ser trocado. */
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.__agentOfficeGame?.destroy(true)
    window.__agentOfficeGame = undefined
  })
}

/** Projeto sem logo próprio (nem no registro, nem na pasta) usa este. */
const LOGO_PADRAO = '/logo-padrao.svg'

/**
 * No Painel o jogo dorme: o canvas fica escondido e não precisa desenhar. Só depois
 * de carregado — dormir no meio do carregamento dos sprites atrasaria a sala.
 */
function useLoopDoJogo(modo: ModoVisao, pronto: boolean) {
  useEffect(() => {
    const jogo = window.__agentOfficeGame
    if (!jogo || !pronto) return
    if (modo === 'painel') jogo.loop.sleep()
    else jogo.loop.wake()
  }, [modo, pronto])
}

export default function App() {
  const palco = useRef<HTMLDivElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [carga, setCarga] = useState<{ pronto: boolean; progresso: number }>({ pronto: false, progresso: 0 })
  const [modo, trocarModo] = useModoVisao()
  useLoopDoJogo(modo, carga.pronto)

  const {
    sessions, selectedId, connected, transcript,
    connect, select, abrirTranscript,
  } = useOfficeStore()
  const atual = sessions.find((s) => s.sessionId === selectedId) ?? null

  useEffect(() => { connect() }, [connect])

  // Phaser sobe uma vez só, e fica de pé enquanto a página viver.
  //
  // Só sobe depois que a div tem tamanho de verdade. Se subir enquanto o
  // layout ainda está em 0x0, o WebGL cria um framebuffer inválido
  // ("Incomplete Attachment") e o renderer nunca se recupera — tela preta.
  useEffect(() => {
    if (window.__agentOfficeGame) return
    let cancelado = false

    const tentar = () => {
      if (cancelado || window.__agentOfficeGame) return
      const div = palco.current
      if (!div || div.offsetWidth < 2 || div.offsetHeight < 2) {
        requestAnimationFrame(tentar)
        return
      }
      window.__agentOfficeGame = new Phaser.Game({
        type: Phaser.AUTO,
        parent: div,
        backgroundColor: '#120e18',
        pixelArt: true,
        audio: { noAudio: true },
        // setTimeout continua andando em aba de fundo; o rAF é congelado.
        fps: { forceSetTimeOut: true },
        scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
        scene: [new OfficeScene()],
      })
    }

    requestAnimationFrame(tentar)
    return () => { cancelado = true }
  }, [])

  useEffect(() => { bus.aoCarregar((pronto, progresso) => setCarga({ pronto, progresso })) }, [])

  // Clique no bonequino abre o transcript daquele especialista.
  useEffect(() => {
    bus.aoClicar((agent) => {
      if (!agent.agentId) {
        setAviso(`${agent.name} ainda não foi acionado nesta demanda.`)
        setTimeout(() => setAviso(null), 3200)
        return
      }
      abrirTranscript(agent.agentId, agent.name)
    })
  }, [abrirTranscript])

  // Cada snapshot vai pro bus; a cena consome quando estiver de pé.
  useEffect(() => {
    bus.publicar({
      agents: atual?.agents ?? null,
      logo: atual?.logo ?? LOGO_PADRAO,
      departamentos: atual?.departamentos ?? [],
      tarefas: atual?.tasks ?? [],
      ceo: atual?.ceo ?? { nome: 'CEO', ideias: [] },
    })
  }, [atual])

  return (
    <div className="app">
      <header className="topo">
        <img className="logo" src={atual?.logo ?? LOGO_PADRAO} alt="" />
        <h1>{atual ? atual.project : 'Agent Office'}</h1>
        {atual?.branch && <span className="branch">branch {atual.branch}</span>}
        <span className="espaco" />
        <AlternadorModo modo={modo} aoTrocar={trocarModo} />
        <div className="servicos">
          {atual?.services.map((sv) => (
            <span className="servico" key={sv.port}>
              <i className={`ponto ${sv.up ? 'up' : ''}`} />
              {sv.label} :{sv.port}
            </span>
          ))}
        </div>
        <span className="conexao">
          <i className={`ponto ${connected ? 'up' : ''}`} />
          {connected ? 'transporte local conectado' : 'reconectando…'}
        </span>
      </header>

      {/* O Painel tem a própria faixa de sessões, com números; as abas são do Escritório. */}
      {sessions.length > 1 && modo === 'escritorio' && (
        <nav className="abas">
          {sessions.map((s) => (
            <button
              key={s.sessionId}
              className={`aba ${s.sessionId === selectedId ? 'ativa' : ''}`}
              onClick={() => select(s.sessionId)}
            >
              <i className="ponto" style={{ background: s.status === 'running' ? 'var(--busy)' : 'var(--off)' }} />
              {s.project}
            </button>
          ))}
        </nav>
      )}

      <div className="corpo">
        {/* O palco nunca sai da árvore nem encolhe a 0x0 (WebGL quebra e a tela fica
            preta): no Painel ele só fica invisível, do mesmo tamanho, por baixo. */}
        <div className="area">
          <div className={`palco ${modo === 'painel' ? 'oculto' : ''}`} ref={palco} aria-hidden={modo === 'painel'}>
            {!carga.pronto && connected && (
              <div className="carregando">
                <div className="barra"><i style={{ width: `${Math.round(carga.progresso * 100)}%` }} /></div>
                <span>montando o escritório… {Math.round(carga.progresso * 100)}%</span>
                {document.hidden && <small>o navegador pausa a animação em aba de fundo</small>}
              </div>
            )}
          </div>
          {modo === 'painel' && (atual ? <Painel sessao={atual} /> : <Observations />)}
          {aviso && <div className="toast">{aviso}</div>}
          <CheckConclusao sessao={atual} />
          {!connected && modo === 'escritorio' && (
            <div className="aviso">
              <div>Sem conexão com o watcher.</div>
              <div>Confira se o <code>npm run dev</code> está rodando.</div>
            </div>
          )}
        </div>

        {transcript ? (
          <PainelTranscript />
        ) : (
          <aside className="lateral">
            {atual && <Planner />}
            {!atual && modo === 'escritorio' && <Observations compact />}
            {!atual && modo === 'painel' && <p className="vazio">Selecione um cartão para ver contexto, uso, custos e reset. Sem aceite automático de tarefas.</p>}
            {atual && <>
            <h2>Time</h2>
            {atual?.agents.map((a) => (
              <div
                className={`papel ${a.role !== 'orquestrador' && a.agentId ? 'clicavel' : ''}`}
                key={a.id}
                onClick={() => a.role !== 'orquestrador' && a.agentId && abrirTranscript(a.agentId, a.name)}
              >
                <span className="nome">{a.name}</span>
                <span className="estado" style={{ color: COR_ESTADO[a.status] }}>
                  {ROTULO_ESTADO[a.status]}
                </span>
                {a.detail && <span className="oque">{a.tool} · {a.detail}</span>}
              </div>
            )) ?? <p className="vazio">Nenhuma sessão ativa.</p>}

            <h2>Tarefas da demanda</h2>
            {atual?.tasks.length
              ? atual.tasks.map((t) => (
                  <div className={`tarefa ${t.status}`} key={t.id}>
                    <span className="marca">
                      {t.status === 'completed' ? '✓' : t.status === 'in_progress' ? '◐' : '○'}
                    </span>
                    <span className="texto">{t.subject}</span>
                  </div>
                ))
              : <p className="vazio">Nenhuma tarefa registrada nesta sessão.</p>}

            {/* No Painel a entrega e o gráfico de tarefas já estão na página; sobra o de tokens. */}
            {modo === 'escritorio' && <Entrega sessao={atual} />}
            <GraficoAoVivo sessao={atual} soTokens={modo === 'painel'} />
            <PainelUso sessao={atual} />
            <Modelos />
            <Historico selecionada={selectedId} />

            <p className="dica">Clique num bonequino para ver o que ele está pensando e fazendo.</p>
            </>}
          </aside>
        )}
      </div>
    </div>
  )
}
