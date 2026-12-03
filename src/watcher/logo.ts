/**
 * Logo de qualquer projeto, sem cadastro: procura, a poucos níveis da pasta da sessão,
 * imagens com "logo" no nome — depois o ícone do app e o favicon. O `logo` do
 * projetos.json, quando existe, vem antes disto. O resultado fica em cache por pasta.
 */
import fsp from 'node:fs/promises'
import path from 'node:path'

export const TIPOS_IMAGEM: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
}

/** Pastas que nunca têm o logo do projeto (dependências, saídas de build). */
const IGNORAR = new Set([
  'node_modules', 'dist', 'build', 'out', 'publish', 'target', 'bin', 'obj', 'coverage',
  'venv', 'env', '__pycache__', 'site-packages', 'vendor', 'tmp', 'temp',
])
/** Pastas onde imagem com "logo" no nome costuma ser referência, não o logo do projeto. */
const SECUNDARIAS = /(^|[\\/])(docs?|references?|exemplos?|examples?|screenshots?|capturas?)([\\/]|$)/i
const PROFUNDIDADE = 4
/** Teto de entradas lidas por varredura — a busca nunca fica pesada. */
const MAX_ENTRADAS = 6000
const VALIDADE_MS = 60_000

/** Nota de um candidato: o nome manda; formato, profundidade e densidade desempatam. */
function nota(relativo: string): number {
  const nome = path.basename(relativo).toLowerCase()
  const ext = path.extname(nome)
  let n = 0
  if (nome.includes('logo')) n = 300
  else if (/ic_launcher|app_?icon/.test(nome)) n = 200
  else if (nome.includes('icon')) n = 150
  else if (nome.includes('favicon')) n = 100
  else return 0
  if (ext === '.png' || ext === '.svg') n += 20
  if (ext === '.ico') n -= 30
  // Variações do ícone do Android que não são a imagem principal.
  if (/round|foreground|background|monochrome/.test(nome)) n -= 40
  if (relativo.includes('xxxhdpi')) n += 15
  else if (relativo.includes('xxhdpi')) n += 10
  // Um favicon do código vale mais que um "logo" de documentação.
  if (SECUNDARIAS.test(path.dirname(relativo))) n -= 250
  return n - relativo.split(path.sep).length * 5
}

const cache = new Map<string, { em: number; arquivo: string | null }>()

export async function acharLogo(raiz: string): Promise<string | null> {
  if (!raiz) return null
  const guardado = cache.get(raiz)
  if (guardado && Date.now() - guardado.em < VALIDADE_MS) return guardado.arquivo

  let melhor: { arquivo: string; nota: number } | null = null
  let lidas = 0
  const fila = [{ dir: raiz, nivel: 0 }]
  while (fila.length && lidas < MAX_ENTRADAS) {
    const { dir, nivel } = fila.shift()!
    let entradas
    try { entradas = await fsp.readdir(dir, { withFileTypes: true }) } catch { continue }
    for (const e of entradas) {
      if (++lidas > MAX_ENTRADAS) break
      const caminho = path.join(dir, e.name)
      if (e.isDirectory()) {
        const pular = e.name.startsWith('.') || IGNORAR.has(e.name.toLowerCase())
        if (!pular && nivel < PROFUNDIDADE) fila.push({ dir: caminho, nivel: nivel + 1 })
      } else if (e.isFile() && TIPOS_IMAGEM[path.extname(e.name).toLowerCase()]) {
        const n = nota(path.relative(raiz, caminho))
        if (n > 0 && (!melhor || n > melhor.nota)) melhor = { arquivo: caminho, nota: n }
      }
    }
  }
  const arquivo = melhor?.arquivo ?? null
  cache.set(raiz, { em: Date.now(), arquivo })
  return arquivo
}
