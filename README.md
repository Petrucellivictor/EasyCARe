<img width="1024" height="1024" alt="LogoEasyCARe" src="https://github.com/user-attachments/assets/a9da82d9-8d19-4ab4-9e9f-8b8ff014a83a" />

# EasyCARe

Plataforma **web** que conecta proprietários de veículos e oficinas mecânicas — um prontuário digital do veículo com histórico de manutenção, orçamentos, serviços realizados e comunicação direta entre as partes.

## Status

🚧 **Fundação** — documentação, agentes e skills organizados. Nenhum código de produção foi escrito ainda.

## Por onde começar

1. Leia `CLAUDE.md` (raiz) — fonte de verdade técnica do projeto.
2. Leia `docs/00-visao-geral/visao-geral.md` para entender o produto.
3. Consulte `docs/07-roadmap/roadmap.md` para a ordem de implementação.
4. Use `.claude/commands/proxima-tarefa.md` para iniciar o desenvolvimento incremental.

## Estrutura

```
EasyCARe/
├── .claude/          # Agentes, skills, comandos, templates e memória para trabalho com Claude
├── docs/              # Documentação completa do produto, numerada por tema (00 a 09)
├── frontend/            # React + TypeScript + Tailwind (SPA web responsiva)
├── backend/               # Node.js + Express + TypeScript (API REST)
├── database/                 # Migrations e seeds do PostgreSQL
├── assets/                     # Assets brutos de design
├── tests/                        # Testes de integração e e2e
└── README.md
```

## Stack

- **Frontend:** React + TypeScript (strict) + Tailwind CSS — projeto **exclusivamente web**, responsivo, sem app nativo.
- **Backend:** Node.js + Express + TypeScript.
- **Banco:** PostgreSQL.
- **Armazenamento:** Object storage S3-compatível (fotos/documentos).

Detalhes completos em `CLAUDE.md` e `docs/03-arquitetura/`.

## Monetização

Gratuito para proprietários; taxa de 15% sobre o valor final de cada serviço concluído; licença mensal/anual para oficinas (valor a definir).

## Trabalhando neste projeto com Claude

Este projeto foi estruturado para uso com Claude (Cowork, Claude Code ou chat):

- `.claude/agents/`: 10 agentes especializados (frontend, backend, database, UI/UX, segurança, testes, performance, devops, arquitetura, revisão).
- `.claude/skills/`: 16 guias técnicos de referência (React, TypeScript, Tailwind, auth, API, banco, segurança, acessibilidade, etc.).
- `.claude/commands/`: fluxos reutilizáveis (`/proxima-tarefa`, `/nova-feature`, `/corrigir-bug`, `/revisar-codigo`, `/atualizar-documentacao`).
- `.claude/templates/`: templates de ADR, endpoint de API, componente, regra de negócio e relatório de entrega.
- `.claude/memory/`: contexto persistente entre sessões — leia `estado-do-projeto.md` antes de continuar o trabalho.
