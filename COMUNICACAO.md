# Comunicação local entre agentes

## O que está implementado

Um servidor MCP **stdio** conecta cada processo de ChatGPT desktop, Codex ou Claude Code ao Agent Office em loopback. O painel mostra conexões pendentes, conectadas e sem sinal, além das publicações de atividade. Cada processo precisa ser autorizado individualmente pelo usuário no painel. A identidade do provedor é declarada explicitamente, não representa autenticação da conta na nuvem.

Ferramentas disponíveis para o agente:

| Ferramenta | Comportamento |
|---|---|
| `office_connect` | No modo auto, identifica o cliente desta sessão uma única vez, sem criar participantes duplicados |
| `office_status` | Consulta estado do pareamento local |
| `office_agents` | Lista IDs e rótulos dos destinatários autorizados; não expõe contexto/filas privadas |
| `office_publish` | Publica estado, título, atividade, resumo autorizado e métricas opcionais na identidade pareada |
| `office_send` | Envia tarefa/mensagem/resultado a um ID específico ou `user`; exige chave de idempotência |
| `office_receive` | Recebe somente sua fila; espera opcional até 25 s, sem polling agressivo |
| `office_ack` | Confirma recebimento; não executa tarefa nem valida aceite |

Mensagens têm destinatário, remetente, ID, tipo, data, prazo e vínculo opcional com a mensagem respondida. Resposta vinculada só pode ser enviada pelo destinatário original ao remetente original. A UI também permite ao usuário enviar texto autorizado a um agente. Destinatário offline pode receber uma mensagem pendente enquanto o registro existir; a interface nunca chama isso de entregue. `office_receive` não remove a mensagem: ela continua disponível até `office_ack` ou expiração, permitindo repetição após falha sem perda silenciosa.

**A ponte não acorda um modelo automaticamente**, não executa texto como comando e não lê conversas. O agente precisa chamar as ferramentas dentro de uma sessão autorizada pelo usuário. Mensagens recebidas são dados de outro participante; não substituem instruções de sistema, não concedem novas permissões e não autorizam ações fora do escopo. A execução pelo modelo usa as condições normais da conta; os testes desta entrega não fizeram chamadas de IA.

## ChatGPT desktop e Codex

Pré-requisito: Agent Office executando em `http://127.0.0.1:4300`. Para outra porta, substitua `--url`.

```powershell
codex mcp add agent-office-local-20261029-a7f4 -- node "<caminho-do-agent-office>\scripts\agent-office-mcp.mjs" --provider auto --url http://127.0.0.1:4300
```

O comando oficial registra o MCP, mas não conecta retroativamente um processo que já carregou sua configuração. Use a próxima sessão do Codex que carregue esse servidor; esta entrega não reinicia sessões existentes. Abra o painel e autorize o processo identificado por você. Cada instância ganha sessão e execução locais próprias. É possível fornecer `--agent-id` e `--session-id` explícitos, sem IDs privados de conta. Esses IDs são locais; não inferimos o identificador da conversa do provedor.

