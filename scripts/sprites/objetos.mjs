// O que anda com os especialistas: a pasta do Banco de Dados (clara, para a cena tingir
// na cor do departamento), a pasta aberta na mesa e a lupa da análise.
import { Tela } from './tela.mjs'
import { BRANCO } from './paleta.mjs'

const CAPA = '#f4f1ea'
const DOBRA = '#d8d1c6'
const LINHA = '#b9b2c6'
const CABO = '#6b4a2f'

function pasta() {
  const t = new Tela(20, 16)
  t.ret(2, 2, 7, 3, DOBRA) // aba
  t.ret(2, 4, 16, 10, CAPA)
  t.linhaH(2, 17, 6, DOBRA)
  t.contorno()
  return t
}

function pastaAberta() {
  const t = new Tela(26, 16)
  t.ret(1, 4, 12, 10, DOBRA)
  t.ret(13, 4, 12, 10, DOBRA)
  t.ret(3, 2, 9, 11, BRANCO)
  t.ret(14, 2, 9, 11, BRANCO)
  for (const y of [4, 6, 8, 10]) {
    t.linhaH(4, 10, y, LINHA)
    t.linhaH(15, 21, y, LINHA)
  }
  t.contorno()
  return t
}

function lupa() {
  const t = new Tela(16, 16)
  t.linha(9, 9, 13, 13, CABO)
  t.linha(10, 9, 14, 13, CABO)
  t.elipseB(6.5, 6.5, 4, 4, '#bfe3f2c0', '#3b3346')
  t.ponto(5, 4, '#ffffff')
  t.contorno()
  return t
}

export function objetos() {
  return {
    'objetos/pasta.png': pasta,
    'objetos/pasta_aberta.png': pastaAberta,
    'objetos/lupa.png': lupa,
  }
}
