# backend/

API REST — Node.js + Express + TypeScript + PostgreSQL.

Nenhum código foi escrito ainda (fase de fundação). Estrutura preparada conforme `docs/03-arquitetura/estrutura-de-pastas.md`:

```
src/
├── routes/         # Endpoints e middlewares
├── controllers/      # Orquestram HTTP ↔ services
├── services/            # Regra de negócio
├── repositories/           # Acesso a dados (único ponto de contato com o banco)
├── middlewares/              # requireAuth, requireRole, error handler
├── migrations/                 # Migrations versionadas do PostgreSQL
├── types/                        # Tipos compartilhados do backend
└── config/                         # Configuração de ambiente, storage, etc.
```

Ver `.claude/agents/backend.agent.md` e `.claude/skills/api.skill.md`, `auth.skill.md`, `database.skill.md`, `postgres.skill.md`, `security.skill.md` antes de implementar.