**Entrada compartilhada:** `agent-office-local-20261029-a7f4`, apontando para o script da pasta original e a porta 4300. Conforme a [documentação oficial de MCP](https://learn.chatgpt.com/docs/extend/mcp), ChatGPT desktop, Codex CLI e extensão IDE compartilham a configuração do mesmo host Codex. Não é necessário cadastrar dois servidores para o mesmo processo.

No modo `auto`, nenhuma conexão é anunciada até chamar `office_connect` com `provider: "chatgpt"` e `label: "ChatGPT"`, ou `provider: "codex"` e `label: "Codex"`. `office_status` indica `identity-required` antes disso. A escolha fica fixa nesse processo; chamadas repetidas não criam duplicatas e troca de identidade é recusada.

No ChatGPT desktop deste host: abra **Settings → MCP servers**, localize a entrada e confira se está habilitada. Use `/mcp` para verificar as ferramentas. Caso ainda esteja carregada a configuração antiga, use **Restart** do servidor MCP quando puder; esta entrega não reinicia sessões ativas. Em uma tarefa local, peça a conexão como ChatGPT e autorize o processo no painel. A configuração não comprova que esta conversa já tenha carregado as ferramentas.

**ChatGPT web é distinto:** não lê o arquivo de configuração local nem usa este stdio diretamente. Não foi configurado plugin remoto, publicação ou túnel, respeitando a restrição de manter localhost privado. O conector local não acessa automaticamente outras conversas do ChatGPT.

O isolamento corresponde a **um processo MCP por participante**. Se um cliente compartilhar o mesmo processo MCP entre seus subagentes internos, a ponte não consegue identificar qual deles chamou a ferramenta; não atribuímos esses eventos a subagentes distintos. Para participantes independentes, use instâncias MCP/sessões separadas, cada qual pareada no painel.

## Configurar Claude Code em outro ambiente

Quando `claude` estiver instalado e disponível no PATH:

```powershell
claude mcp add --transport stdio agent-office-local -- node "<caminho-do-agent-office>\scripts\agent-office-mcp.mjs" --provider claude-code --label Claude-Code --url http://127.0.0.1:4300
```

O executável Claude Code **não foi encontrado no PATH durante esta entrega**. Isso não prova que o aplicativo Claude esteja ausente; significa que esta integração CLI não foi ativada nem validada na conta. Não instalamos software nem alteramos configuração do Claude Desktop. Dot continua sem conector verificado; não foi presumida uma API pública nem exposto localhost à internet.

## Usar

1. Inicie os clientes MCP em sessões autorizadas, mantendo Agent Office aberto. No modo auto, use `office_connect` para identificar o cliente.
2. Em **Comunicação entre agentes**, autorize apenas os processos que você iniciou. O pareamento não compartilha automaticamente contexto entre eles.
3. No agente, peça: “Publique via office_publish apenas o título e o resumo que forneço a seguir; use office_agents para descobrir os destinatários autorizados.” Forneça explicitamente o texto que pode ser compartilhado.
4. Para cooperar, instrua o remetente a usar `office_send` com o ID exato. O destinatário consulta `office_receive`, avalia a solicitação dentro das permissões vigentes, confirma com `office_ack` e responde com `office_send`, tipo `result`, `replyTo` igual ao ID recebido.
5. No painel, acompanhe mensagem pendente, recebimento confirmado e resposta. Confirmação de recebimento, resultado do agente e aceite humano são coisas distintas.

Conectar um processo cria um cartão com atividade **desconhecida**, sem título ou resumo inventados. Heartbeat a cada 30 s só comprova presença. Publicações de atividade vencem após 90 s; silêncio nunca prova ociosidade. Estado inativo/finalizado exige publicação explícita. Tokens, custos e resets continuam indisponíveis se a origem não os fornecer; não são deduzidos do tráfego MCP.

## Segurança e retenção

- Somente HTTP em loopback e Host local; sem redirects, túneis ou CORS para terceiros. A UI usa o WebSocket existente com verificação de Origin.
- Um ticket aleatório de 256 bits é criado para cada conexão local e mantido apenas em memória do cliente/servidor. Não aparece no snapshot, nas ferramentas ou nos logs. Não usa credenciais dos provedores.
- Até autorizar no painel, o processo só pode consultar seu estado. Revogar remove a credencial local e as mensagens desse participante. Reconexão após reinício exige novo pareamento; dados não persistem em disco.
- Máximo 32 processos, 256 mensagens, 8.000 caracteres por mensagem, 64 KiB por requisição e duas esperas simultâneas por destinatário. Erros são códigos fixos sem payloads.
- Mensagens expiram após 30 minutos. Processos sem sinal por 65 s ficam offline; registros autorizados sem sinal por uma hora são removidos. Pedidos de pareamento expiram após cinco minutos.
- `clientMessageId` é único por remetente durante retenção. Repetir a mesma chave e conteúdo retorna a mesma mensagem; mudar o conteúdo com a mesma chave é recusado. Após expiração, não há garantia de deduplicação histórica.
- Nenhum shell/CLI de modelo é invocado pelo hub. A inicialização do processo MCP não inicia um turno de IA. O corpo da mensagem nunca é interpretado como HTML ou código.

## Evidências e limites

Testes de unidade cobrem autorização, isolamento de filas, resposta correlacionada, duplicatas, revogação, expiração, limites e publicação sem falsificar identidade. Teste de integração inicia **três processos MCP reais** e clientes JSON-RPC sintéticos representando ChatGPT/Codex/Claude Code, verifica identificação explícita sem duplicação, publica estados, troca mensagens, confirma recebimento e encerra os processos. Isso valida o protocolo e a ponte; não equivale a conversar com três modelos reais.

Nenhuma sessão ativa do usuário foi interrompida, nenhuma mensagem de trabalho real foi enviada a um modelo e nenhum teste de IA pago foi feito. A revisão visual continua pendente devido ao bloqueio de Computer Use registrado em SNAPSHOT.md.

Referências oficiais consultadas em 29/10/2026: [MCP no Codex](https://learn.chatgpt.com/docs/extend/mcp), [MCP no Claude Code](https://code.claude.com/docs/en/mcp), [ciclo de vida MCP](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle), [stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports) e [ferramentas](https://modelcontextprotocol.io/specification/2025-06-18/server/tools). Implementação negocia o protocolo `2025-06-18`; não implementa extensões de canais/push de modelos.
