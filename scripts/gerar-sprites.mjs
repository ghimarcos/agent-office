#!/usr/bin/env node
/**
 * Desenha os sprites do escritório — arte própria, em pixel art — direto em public/assets/.
 *
 * É a alternativa ao pacote da LimeZu (ver setup-assets.mjs): mesmos nomes de arquivo
 * e tamanhos parecidos, então a cena carrega sem mudar uma linha. A lista do que a
 * cena pede vem de src/office/assetKeys.ts; se ela passar a pedir um sprite que
 * ainda não tem desenho, o script para e diz qual.
 *
 *   node scripts/gerar-sprites.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CHARACTER_NAMES, DESK_PATHS, FURNITURE_PATHS, CEO_PATHS, ESTACAO_PATHS, OBJETO_PATHS, avatarPath,
} from '../src/office/assetKeys.ts'
import { desenharAvatar } from './sprites/personagens.mjs'
import { mesas } from './sprites/mesas.mjs'
import { moveisSala } from './sprites/moveis-sala.mjs'
import { moveisParede } from './sprites/moveis-parede.mjs'
import { plantas } from './sprites/plantas.mjs'
import { tapetes } from './sprites/tapetes.mjs'
import { estacoesNegocio } from './sprites/estacoes-negocio.mjs'
import { estacoesTecnicas } from './sprites/estacoes-tecnicas.mjs'
import { objetos } from './sprites/objetos.mjs'

const POSES = ['talk', 'blink', 'wave1', 'wave2', 'walk1', 'walk2']
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const destino = path.join(raiz, 'public', 'assets')
const relativo = (p) => p.replace(/^assets\//, '')

/** Caminho dentro de public/assets → função que desenha o sprite. */
const desenhos = {
  ...mesas(), ...moveisSala(), ...moveisParede(), ...plantas(), ...tapetes(),
  ...estacoesNegocio(), ...estacoesTecnicas(), ...objetos(),
}
// O CEO: a chave 'ceo_<pose>' diz a pose.
for (const [chave, p] of Object.entries(CEO_PATHS)) {
  desenhos[relativo(p)] = () => desenharAvatar('Ceo', chave.replace('ceo_', ''))
}
for (const nome of CHARACTER_NAMES) {
  for (const pose of POSES) {
    // Quem tem um quadro só de aceno usa o mesmo arquivo para wave1 e wave2.
    const rel = relativo(avatarPath(nome, pose))
    if (!(rel in desenhos)) desenhos[rel] = () => desenharAvatar(nome, pose)
  }
}

const pedidos = new Set([
  ...Object.values(DESK_PATHS),
  ...Object.values(FURNITURE_PATHS),
  ...Object.values(CEO_PATHS),
  ...Object.values(ESTACAO_PATHS),
  ...Object.values(OBJETO_PATHS),
  ...CHARACTER_NAMES.flatMap((nome) => POSES.map((pose) => avatarPath(nome, pose))),
].map(relativo))

const faltando = [...pedidos].filter((rel) => !(rel in desenhos))
if (faltando.length) {
  console.error(`A cena pede sprites que ainda não têm desenho:\n  ${faltando.join('\n  ')}`)
  process.exit(1)
}

for (const rel of pedidos) {
  const arquivo = path.join(destino, rel)
  fs.mkdirSync(path.dirname(arquivo), { recursive: true })
  fs.writeFileSync(arquivo, desenhos[rel]().png())
}
console.log(`${pedidos.size} sprites desenhados em public/assets/`)
