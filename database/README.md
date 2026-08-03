# database/

Dados de seed do PostgreSQL para ambiente de desenvolvimento.

```
seeds/   # Dados de exemplo para ambiente de desenvolvimento
```

As migrations executáveis (`node-pg-migrate`) vivem em `backend/src/migrations/` (ver `docs/03-arquitetura/estrutura-de-pastas.md`) — mantidas junto da configuração de conexão que as executa. Schema completo documentado em `docs/06-banco-de-dados/banco-de-dados.md` — mantenha os dois sincronizados. Ver `.claude/agents/database.agent.md` e `.claude/skills/database.skill.md`, `postgres.skill.md`.
