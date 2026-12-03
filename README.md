# Agent Office

> **Branch de observabilidade autorizada:** consulte [USO.md](./USO.md) e [SNAPSHOT.md](./SNAPSHOT.md).
> O runtime desta branch usa `authorizedWatcher`, não ativa o leitor privado descrito na documentação histórica abaixo.
> ChatGPT, Codex, dot e Claude Code começam **sem acesso**. Não há leitura de transcrições, sessões privadas ou credenciais.
> A sala e os componentes legados permanecem no código; as funções que dependiam dessas fontes não recebem dados nesta versão.

Comunicação local entre agentes: veja [COMUNICACAO.md](./COMUNICACAO.md). A ponte MCP permite publicar estado autorizado, enviar tarefas e receber respostas entre processos pareados de Codex/Claude Code. Não consulta transcrições e não inicia chamadas de modelos.

Escritório 2D em tempo real para o seu time de agentes do Claude Code.

Cada especialista tem uma mesa. Quando o Claude Code delega uma etapa, o bonequino
correspondente acende a tela e mostra o que está fazendo agora — a ferramenta, o
arquivo e há quanto tempo.

O painel é **somente visualização**: você comanda o time pela sua sessão do Claude
Code no terminal, e acompanha aqui. **Clicar num bonequino** abre o que aquele
especialista recebeu, está pensando e está fazendo, ao vivo.

```
┌─ Orquestrador ─┐  ┌─ Arquiteto ─┐
│ ◐ trabalhando  │  │ ● concluído │
│ Delega · dev   │  │ Grep · Nfe  │
└────────────────┘  └─────────────┘
┌─ Dev ──────────┐  ┌─ QA ────────┐
│ ◐ trabalhando  │  │ ○ aguardando│
│ Edit · NfeSer… │  │             │
└────────────────┘  └─────────────┘
```

## Como funciona

### O escritório

Não há integração, webhook nem daemon. O painel lê o que o Claude Code já grava
no disco, em `~/.claude`:

| Fonte | O que entrega |
|---|---|
| `claude agents --json --all` | sessões vivas, projeto, status |
| `projects/<slug>/<sessão>/subagents/*.meta.json` | qual especialista foi acionado e para quê |
| o `.jsonl` irmão de cada subagent | ferramenta em uso, arquivo, timestamp |
| `tasks/<sessão>/*.json` | lista de tarefas da demanda |
| `~/.claude/projetos.json` | pastas, portas e logo de cada projeto — alimenta os indicadores do topo e o quadro na parede |

Para o painel mostrar de que projeto é a sessão, dê um `logo` ao projeto no registro.
Ele aparece no topo, ao lado do nome, e num quadro na parede do escritório:

```json
{
  "meu-projeto": {
    "logo": "~/codigo/meu-projeto/static/img/logo.png",
    "servicos": [{ "label": "API", "dir": "~/codigo/meu-projeto", "porta": 5000 }]
  }
}
```

Clicar num bonequino lê o `.jsonl` daquele subagent por inteiro e mostra, em ordem:
o prompt que o Orquestrador delegou, cada bloco de raciocínio e cada ferramenta
usada. Atualiza a cada 2 s enquanto o painel estiver aberto.

Um plugin do Vite (`src/watcher/claudeWatcher.ts`) consolida tudo a cada 1,5 s e
empurra por WebSocket. A cena é Phaser 3.

### Departamentos, animações e o CEO

Cada **departamento** do projeto vira uma estação na sala, com o seu objeto: lupa,
engrenagens, carimbo, caixas, kanban, gráfico, antena, correio, cofre, arquivo,
cavalete, servidor ou bancada. O arquivo, a busca ou o comando de cada especialista
cai num departamento pelo caminho, e a estação dele acende e se anima.

- **Busca** (Read, Grep, Glob): o especialista vai ao **Banco de Dados**, pega uma
  pasta na cor do departamento do arquivo, volta e a analisa na mesa com a lupa.
