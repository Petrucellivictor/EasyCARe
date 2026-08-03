# Estado do Projeto — EasyCARe WEB

> Este arquivo deve ser atualizado ao final de cada etapa implementada, servindo de "memória" entre sessões diferentes de trabalho (Claude Code, Cowork, chat).

## Fase Atual

**Implementação — Fase 1 de 10 concluída no código (Autenticação & Contas), bloqueada na validação real por falta do banco local.** Plano completo em `C:\Users\victor.petrucelli\.claude\plans\spicy-petting-garden.md` (MVP + Versão 1.0 do roadmap, em 10 fases sequenciais, aprovado pelo usuário). Próxima fase: **Fase 2 — Veículos** (só depois que a Fase 1 for validada com banco real).

## Decisões Confirmadas

- Produto **exclusivamente web** (responsivo), sem app nativo. Ver `docs/09-decisoes/decisoes-tecnicas.md` (DT-001).
- Stack: React + TypeScript strict + Tailwind (frontend); Node.js + Express + TypeScript + PostgreSQL (backend). Ver DT-002.
- Pagamento é registro declarativo no MVP, sem gateway real. Ver DT-005.
- DT-006: TanStack Query para estado de servidor no frontend. DT-007: storage local via adapter de filesystem (porta `StorageService`) em dev, sem Docker/MinIO. DT-008: `react-router-dom` mantido em ^7.1 apesar do advisory GHSA-qwww-vcr4-c8h2 (inaplicável — sem RSC/framework mode no projeto).

## Inconsistências de documentação pendentes de resolução (ver plano)

1. Falta `GET /shops`/`GET /shops/:id` em `docs/05-api/api.md` — será adicionado na Fase 3 (Oficinas & Equipe).
2. `POST /vehicles/:id/messages` não recebe `shop_id` — será corrigido na Fase 7 (Chat).
3. Checklist de entrada é V2.0 no roadmap — **fora do escopo atual** (MVP + V1.0), não será implementado nesta rodada.

Resolvidas na Fase 1: `POST /auth/register` ganhou `shop_name` (obrigatório quando `role=shop_staff`), `docs/06-banco-de-dados/banco-de-dados.md` corrigido para apontar `backend/src/migrations/`, e foi adicionado `GET /auth/me` (não estava no contrato original, necessário para o critério de aceite "rota protegida sem token → 401").

## O que já existe

