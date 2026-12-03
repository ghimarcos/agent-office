# Agent Office — observações autorizadas

Atualização: comunicação e publicação pelos próprios agentes via MCP local em [COMUNICACAO.md](./COMUNICACAO.md). A fonte `agent-bridge` só entra pelo canal pareado; importação manual e endpoint de telemetria não podem assumir essa identidade.

## Iniciar e revisar

Node >=22.18 e dependências do lockfile. `npm run dev -- --host 127.0.0.1 --port 4317 --strictPort` usa a porta de revisão, sem encerrar nem substituir a instância 4300. O servidor recusa porta ocupada, escuta apenas loopback e não publica nada. `npm run build` compila; o preview estático não inclui o transporte Vite e mostrará desconexão. Não expor por túnel ou proxy.

Na interface, alterne para **Painel** para ver os cartões amplos; em **Escritório** os cartões estão na lateral. Abra detalhes por botão/teclado, feche pelo botão ou Escape. O diálogo modal nativo mantém foco e o devolve ao botão. Título e atividade são truncados no cartão, mas o detalhe mantém todo o texto autorizado. Dados são renderizados como texto React, sem HTML executável.

## Fontes e limites

| Provedor | Disponível | Não implementado/verificado |
|---|---|---|
| ChatGPT | Importação manual autorizada | Conector de conversas, tokens da assinatura, reset |
| Codex | Importação manual; entrada normalizada para ponte local autorizada | Coletor OTLP, configuração automática de exportador, vínculo real a esta conta |
| dot | Importação manual | API pública, leitura automática de conversas |
| Claude Code | Importação manual; entrada normalizada para ponte local autorizada | Coletor OTLP, leitura de sessões/transcrições, exportador desta máquina |

O estado **Telemetria recebida** significa que uma ponte local encaminhou um evento identificado como telemetria oficial; não autentica a conta do provedor. Importação pelo navegador aceita somente `manual` ou `synthetic`, nunca estabelece conexão oficial. Todos começam **Sem acesso**. A demonstração é inventada, inclusive modelos, tokens, tarifas e câmbio, e sempre se identifica como **SINTÉTICO**. Seus números “medidos” descrevem a fixture, não medição de uma conta real.

O watcher antigo continua no código, mas o Vite não o importa. O painel de observações não lê `~/.claude`, pastas do Codex, arquivos de sessão, prompts, raciocínios nem tarefas privadas, e o painel legado fica sem dados. A única exceção é o despacho do estagiário, descrita abaixo: ele só roda CLI de agente depois do seu **Aceitar**.

## Estagiário, aceite e despacho

