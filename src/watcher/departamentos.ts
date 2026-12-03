/**
 * Departamentos do escritório. O arquivo, a busca ou o comando de cada especialista
 * cai num deles, e a estação daquele departamento se acende na sala.
 *
 * O projeto define os seus em ~/.claude/projetos.json (`departamentos`); sem isso
 * valem os quatro genéricos abaixo. A ordem importa: leva o primeiro que casar.
 */
import { OBJETOS } from '../office/assetKeys'
import type { OfficeDepartamento } from '../types/state'

export interface DepartamentoConfig extends OfficeDepartamento {
  /** Trechos procurados no caminho relativo (minúsculo, com '/') ou no comando. */
  padroes: string[]
}

const COR_NEUTRA = '#8a8f9e'
const OBJETO_PADRAO = 'servidor'

const GENERICOS: DepartamentoConfig[] = [
  { chave: 'testes', nome: 'Testes', cor: '#8fc43a', objeto: 'bancada', padroes: ['tests/', 'test_', '.test.', '.spec.', 'pytest', 'vitest', 'jest'] },
  { chave: 'banco', nome: 'Banco de Dados', cor: '#7a8396', objeto: 'arquivo', padroes: ['migration', 'database/', '.sql', 'schema', 'repositor', '.db'] },
  { chave: 'frontend', nome: 'Front-end', cor: '#ee7b6b', objeto: 'cavalete', padroes: ['templates/', 'static/', 'components/', '.html', '.css', '.tsx', '.jsx', '.vue'] },
  { chave: 'backend', nome: 'Back-end', cor: '#4caf7a', objeto: 'servidor', padroes: ['routes/', 'services/', 'api/', 'server', '.py', '.ts', '.go', '.java'] },
]

/** Departamentos de um projeto do registro; entrada malformada é descartada, não derruba o painel. */
export function departamentosDo(proj: any): DepartamentoConfig[] {
  if (!Array.isArray(proj?.departamentos)) return GENERICOS
  const validos = proj.departamentos
    .filter((d: any) => typeof d?.chave === 'string' && typeof d?.nome === 'string' && Array.isArray(d?.padroes))
    .map((d: any): DepartamentoConfig => ({
      chave: d.chave,
      nome: d.nome,
      cor: typeof d.cor === 'string' && /^#[0-9a-f]{6}$/i.test(d.cor) ? d.cor : COR_NEUTRA,
      objeto: (OBJETOS as readonly string[]).includes(d.objeto) ? d.objeto : OBJETO_PADRAO,
      padroes: d.padroes
        .filter((p: unknown): p is string => typeof p === 'string' && p !== '')
        .map((p: string) => p.toLowerCase()),
    }))
  return validos.length ? validos : GENERICOS
}

/** Departamento do alvo de uma ferramenta: caminho, padrão de busca ou comando. */
export function classificar(alvo: string | undefined, cwd: string, departamentos: DepartamentoConfig[]): string | null {
  if (!alvo) return null
  const raiz = cwd.replace(/\\/g, '/').toLowerCase()
  let texto = alvo.replace(/\\/g, '/').toLowerCase()
  // Tira o caminho do projeto de onde aparecer (comandos também citam caminhos absolutos).
  if (raiz) texto = texto.split(raiz).join('')
  return departamentos.find((d) => d.padroes.some((p) => texto.includes(p)))?.chave ?? null
}

/** O que vai para o navegador: sem os padrões. */
export function publico({ chave, nome, cor, objeto }: DepartamentoConfig): OfficeDepartamento {
  return { chave, nome, cor, objeto }
}
