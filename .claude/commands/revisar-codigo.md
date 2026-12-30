# Comando: /revisar-codigo [arquivo(s)]

Aplica o checklist do `.claude/agents/review.agent.md`:

1. Segue o Style Guide (React/TypeScript) descrito em `docs/legado/03-arquitetura/`?
2. UI segue `docs/legado/04-ui-ux/design-system.md`?
3. Zero uso de `any`?
4. Estados de loading/vazio/erro/sucesso cobertos?
5. Nenhuma funcionalidade existente foi quebrada?
6. Testes relevantes existem e passam?
7. Dados sensíveis (financeiros, de veículo) permanecem protegidos por autorização correta?

Reporte qualquer desvio encontrado antes de aprovar.
