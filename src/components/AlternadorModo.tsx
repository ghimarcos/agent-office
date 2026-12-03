import type { ModoVisao } from './modoVisao'

const OPCOES: { valor: ModoVisao; rotulo: string }[] = [
  { valor: 'escritorio', rotulo: 'Escritório' },
  { valor: 'painel', rotulo: 'Painel' },
]

/** Controle segmentado do topo: troca entre o escritório e o Painel. */
export function AlternadorModo({ modo, aoTrocar }: { modo: ModoVisao; aoTrocar: (modo: ModoVisao) => void }) {
  return (
    <div className="alternador" role="group" aria-label="Modo de visualização">
      {OPCOES.map((o) => (
        <button
          key={o.valor}
          type="button"
          className={modo === o.valor ? 'ativo' : ''}
          aria-pressed={modo === o.valor}
          onClick={() => aoTrocar(o.valor)}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  )
}