- **Comando** (Bash, PowerShell) com departamento, como `pytest` para Testes: ele
  vai até a estação daquele departamento.
- **Edição**: digita, com o código rolando na tela.
- **Concluído**: acena e comemora.

No sofá fica o **CEO**, matutando as `ideias` do projeto e as tarefas em aberto.
De tempos em tempos (ou quando você clica nele) pergunta se o time está trabalhando;
cada um responde conforme o estado real, e no "dá pra ir mais rápido?" as animações
dobram de velocidade por alguns segundos. É só teatro: o Claude não acelera.

```json
{
  "_ceo": { "nome": "Ana" },
  "meu-projeto": {
    "servicos": [{ "label": "API", "dir": "~/codigo/meu-projeto", "porta": 5000 }],
    "departamentos": [
      { "chave": "testes", "nome": "Testes", "cor": "#8fc43a", "objeto": "bancada", "padroes": ["tests/", "pytest"] },
      { "chave": "banco", "nome": "Banco de Dados", "cor": "#7a8396", "objeto": "arquivo", "padroes": ["migrations/", ".sql"] }
    ],
    "ideias": ["Melhoria: tela de login mais simples"]
  }
}
```

A ordem dos departamentos importa: leva o primeiro cujo padrão aparecer no caminho.
Sem `departamentos`, valem Testes, Banco de Dados, Front-end e Back-end.

## Instalação

```bash
npm install
npm run setup:assets -- /caminho/para/os/sprites   # veja "Sprites" abaixo
npm run dev
```

Abre em `http://localhost:4300`.

## Sprites

**A arte não está neste repositório.** Os sprites vêm do pacote
[Modern Interiors, da LimeZu](https://limezu.itch.io/moderninteriors), cuja licença
permite usar em projeto comercial ou não **mas proíbe redistribuir os arquivos**.

Baixe o pacote e rode `npm run setup:assets -- <pasta>`. O script explica a
estrutura esperada se você rodar sem argumento.

Sem o pacote, `npm run gerar:sprites` desenha uma arte própria em pixel art com os
mesmos nomes de arquivo, e a sala sobe completa. A lista do que desenhar vem de
`src/office/assetKeys.ts`; se a cena passar a pedir um sprite novo, o script avisa.

## Os papéis

Os quatro papéis padrão vêm dos subagents definidos em `~/.claude/agents/`:

| Mesa | Subagent | Papel |
|---|---|---|
| Orquestrador | *(a sessão principal)* | recebe a demanda, delega, compila a entrega |
| Arquiteto | `arquiteto` | critica a solução e caça regressão antes do código |
| Dev | `dev` | escreve o código |
| QA | `qa` | testa build, testes e a tela no navegador |

Qualquer outro subagent que aparecer na sessão (`Explore`, `general-purpose`, …)
ganha uma mesa extra automaticamente.

## Privacidade

Este repositório não contém nada sobre a máquina de quem o usa. O registro de
projetos — caminhos, portas, pastas de migration — mora em `~/.claude/projetos.json`,
**fora do repositório**, e o `.gitignore` bloqueia qualquer cópia dele, além de
`.env`, chaves, `settings.local.json` e imagens (uma captura de tela mostra nome de
projeto, branch e caminho sem você perceber).

As regras aprovadas com *Sempre permitir* são gravadas no `.claude/settings.local.json`
**do projeto onde você está trabalhando**, nunca aqui.

## Créditos

- Escritório 2D, `RoomBuilder`, `AgentSprite` e `assetKeys` adaptados de
  [opensquad](https://github.com/renatoasse/opensquad), de Renato Asse (MIT).
  O opensquad orquestra squads de mídia; aqui a camada de dados foi reescrita
  para ler o Claude Code e o time é de programação.
- Arte: [LimeZu](https://limezu.itch.io/moderninteriors) — não redistribuída.

## Licença

MIT. Veja [LICENSE](./LICENSE), incluindo a nota sobre os sprites.
