# Estado do Projeto — EasyCARe WEB

> Este arquivo deve ser atualizado ao final de cada etapa implementada, servindo de "memória" entre sessões diferentes de trabalho (Claude Code, Cowork, chat).

## Fase Atual

**Implementação — Fase 1 de 10 concluída e validada com banco real (Autenticação & Contas).** Plano completo em `C:\Users\victor.petrucelli\.claude\plans\spicy-petting-garden.md` (MVP + Versão 1.0 do roadmap, em 10 fases sequenciais, aprovado pelo usuário). Próxima fase: **Fase 2 — Veículos**.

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
- [x] **Fase 1 (Autenticação & Contas) implementada e validada com banco real:** migrations `users`/`vehicle_owners`/`repair_shops`/`shop_staff` (`backend/src/migrations/`, script `backend/scripts/migrate.mjs` — `npm run migrate` / `migrate:down` / `migrate:test`, este último aponta para `easycare_test`); repositories+`auth.service` (registro transacional, login, refresh, logout, `getCurrentUser`)+`auth.middleware`(`requireAuth`)+`auth.controller`+`auth.route` (`/api/v1/auth/{register,login,refresh,logout,me}`); `error.middleware` agora trata `ZodError` como `400 VALIDATION_ERROR`. **`npm test -w backend` passa com 11/11 testes contra o banco `easycare_test` real** (migrado). Frontend: `AuthContext`+`apiClient` (token de acesso em memória, refresh automático em 401, cookie `HttpOnly` cuidado pelo backend), páginas `LoginPage`/`RegisterPage` (com seletor de perfil proprietário/oficina), `Header` da landing mostra "Olá, {nome}"/"Sair" quando autenticado — confirmado visualmente com login real (Playwright).
- [x] **Banco de dados local configurado.** PostgreSQL 18 já estava instalado como serviço Windows; a sessão não tinha privilégios de admin nem a senha do superusuário `postgres`, então a senha foi redefinida via script PowerShell elevado (executado uma vez pelo usuário) que libera `trust` só durante a própria execução e reverte `pg_hba.conf` ao final. Role `easycare_app` e bancos `easycare_dev`/`easycare_test` criados; `backend/.env` (gitignored, **nunca commitado**) preenchido com `DATABASE_URL` real e segredos JWT gerados — é a única fonte de verdade das credenciais; a senha do superusuário `postgres` foi comunicada ao usuário apenas no chat (não persistida em nenhum arquivo do projeto). Se `backend/.env` for perdido, repita o fluxo de reset de senha (ver histórico da conversa) ou redefina a senha do `postgres` novamente.
- [x] **2 usuários de teste criados via fluxo real de registro** (não INSERT direto — exercita as regras de negócio): proprietário `proprietario.teste@easycare.dev` / senha `Teste@1234` (cria `users`+`vehicle_owners`); oficina `oficina.teste@easycare.dev` / senha `Teste@1234` (cria `users`+`repair_shops` "Oficina Teste"+`shop_staff` como `owner`). Login de ambos verificado.
- [ ] Fases 2 a 9 (Veículos, Oficinas, Orçamentos, Ordens de Serviço+Pagamento, Fotos/Documentos, Chat, Notificações Preventivas, Relatórios) ainda não implementadas.

## Próxima Tarefa Sugerida

Fase 2 do plano — Veículos (CRUD, posse restrita ao proprietário autenticado, telas de lista/formulário/detalhe, componente `VehicleCard`). Sem bloqueios pendentes — banco, migrations e auth já validados.

## Como retomar o trabalho em uma nova sessão

1. Leia este arquivo primeiro.
2. Leia `CLAUDE.md` (raiz do projeto) e o plano em `C:\Users\victor.petrucelli\.claude\plans\spicy-petting-garden.md`.
3. `backend/.env` já existe localmente com credenciais reais (gitignored — se não existir mais, as credenciais estão registradas acima). `npm run dev` na raiz sobe tudo.
4. Continue pela Fase 2 do plano.
