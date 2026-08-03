# Estado do Projeto — EasyCARe WEB

> Este arquivo deve ser atualizado ao final de cada etapa implementada, servindo de "memória" entre sessões diferentes de trabalho (Claude Code, Cowork, chat).

## Fase Atual

**Implementação — Fase 0 de 10 concluída (Scaffold).** Plano completo em `C:\Users\victor.petrucelli\.claude\plans\spicy-petting-garden.md` (MVP + Versão 1.0 do roadmap, em 10 fases sequenciais, aprovado pelo usuário). Próxima fase: **Fase 1 — Autenticação & Contas**.

## Decisões Confirmadas

- Produto **exclusivamente web** (responsivo), sem app nativo. Ver `docs/09-decisoes/decisoes-tecnicas.md` (DT-001).
- Stack: React + TypeScript strict + Tailwind (frontend); Node.js + Express + TypeScript + PostgreSQL (backend). Ver DT-002.
- Pagamento é registro declarativo no MVP, sem gateway real. Ver DT-005.
- DT-006: TanStack Query para estado de servidor no frontend. DT-007: storage local via adapter de filesystem (porta `StorageService`) em dev, sem Docker/MinIO. DT-008: `react-router-dom` mantido em ^7.1 apesar do advisory GHSA-qwww-vcr4-c8h2 (inaplicável — sem RSC/framework mode no projeto).

## Inconsistências de documentação pendentes de resolução (ver plano)

1. Falta `GET /shops`/`GET /shops/:id` em `docs/05-api/api.md` — será adicionado na Fase 3 (Oficinas & Equipe).
2. `POST /vehicles/:id/messages` não recebe `shop_id` — será corrigido na Fase 7 (Chat).
3. Checklist de entrada é V2.0 no roadmap — **fora do escopo atual** (MVP + V1.0), não será implementado nesta rodada.

## O que já existe

- [x] Documentação completa em `docs/00` a `docs/09` (agora incluindo DT-006 a DT-008).
- [x] 10 agentes especializados em `.claude/agents/`.
- [x] 16 skills técnicas em `.claude/skills/`.
- [x] Comandos reutilizáveis em `.claude/commands/`.
- [x] Templates em `.claude/templates/`.
- [x] Repositório Git inicializado e sincronizado com `https://github.com/Petrucellivictor/EasyCARe.git` (branches `main` e `develop`, fluxo Git Flow simplificado — features a partir de `develop` como `feat/<nome>`, seguindo `.claude/skills/git.skill.md`).
- [x] **Fase 0 (Scaffold) implementada:** monorepo npm workspaces (`frontend`, `backend`); backend Express+TS strict+`pg`+`node-pg-migrate`+`zod`+JWT+bcrypt com `GET /api/v1/health`; frontend Vite+React+TS strict+Tailwind com React Router + TanStack Query. `npm run dev` na raiz sobe os dois; `npm run typecheck`/`lint`/`test` passam nos dois workspaces.
- [x] **Landing page pública implementada** (`frontend/src/pages/LandingPage.tsx` + `pages/landing/*`): Header sticky, Hero com blobs animados e logo, ValueProps, Como Funciona, Para Oficinas, carrossel de destaques (`components/molecules/Carousel.tsx`, acessível, autoplay pausável, respeita `prefers-reduced-motion`), Segurança, CTA final, Footer. Usa a logo real em `frontend/src/assets/logo-easycare.png` (cópia de `assets/brand/LogoEasyCARe.png`, fonte de verdade do design). **Paleta do design system atualizada** (navy `#123C61`/`accent` verde-água `#14A487`) para bater com as cores reais da logo — ver `docs/04-ui-ux/design-system.md` e `frontend/tailwind.config.ts`. CTAs ("Comece agora", "Entrar") apontam para `/cadastro` e `/entrar`, que ainda não existem — caem no `NotFoundPage` estilizado até a Fase 1 criar essas rotas de fato. Validado com Playwright (scroll simulado, sem erros de console, desktop e mobile) e contraste WCAG AA verificado manualmente nos pares de cor novos.
- [ ] Banco de dados local ainda não criado pelo usuário — ver `database/setup-local.sql` (bloqueia rodar `npm run migrate` de fato; a validação da Fase 0 foi feita com `.env` temporário sem tocar no banco real).
- [ ] Fases 1 a 9 (Autenticação, Veículos, Oficinas, Orçamentos, Ordens de Serviço+Pagamento, Fotos/Documentos, Chat, Notificações Preventivas, Relatórios) ainda não implementadas.

## Ação pendente do usuário (bloqueia Fase 1 em diante)

Rodar `database/setup-local.sql` (via `psql -U postgres` ou pgAdmin) para criar o role `easycare_app` e os bancos `easycare_dev`/`easycare_test`, depois copiar `backend/.env.example` para `backend/.env` preenchendo `DATABASE_URL` (com a senha escolhida) e os dois segredos JWT.

## Próxima Tarefa Sugerida

Fase 1 do plano — Autenticação & Contas (`POST /auth/register`, `/login`, `/refresh`, `/logout`, tabelas `users`/`vehicle_owners`/`repair_shops`/`shop_staff`, telas de Login/Cadastro). Depende do usuário concluir a criação do banco local (ver acima).

## Como retomar o trabalho em uma nova sessão

1. Leia este arquivo primeiro.
2. Leia `CLAUDE.md` (raiz do projeto) e o plano em `C:\Users\victor.petrucelli\.claude\plans\spicy-petting-garden.md`.
3. Confirme se o usuário já rodou `database/setup-local.sql` e criou `backend/.env` — caso não, isso é o bloqueio atual.
4. Continue pela Fase 1 do plano.
