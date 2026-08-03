# Estrutura de Pastas — EasyCARe WEB

```
EasyCARe WEB/
├── .claude/
│   ├── agents/        # Agentes especializados por área
│   ├── skills/          # Guias técnicos de referência
│   ├── commands/          # Comandos/fluxos reutilizáveis (ex: /proxima-tarefa)
│   ├── templates/           # Templates de PR, ADR, componente, endpoint, etc.
│   └── memory/                # Contexto persistente entre sessões
│
├── docs/
│   ├── 00-visao-geral/
│   ├── 01-requisitos/
│   ├── 02-regras-de-negocio/
│   ├── 03-arquitetura/          # este arquivo vive aqui
│   ├── 04-ui-ux/
│   ├── 05-api/
│   ├── 06-banco-de-dados/
│   ├── 07-roadmap/
│   ├── 08-prompts/
│   └── 09-decisoes/
│
├── frontend/            # React + TypeScript + Tailwind (SPA web responsiva)
│   ├── src/
│   │   ├── components/atoms/ ; components/molecules/
│   │   ├── features/<dominio>/{components,hooks,services}
│   │   ├── hooks/ ; contexts/ ; services/ ; pages/
│   │   ├── types/ ; constants/ ; utils/ ; assets/
│   └── public/
│
├── backend/              # Node.js + Express + TypeScript
│   └── src/
│       ├── routes/ ; controllers/ ; services/ ; repositories/
│       ├── middlewares/ ; migrations/ ; types/ ; config/
│
├── database/               # Scripts e documentação de schema/migrations
├── assets/                    # Assets brutos de design
├── tests/                       # Testes unitários, integração e e2e
└── README.md
```

## Regras de Evolução

- Nenhuma pasta vazia criada "para o futuro" sem funcionalidade real planejada para o próximo ciclo.
- Componente usado em 2+ features migra de dentro de uma feature para `frontend/src/components/`.
- Toda mudança estrutural relevante é registrada em `docs/09-decisoes/`.
