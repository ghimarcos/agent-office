# Plano e inventário — 29/10/2026

Base: Agent Office 0.1.0, React 19 / Phaser 3 / Zustand, Vite 6 e ws. Checkout original com alterações locais; cópia independente na branch `feat/authorized-agent-observability`. Commit de baseline preserva os fontes existentes. Nenhum AGENTS.md ou .agents/skills encontrado no checkout. Há build TypeScript/Vite, sem lint ou suíte de testes prévia.

1. Substituir a ativação do leitor privado por transporte local de observações autorizadas, sem importar o watcher antigo.
2. Contrato tipado e validação estrita; chaves por provedor/sessão/agente/execução, replay idempotente, expiração e retenção em memória.
3. Cartões e detalhes acessíveis, campos ausentes explícitos, métricas por requisição/conversa, custos versionados e resets somente informados.
4. Fixtures sintéticas, testes Node, build e inspeção no navegador em porta isolada.

| Provedor | Fonte disponível nesta entrega | Limite |
|---|---|---|
| ChatGPT | Importação explícita de metadados | Sem conector de conversas |
| Codex | Importação explícita; contrato para metadados de OTel oficial | Exportador não configurado nem validado nesta máquina |
| dot | Importação explícita | Nenhuma API pública presumida |
| Claude Code | Importação explícita; contrato para metadados de OTel oficial | Exportador não configurado; transcrições privadas proibidas |

As configurações das sessões ativas não serão alteradas. A demonstração usa apenas fixtures e nunca indica conexão real. Tarifas e câmbio são opcionais, fornecidos explicitamente por requisição; não há consulta paga ou atualização de rede automática.
