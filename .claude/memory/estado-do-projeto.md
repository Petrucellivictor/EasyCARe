# Estado do Projeto — EasyCARe WEB

> Este arquivo deve ser atualizado ao final de cada etapa implementada, servindo de "memória" entre sessões diferentes de trabalho (Claude Code, Cowork, chat).

## Fase Atual

**Fundação** — estrutura de documentação, agentes, skills e organização do projeto criada. Nenhuma linha de código de produção foi escrita ainda.

## Decisões Confirmadas

- Produto **exclusivamente web** (responsivo), sem app nativo. Ver `docs/09-decisoes/decisoes-tecnicas.md` (DT-001).
- Stack: React + TypeScript strict + Tailwind (frontend); Node.js + Express + TypeScript + PostgreSQL (backend). Ver DT-002.
- Pagamento é registro declarativo no MVP, sem gateway real. Ver DT-005.

## O que já existe

- [x] Documentação completa em `docs/00` a `docs/09`.
- [x] 10 agentes especializados em `.claude/agents/`.
- [x] 16 skills técnicas em `.claude/skills/`.
- [x] Comandos reutilizáveis em `.claude/commands/`.
- [x] Templates em `.claude/templates/`.
- [x] Repositório Git inicializado e sincronizado com `https://github.com/Petrucellivictor/EasyCARe.git` (branches `main` e `develop`, fluxo Git Flow simplificado — features a partir de `develop` como `feat/<nome>`, seguindo `.claude/skills/git.skill.md`).
- [ ] Nenhum código de `frontend/`, `backend/`, `database/` implementado ainda.

## Próxima Tarefa Sugerida

Ver `docs/07-roadmap/roadmap.md`, seção MVP — primeira tarefa: cadastro/login de proprietário e oficina (autenticação JWT).

## Como retomar o trabalho em uma nova sessão

1. Leia este arquivo primeiro.
2. Leia `CLAUDE.md` (raiz do projeto).
3. Use `.claude/commands/proxima-tarefa.md` para continuar de onde parou.
