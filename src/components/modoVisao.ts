// Qual visualização está na tela: o escritório em pixel art ou o Painel. A escolha
// fica no navegador; se o storage falhar (aba anônima, site bloqueado), vale só
// enquanto a página estiver aberta.
import { useCallback, useState } from 'react'

export type ModoVisao = 'escritorio' | 'painel'

const CHAVE = 'agent-office:modo'
const PADRAO: ModoVisao = 'escritorio'

function ler(): ModoVisao {
  try {
    const v = localStorage.getItem(CHAVE)
    return v === 'painel' || v === 'escritorio' ? v : PADRAO
  } catch {
    return PADRAO // storage indisponível: começa no escritório
  }
}

function gravar(modo: ModoVisao): void {
  try {
    localStorage.setItem(CHAVE, modo)
  } catch {
    // Sem storage a troca continua valendo nesta aba; só não sobrevive ao recarregar.
  }
}

export function useModoVisao(): [ModoVisao, (modo: ModoVisao) => void] {
  const [modo, setModo] = useState<ModoVisao>(ler)
  const trocar = useCallback((novo: ModoVisao) => {
    setModo(novo)
    gravar(novo)
  }, [])
  return [modo, trocar]
}
