# database/

Scripts de migration e seed do PostgreSQL, versionados e reversíveis.

```
migrations/   # Uma migration por mudança de schema, numerada (<timestamp>_<descricao>.sql)
seeds/         # Dados de exemplo para ambiente de desenvolvimento
```

Schema completo documentado em `docs/06-banco-de-dados/banco-de-dados.md` — mantenha os dois sincronizados. Ver `.claude/agents/database.agent.md` e `.claude/skills/database.skill.md`, `postgres.skill.md`.
