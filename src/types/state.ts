// Estado do escritório — derivado das fontes locais do Claude Code.

export type AgentStatus = 'idle' | 'working' | 'done' | 'checkpoint' | 'delivering'

/** O tipo de trabalho da ferramenta em uso — é o que decide a animação do especialista. */
export type Acao = 'busca' | 'edicao' | 'execucao' | 'delegacao' | 'outra'

/** Um departamento do projeto: uma estação na sala, com a cor e o objeto dele. */
export interface OfficeDepartamento {
  chave: string
  nome: string
  /** '#rrggbb' */
  cor: string
  /** O objeto da estação: lupa, engrenagem, servidor… (OBJETOS em office/assetKeys). */
  objeto: string
}

/** Quem senta no sofá e o que fica matutando. */
export interface OfficeCeo {
  nome: string
  /** Melhorias e correções do projeto (projetos.json), para os balões de pensamento. */
  ideias: string[]
}

/** Um especialista do time, com o que ele está fazendo agora. */
export interface OfficeAgent {
  id: string
  /** 'orquestrador' | 'arquiteto' | 'dev' | 'qa' | qualquer outro agentType */
  role: string
  name: string
  status: AgentStatus
  gender?: 'male' | 'female'
  desk: { col: number; row: number }
  /** Ferramenta em uso agora: Edit, Bash, Read... */
  tool?: string
  /** Alvo da ferramenta: nome do arquivo, descrição do comando... */
  detail?: string
  /** ISO da última atividade — a UI calcula o tempo decorrido a partir daqui. */
  since?: string
  /** O que foi delegado a este especialista. */
  description?: string
  /** Id do arquivo de transcript do subagent — usado ao clicar no bonequino. */
  agentId?: string
  /** busca → vai ao Banco de Dados buscar a pasta; edição → digita; execução → vai à estação. */
  acao?: Acao
  /** Departamento do arquivo, da busca ou do comando em que está mexendo agora. */
  departamento?: string | null
  /** As chamadas de ferramenta vistas, da mais antiga para a mais recente — base do Painel. */
  acoes?: AcaoAgente[]
  /** Todas as transcrições deste papel na sessão (o especialista chamado mais de uma vez). */
  agentIds?: string[]
}

/** Uma chamada de ferramenta, como o Painel mostra. */
export interface AcaoAgente {
  /** Id do tool_use — identidade estável da chamada. */
  id: string
  /** ISO de quando a chamada foi feita. */
  at: string
  /** Rótulo da ferramenta: Read, Edit, Bash, Delega... */
  tool: string
  /** Arquivo: caminho relativo ao cwd, com '/'. O resto: o padrão da busca ou a descrição do comando. */
  alvo: string
  /** O alvo é um arquivo de verdade (Read, Edit, Write, MultiEdit, NotebookEdit). */
  arquivo: boolean
  acao: Acao
  departamento: string | null
}

/** Leituras e edições de um arquivo por um agente. */
export interface ToquesArquivo {
  leituras: number
  edicoes: number
  /** ISO do último toque deste agente no arquivo. */
  ultimoToque: string
}

/** Um arquivo tocado na sessão, somado das ações de todos os agentes. */
export interface ArquivoTocado {
  /** Relativo ao cwd, com '/'. */
  caminho: string
  departamento: string | null
  leituras: number
  edicoes: number
  /** Ids dos agentes (OfficeAgent.id) que tocaram o arquivo, do toque mais recente ao mais antigo. */
  agentes: string[]
  /** ISO do último toque de qualquer agente. */
  ultimoToque: string
  /** O mesmo, separado por agente — é o que o filtro do Painel usa. */
  porAgente: Record<string, ToquesArquivo>
}

/** Quem está mexendo em qual arquivo agora. */
export interface ArquivoAtivo {
  /** OfficeAgent.id */
  agente: string
  caminho: string
  tool: string
  /** ISO da chamada. */
  desde: string
}