1. Suba o escritório com `npm run dev` (http://127.0.0.1:4300).
2. No painel, em **Estagiário**, monte o kit: uma pasta por linha, no formato `nome | caminho`, e as skills separadas por vírgula.
3. Para ditar, rode `npm run estagiario` em outro terminal e use `Ctrl+Alt+Espaço`. Para digitar, use o campo **Fala para o estagiário**.
4. **Aceitar** carimba a etapa e acorda o agente do carimbo na pasta do kit. Quando ele termina, um agente de outro provedor audita em modo só leitura e devolve `VEREDITO: APROVADO` ou `VEREDITO: REPROVADO`. Se o auditor não der veredito, a etapa sai reprovada.
5. O cartão mostra o estado (na fila, fazendo, em auditoria, aprovada, reprovada, falhou ou cancelada), o relato de quem fez, o parecer do auditor e o botão **Cancelar etapa**. Cancelar derruba a árvore de processos.

Como cada CLI é chamada:

| Provedor | Fazendo (mecânica, implementar, arriscada) | Só leitura (auditoria, revisar, planejar) |
|---|---|---|
| Codex | `codex exec -m <modelo> -c model_reasoning_effort=<esforço> -s workspace-write` | `-s read-only` |
| Claude | `claude -p --model <modelo> --effort <esforço> --permission-mode auto` | `--permission-mode plan` |
| Grok | `grok --prompt-file … -m <modelo> --effort <esforço> --permission-mode auto` | `--permission-mode plan` |

- O prompt vai pelo stdin ou por um arquivo temporário, nunca pela linha de comando.
- Nenhum agente faz commit ou push.
- O auditor recebe só o diff feito na etapa: uma foto tirada com `git stash create` antes de começar, mais os arquivos novos.
- Duas etapas podem andar ao mesmo tempo, mas só uma por pasta. Cada fase tem limite de 30 min.
- Os caminhos das CLIs podem ser trocados por `AGENT_OFFICE_CODEX`, `AGENT_OFFICE_CLAUDE` e `AGENT_OFFICE_GROK`.
- `AGENT_OFFICE_AGENTES=0` desliga o despacho, e a etapa fica carimbada esperando.
- O quadro vive na memória do servidor e some no reinício.

## Importar um registro

Use **Importar metadados autorizados**. O exemplo editável fornece um molde sem uso/custo; substitua os campos por dados explicitamente autorizados e horários atuais antes de importar. Título/contexto jamais são derivados de transcrições. Valores ausentes ficam `null` ou são omitidos. Use identificadores locais opacos, sem nomes privados de conta, e não cole segredos.

Contrato completo: `src/observability/contract.ts`; exemplos executáveis inteiramente sintéticos: `src/observability/fixtures.ts`.

```json
{
  "schemaVersion": 1,
  "eventId": "evento-local-1",
  "provider": "codex",
  "agentId": "agente-local-1",
  "sessionId": "conversa-local-1",
  "runId": "execucao-local-1",
  "source": "manual",
  "conversationTitle": { "value": "Revisar tela", "source": "manual" },
  "activity": { "value": "Aguardando revisão", "source": "manual" },
  "contextSummary": { "value": "Resumo fornecido explicitamente pelo usuário.", "source": "manual" },
  "status": "waiting",
  "updatedAt": "2026-10-29T12:00:00-03:00",
  "expiresAt": "2026-10-29T12:05:00-03:00",
  "quotaWindows": []
}
```

Os horários acima são exemplos datados: não são um relógio atual. A fronteira exige ISO com fuso, rejeita eventos futuros acima de 60 s, eventos com mais de uma hora, expiração não positiva ou acima de 24 h, contagens negativas/fracionárias e payload acima de 64 KiB. Teto: título 1.000, atividade 500, contexto 8.000 caracteres; identificadores 160. Chaves desconhecidas são descartadas, erros não ecoam conteúdo.

`provider` é `chatgpt | codex | dot | claude-code`. Chave do cartão: `[provider, sessionId, agentId, runId]`. `parentAgentId` é opcional e não copia o título/contexto do pai. Sem `runId`, a origem não distingue execuções do mesmo agente naquela sessão: não inventamos essa separação. Não há correlação de projeto ou links porque nenhuma fonte verificada foi fornecida.

Estados: `working` trabalhando; `waiting` aguardando; `idle` inativo (somente se informado); `failed` falha; `finished` execução finalizada; `unknown` desconhecido; `unavailable` indisponível; `stale` desatualizado. Estados desconhecidos viram `unknown`. Expiração/desconexão mostra desatualizado, nunca presume inatividade. Finalização não valida tarefa.

## Tokens, tarifas e câmbio

`usage` opcional tem `scope` (`request` ou `conversation`), `coverage` (`partial` ou `complete`), `quality` (`measured`, `estimated`, `unavailable`), `source`, `at`, `model`, `requestId` opcional e `tokens`. Toda quantidade tem unidade tokens, origem e horário no detalhe. Request IDs são deduplicados por provedor/conversa, incluindo subagentes; sem requestId, eventId/agente/execução é o fallback. Uma origem que reenviar o mesmo uso com todos os IDs diferentes não pode ser deduplicada de forma confiável.

| Semântica | Total e preço |
|---|---|
| `openai` | Total = input + output. CacheRead/cacheWrite estão dentro de input; reasoning dentro de output. Custo = `(input - caches)*tarifa_input + output*tarifa_output + cacheRead*tarifa_read + cacheWrite*tarifa_write`, dividido por 1.000.000. |
| `anthropic` | Total = input + output + cacheRead + cacheWrite. Reasoning é subconjunto de output. Custo = `input*tarifa_input + output*tarifa_output + cacheRead*tarifa_read + cacheWrite*tarifa_write`, dividido por 1.000.000. |
| `aggregate-only` | Somente total; não inventa categorias, requisições ou custo equivalente. |

As categorias se mantêm separadas. Para calcular custo exigimos contagens explícitas de input, output e caches, inclusive zeros conhecidos, além de tarifas aplicáveis. Reasoning não é cobrado novamente. Tarifas de cache com TTLs/faixas diferentes precisam ser resolvidas pela fonte antes da importação; se não houver uma tarifa comprovada para o registro, omita-a. Não fazemos correspondência por prefixo de modelo nem inferimos tier, batch, modalidade, descontos ou taxas de ferramentas.

Acumulado a partir de requisições é sempre **parcial**: o painel não sabe o que aconteceu antes de receber dados. Um agregado explicitamente informado pode declarar cobertura completa, mas não é somado às requisições. Se chegarem requisições posteriores ao agregado, a cobertura volta a parcial. O detalhe mantém ambos separados, com seus horários. Métricas faturadas e equivalentes API são acumuladas separadamente; moeda/categoria ausente é indisponível, nunca zero.

`usage.tariff` aplica-se somente àquela requisição. Exige ID/versão, modelo exato, provedor, fonte, origem (`manual`/`official`), `effectiveAt`, `checkedAt`, `validUntil`, `currency: "USD"`, `unit: "million-tokens"`, `condition`, `input`, `output` e, quando usados, `cacheRead`/`cacheWrite`. Valores são **strings decimais**, até seis casas. Não há tarifa real instalada por padrão. As tabelas oficiais foram consultadas em 29/10/2026; como nenhum modelo/tier real foi fornecido, não se atribuiu uma tarifa de mercado automaticamente.

`usage.exchange` exige `id`, `source`, `origin`, `at`, `validUntil`, `convention: "BRL-per-USD"`, `rate` decimal positiva. BRL = USD × taxa. Fonte/data/taxa ficam visíveis. Não há taxa atual presumida nem reaproveitamento de 5,3420 de 28/10. Referência vencida permanece com aviso. Ausência deixa BRL indisponível.

Na seção **Configurar tarifas e câmbio manuais**, importe `{ "tariffs": [...], "exchange": {...} }`, ou `{ "tariffs": [] }` para remover padrões. Máximo 32 tarifas, uma por modelo/provedor; origem precisa ser manual. O cache é só em memória e só muda quando você aplica a configuração. Novas requisições sem referência própria usam esse cache. Use novos IDs de versão para valores alterados. Atualização inválida mantém a última configuração e mostra aviso. Sem atualização automática, não há falha de rede disfarçada de atualidade.

O custo por requisição congela uma cópia da tarifa/câmbio aplicados. Alterar configuração ou reenviar eventos não reprecifica histórico. Aritmética usa inteiros `BigInt` com escala decimal 10^18; arredondamento somente na apresentação (seis casas). Não somamos centavos previamente arredondados.

`usage.billing`, quando disponível, contém `kind: "billed"`, `source`, `at` e `usd` decimal de uma **fonte de cobrança explicitamente autorizada**. Sem esse registro, custo calculado é apenas **equivalente API estimado**, nunca gasto real de assinatura. O importador não autentica exportações de cobrança; a UI informa que o valor foi fornecido pela fonte. Não importe estimativas no campo billing.

## Reset de cota

`quotaWindows` pode ter até oito janelas com ID único, label, `accountScope: "authorized-account"` (sem identificador privado), model, timezone IANA, resetAt ISO com offset, source, at e quality (`confirmed` ou `predicted`). Sem tudo isso, a janela é recusada. Cada fuso e janela aparece separadamente; previsão é rotulada. Janela vencida não é avançada por cálculo. Sem fonte: **reset desconhecido**. Não inferimos saldo, percentual de assinatura ou reset de contagem de tokens.

## Transporte, retenção e encaminhamento opcional

O WebSocket existente `/ws` envia snapshots completos na conexão/RESYNC e mudanças coalescidas em 150 ms; tick de expiração a cada 15 s, sem polling de arquivos. A UI atualiza expiração a cada 5 s e reconecta com backoff 1–30 s. Resync substitui o estado, sem somar novamente. Eventos fora de ordem ainda podem acrescentar requisições inéditas, mas não substituem título/contexto mais novos; empate conserva a primeira observação.

Limites: 128 cartões, 512 requisições por conversa, 8.192 chaves de evento, oito clientes WebSocket e 20 mensagens/s por cliente. Capacidade atingida não remove chaves de deduplicação para aceitar replay. Uso excedente fica parcial. Conversas somem após uma hora sem eventos aceitos; texto de agente expira da visualização após uma hora desde sua atualização, inclusive offline. Requisições limitadas ficam em memória enquanto a conversa recebe eventos. Não há persistência de títulos/contextos em disco ou localStorage; reinício/apagar memória remove os dados e as configurações. O código legado só persiste preferências visuais, sem receber observações novas.

**Encaminhamento avançado, não necessário para a importação manual:** iniciar a cópia com `AGENT_OFFICE_INGEST=1` habilita `POST /api/observations`, `Content-Type: application/json`, para um único objeto normalizado. Só aceita loopback, Host local e Origin correspondente quando presente. O endpoint fica desabilitado por padrão. É uma ponte para metadados previamente selecionados/autorizados; **não é coletor OTLP**. Não aponte um exporter OTLP diretamente para essa rota. Nenhuma configuração de sessão ativa foi alterada nesta entrega. Instalar/configurar uma fonte nova exige autorização específica; não usar conteúdo de prompts, tool outputs ou corpos privados para inferir resumos.

## Fontes oficiais consultadas

- [Codex — configuração avançada / OTel](https://learn.chatgpt.com/docs/config-file/config-advanced): exportação optativa e metadados de eventos. Não garante título/contexto de conversas ChatGPT/dot.
- [Claude Code — monitoring](https://code.claude.com/docs/en/monitoring-usage): telemetria optativa e input separado dos caches.
- [OpenAI — preços de API](https://developers.openai.com/api/docs/pricing) e [Anthropic — preços de API](https://platform.claude.com/docs/en/about-claude/pricing): referência para a tarifa do modelo/tier explicitamente selecionado; não representam cobrança marginal de assinatura.

## Roteiro manual pendente

1. Abrir `http://127.0.0.1:4317/`, selecionar Painel e conferir quatro provedores sem acesso.
2. Carregar demonstração sintética; conferir dois provedores de demonstração, sessões simultâneas, subagente, título longo e registro vencido.
3. Abrir detalhe por teclado, ler título/contexto completo, expandir requisição, conferir USD/BRL e fonte fictícia; fechar pelo botão e Escape e verificar retorno de foco.
4. Repetir demonstração: request IDs deduplicam o uso. Verificar título mais novo preservado.
5. Importar texto autorizado com `<script>` como texto literal; ele não deve executar. Não usar conteúdo real sensível no teste.
6. Desconectar/reconectar somente a instância de teste; confirmar aviso, resync sem duplicação e ausência de mistura de sessões. Reinício do servidor limpa a memória por desenho.
7. Aplicar tarifas/câmbio manuais com IDs novos; importar nova requisição sem referências. Conferir que a anterior mantém valores. Tentar JSON inválido e referência vencida; verificar aviso e último valor preservado.
8. Confirmar que nenhuma finalização marcou tarefas do Planner ou aceite do usuário.
