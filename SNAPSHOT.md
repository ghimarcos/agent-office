# Snapshot de revisão — 29/10/2026

## Atualização: ChatGPT desktop

A ponte agora aceita identificação explícita `chatgpt` e modo `auto` compartilhado com Codex. `office_connect` identifica um único participante por processo; impede troca de identidade e duplicação. O teste MCP cobre três processos sintéticos representando ChatGPT, Codex e Claude Code. A configuração local compartilhada será atualizada para `--provider auto`; carregamento na conversa e pareamento continuam sendo verificados separadamente. ChatGPT web permanece fora do alcance desta ponte local.

## Atualização: comunicação entre agentes

Após solicitação explícita de acompanhamento e troca de tarefas/respostas, a branch `feat/local-agent-communication` acrescentou a ponte MCP stdio, pareamento no painel, publicação de estados e filas por destinatário. Mudanças aplicadas à pasta original sem conflitos. O comando oficial registrou globalmente no Codex o servidor `agent-office-local-20261029-a7f4`, apontando para `agent-office/scripts/agent-office-mcp.mjs`, em `http://127.0.0.1:4300`.

Verificações atuais: **23 testes passaram**, tipos passaram na pasta original, build passou na cópia isolada (aviso de bundle grande). Teste com dois processos MCP reais e clientes sintéticos cobriu tarefa, resposta, confirmação, publicação e isolamento; nenhum modelo foi chamado. HTTP 4300 respondeu 200 e a rota de comunicação recusou corretamente credencial ausente com 403 `unauthorized`.

Nenhuma sessão/modelo existente foi reiniciado ou recebeu mensagens. O Codex precisa carregar a nova configuração em uma sessão e ter o processo autorizado no painel. Claude Code não foi encontrado no PATH; adaptador pronto, configuração real pendente. ChatGPT/dot seguem sem conector verificado. Documentação operacional em [COMUNICACAO.md](./COMUNICACAO.md). A revisão visual segue pendente pelo bloqueio de Computer Use.

## Base da primeira entrega

Branch local `feat/authorized-agent-observability`, cópia independente do checkout `agent-office`. Baseline `6006cdd` captura os fontes locais existentes; as mudanças desta entrega são o diff a partir dele. Nenhum merge, push, deploy, alteração do checkout original ou interrupção de seus processos.

## Implementado

- `src/observability/contract.ts`, `validate.ts`, `ledger.ts`: contrato, whitelist, identidade por provedor/sessão/agente/execução, expiração, limites, deduplicação e memória.
- `metrics.ts`: semânticas OpenAI/Anthropic, categorias sobrepostas, uso parcial, custo API estimado separado de faturado, aritmética decimal exata, tarifas e câmbio versionados.
- `fixtures.ts`: exclusivamente dados sintéticos para Codex/Claude, sessões/subagentes, campos ausentes/longos, replay, evento antigo e expiração.
- `authorizedWatcher.ts`, `vite.config.ts`: `/ws` local reutilizado, snapshots completos, limite de mensagens, resync e descarte de listeners; intake normalizado optativo. Leitor privado não ativado.
- `Observations.tsx`, `observations.css`, `App.tsx`, `useOfficeStore.ts`: cartões por provedor, detalhe modal, importação autorizada, configuração manual de tarifas/câmbio, métricas e avisos explícitos. Sala e componentes existentes preservados no código.
- `tests/`: testes de domínio e integração do transporte local. Sem dependências novas.

## Limitações reais

Nenhuma conexão de conta/provedor foi validada. ChatGPT/dot não têm conector nesta entrega. Codex/Claude Code têm contrato de entrada e estado de indisponibilidade, mas nenhum coletor OTLP instalado/configurado. Importações manuais e fixtures não equivalem a integração real. Fontes privadas antigas ficam desativadas, por exigência do pedido; recursos que dependiam delas ficam sem dados. Não há links de projeto, cotação automática, preço real predefinido ou reset inferido.

A validação visual foi tentada, mas **não concluída**: o host de acesso ao navegador estava indisponível e Computer Use encerrou a automação por não conseguir confirmar a URL atual do navegador no Windows. Não houve contorno. Abrir/fechar o diálogo e inspeção visual precisam seguir o roteiro em USO.md. Testes de transporte/reconexão não substituem essa validação.

## Verificação

| Check | Resultado |
|---|---|
| `npm test` | 23 testes passaram, zero falhas; inclui WebSocket e dois processos MCP em loopback e portas efêmeras |
| `npm run typecheck` | Passou |
| `npm run build` | Passou; aviso de bundle acima de 500 kB (React/Phaser e aplicação) |
| `git diff --check` | Passou |
| Lint | Não executado: projeto sem configuração/script de lint |
| UI interativa | Não concluída: bloqueio de Computer Use descrito acima |
| Integrações reais / cobrança / reset | Não verificadas; nenhum acesso a contas foi configurado |

A primeira tentativa de testes/build encontrou `spawn EPERM` do sandbox; execução local autorizada resolveu a restrição. Testes sintéticos não certificam integração real.

Revisão: `git diff 6006cdd --stat` e `git diff 6006cdd -- src vite.config.ts package.json`. Arte em public/assets é apenas cópia local, permanece ignorada e não é redistribuída. A porta de revisão é 4317, somente 127.0.0.1. O serviço original 4300 não foi alterado.