export interface OfficeTask {
  id: string
  subject: string
  status: string
}

export interface OfficeService {
  label: string
  port: number
  up: boolean
}

export interface OfficeState {
  sessionId: string
  /** Nome curto do projeto — basename do cwd. */
  project: string
  cwd: string
  branch: string | null
  status: 'idle' | 'running'
  agents: OfficeAgent[]
  tasks: OfficeTask[]
  /** ISO de quando a lista de tarefas atual nasceu, se der para saber — base do ritmo de entrega. */
  tarefasDesde: string | null
  /** Serviços do projeto e se a porta está no ar. */
  services: OfficeService[]
  /** URL do logo do projeto (o watcher serve o arquivo do registro), ou null se não houver. */
  logo: string | null
  /** Departamentos do projeto, na ordem das estações da sala. */
  departamentos: OfficeDepartamento[]
  ceo: OfficeCeo
  /** Arquivos tocados na sessão, do toque mais recente para o mais antigo. */
  arquivos: ArquivoTocado[]
  /** Quem está em qual arquivo agora. */
  ativos: ArquivoAtivo[]
  updatedAt: string
}

// ----------------------------------------------------------- consumo de tokens

/** Tokens separados como a API cobra. */
export interface TokensUso {
  entrada: number
  saida: number
  cacheEscrito: number
  cacheLido: number
}

/** Uma conversa (sessão + os subagents dela), somada do índice de transcrições. */
export interface ResumoSessaoUso {
  sessionId: string
  /** Basename do cwd. */
  projeto: string
  /** ISO da primeira e da última mensagem com consumo. */
  inicio: string
  fim: string
  tokens: TokensUso
  /** Soma dos quatro tipos de token. */
  total: number
  mensagens: number
  /** O modelo que mais gastou tokens na conversa. */
  modeloPrincipal: string | null
  /** Tokens de cada transcrição — só nas sessões vivas, não no histórico. */
  porAgente?: UsoPorAgente
}

/** Tokens da conversa separados por transcrição. */
export interface UsoPorAgente {
  /** A transcrição principal: o Orquestrador. */
  principal: number
  /** agentId do subagent → tokens. */
  subagents: Record<string, number>
}

/** Um modelo nos últimos 30 dias. */
export interface ModeloUso {
  modelo: string
  tokens: number
  mensagens: number
}

/**
 * Janela de 5 h no estilo do ccusage. É estimativa: o limite real do plano não
 * fica gravado no disco.
 */
export interface BlocoUso {
  inicio: string
  /** Quando a janela reseta. */
  fim: string
  tokens: number
  mensagens: number
}

/** Tokens por minuto, todas as sessões; `tokens[i]` é o minuto `inicio + i * passoMs`. */
export interface SerieUso {
  inicio: string
  passoMs: number
  tokens: number[]
}

export interface UsoState {
  /** A primeira varredura ainda não terminou — os números estão incompletos. */
  indexando: boolean
  progresso: { lidos: number; total: number }
  /** ISO da última volta completa do índice. */
  atualizadoEm: string | null
  /** As conversas mais recentes, da última para a primeira. */
  historico: ResumoSessaoUso[]
  /** As sessões vivas, por sessionId. */
  sessoes: Record<string, ResumoSessaoUso>
  /** Do que mais gastou tokens para o que menos gastou. */
  modelos: ModeloUso[]
  /** A janela de 5 h aberta agora, ou null se nenhuma terminar depois de agora. */
  bloco: BlocoUso | null
  serie: SerieUso
}

export type WsMessage =
  | { type: 'SNAPSHOT'; sessions: OfficeState[] }
  | { type: 'USO'; uso: UsoState }

/** Uma entrada do transcript de um especialista, para o painel de inspeção. */
export interface EntradaTranscript {
  tipo: 'prompt' | 'pensando' | 'texto' | 'ferramenta' | 'resultado'
  texto: string
  detalhe?: string
  at?: string
}
