# Comando: /nova-feature [nome]

Implementa uma funcionalidade completa (frontend + backend) para o EasyCARe.

## Passos

1. Confirme o requisito na documentação (`docs/legado/01-requisitos/prd.md`) — se não existir, pergunte antes de prosseguir.
2. Defina/atualize tipos em `frontend/src/types/` e equivalente no backend.
3. Implemente na ordem: repository → service → controller → route (backend); service → hook → componente (frontend).
4. Siga `docs/legado/03-arquitetura/` e os agentes relevantes (`.claude/agents/backend.agent.md`, `frontend.agent.md`).
5. Adicione testes cobrindo o caminho feliz e ao menos um caso de erro de negócio.
6. Atualize `docs/legado/05-api/api.md` e `docs/legado/06-banco-de-dados/banco-de-dados.md` se o contrato ou schema mudou.
7. Relate o que foi feito, seguindo o formato do `.claude/templates/relatorio-de-entrega.md`.