- [x] Documentação completa em `docs/00` a `docs/09` (agora incluindo DT-006 a DT-008).
- [x] 10 agentes especializados em `.claude/agents/`.
- [x] 16 skills técnicas em `.claude/skills/`.
- [x] Comandos reutilizáveis em `.claude/commands/`.
- [x] Templates em `.claude/templates/`.
- [x] Repositório Git inicializado e sincronizado com `https://github.com/Petrucellivictor/EasyCARe.git` (branches `main` e `develop`, fluxo Git Flow simplificado — features a partir de `develop` como `feat/<nome>`, seguindo `.claude/skills/git.skill.md`).
- [x] **Fase 0 (Scaffold) implementada:** monorepo npm workspaces (`frontend`, `backend`); backend Express+TS strict+`pg`+`node-pg-migrate`+`zod`+JWT+bcrypt com `GET /api/v1/health`; frontend Vite+React+TS strict+Tailwind com React Router + TanStack Query. `npm run dev` na raiz sobe os dois; `npm run typecheck`/`lint`/`test` passam nos dois workspaces.
- [x] **Landing page pública implementada** (`frontend/src/pages/LandingPage.tsx` + `pages/landing/*`): Header sticky, Hero com blobs animados e logo, ValueProps, Como Funciona, Para Oficinas, carrossel de destaques (`components/molecules/Carousel.tsx`, acessível, autoplay pausável, respeita `prefers-reduced-motion`), Segurança, CTA final, Footer. Usa a logo real em `frontend/src/assets/logo-easycare.png` (cópia de `assets/brand/LogoEasyCARe.png`, fonte de verdade do design). **Paleta do design system atualizada** (navy `#123C61`/`accent` verde-água `#14A487`) para bater com as cores reais da logo — ver `docs/04-ui-ux/design-system.md` e `frontend/tailwind.config.ts`. CTAs ("Comece agora", "Entrar") apontam para `/cadastro` e `/entrar`, que ainda não existem — caem no `NotFoundPage` estilizado até a Fase 1 criar essas rotas de fato. Validado com Playwright (scroll simulado, sem erros de console, desktop e mobile) e contraste WCAG AA verificado manualmente nos pares de cor novos.
- [x] **Fase 1 (Autenticação & Contas) implementada no código:** migrations `users`/`vehicle_owners`/`repair_shops`/`shop_staff` (`backend/src/migrations/`, script `backend/scripts/migrate.mjs` — `npm run migrate` / `migrate:down` / `migrate:test`, este último aponta para `easycare_test`); repositories+`auth.service` (registro transacional, login, refresh, logout, `getCurrentUser`)+`auth.middleware`(`requireAuth`)+`auth.controller`+`auth.route` (`/api/v1/auth/{register,login,refresh,logout,me}`); `error.middleware` agora trata `ZodError` como `400 VALIDATION_ERROR`; testes de integração em `backend/tests/integration/auth.test.ts` (10 casos: registro dos dois perfis, e-mail duplicado, shop_name faltante, login certo/errado, `/auth/me` autenticado/não, refresh+logout) — **escritos e com typecheck/lint limpos, mas não executados com sucesso ainda** (falham por falta do banco real, ver bloqueio abaixo). Frontend: `AuthContext`+`apiClient` (token de acesso em memória, refresh automático em 401, cookie `HttpOnly` cuidado pelo backend), páginas `LoginPage`/`RegisterPage` (com seletor de perfil proprietário/oficina), `Header` da landing agora mostra "Olá, {nome}"/"Sair" quando autenticado. Validado manualmente no navegador (Playwright): formulários renderizam, erro do servidor aparece de forma amigável sem quebrar a página — mas ainda sem persistência real.
- [ ] Fases 2 a 9 (Veículos, Oficinas, Orçamentos, Ordens de Serviço+Pagamento, Fotos/Documentos, Chat, Notificações Preventivas, Relatórios) ainda não implementadas.

## Ação pendente do usuário (bloqueia validar a Fase 1 e tudo que vem depois)

Rodar `database/setup-local.sql` (via `psql -U postgres` ou pgAdmin) para criar o role `easycare_app` e os bancos `easycare_dev`/`easycare_test`, depois copiar `backend/.env.example` para `backend/.env` preenchendo `DATABASE_URL` (com a senha escolhida) e os dois segredos JWT. Sem isso, `npm run migrate`, `npm run migrate:test` e `npm test -w backend` (suíte de auth) continuam falhando com erro de autenticação do Postgres — é o único bloqueio real, todo o código já foi escrito e passa typecheck/lint.

## Próxima Tarefa Sugerida

1. Confirmar que o usuário rodou `database/setup-local.sql` e criou `backend/.env`.
2. Rodar `npm run migrate` e `npm run migrate:test`, depois `npm test -w backend` para validar a suíte de auth de ponta a ponta com banco real.
3. Seguir para a Fase 2 do plano — Veículos (CRUD, posse restrita ao proprietário, telas de lista/formulário/detalhe).

## Como retomar o trabalho em uma nova sessão

1. Leia este arquivo primeiro.
2. Leia `CLAUDE.md` (raiz do projeto) e o plano em `C:\Users\victor.petrucelli\.claude\plans\spicy-petting-garden.md`.
3. Confirme se o usuário já rodou `database/setup-local.sql` e criou `backend/.env` — caso não, isso é o bloqueio atual.
4. Se o banco já existe, rode as migrations (`npm run migrate` e `migrate:test`) e a suíte de testes do backend antes de seguir para a Fase 2.
