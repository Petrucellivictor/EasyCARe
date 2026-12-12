# Estado do Projeto — EasyCARe

> Atualize ao final de cada etapa.

## Fase atual
**Etapa 4 concluída (Admin + relatórios da oficina) e novo design system (DT-011)** em 09/12/2026. Stack: Next.js 16 + Supabase (DT-006).

## O que existe
- Banco completo (`supabase/migrations`): todas as tabelas da especificação, RLS, auditoria, regras de negócio em gatilhos, storage privado, planos e catálogo.
- Testes: `npm test` (76 unitários) e `npm run test:db` (RLS e regras em PostgreSQL 16, testes 10 a 17 e seed).
- App do proprietário completo, membros/convites e várias contas, busca de oficinas, agendamento, aprovação de orçamento, checklist, chat e avaliação.
- Módulo Oficina em `/app/oficina` (cadastro com aprovação, agenda, OS, orçamento, checklists, garantias, entrega para o histórico, clientes, serviços, equipe).
- Admin: visão geral, usuários e níveis de acesso, assinaturas, planos, oficinas, moderação/LGPD, catálogo, base de veículos, intervalos técnicos e auditoria (menu por papel).
- Relatórios da oficina em `/app/oficina/relatorios`.
- 12/12: histórico para venda (`/historico/[token]`, DT-015), checklist pré-viagem (`/app/veiculos/[id]/checklist`, DT-016), caixa de solicitações da oficina (`/app/oficina/solicitacoes`, DT-017).
- Design system "marinho e verde-água" (DT-012, sobre a base do DT-011; `globals.css`, `components/dashboard`, componentes em `components/vehicle`, `components/maintenance`, `components/theme`).
- Integrações implementadas e desligadas até haver credenciais: Resend, Web Push, Asaas.

## Pendências de configuração
Projeto Supabase, variáveis de ambiente, templates de e-mail com `token_hash`, primeiro super_admin, preços dos planos, credenciais Resend/VAPID/Asaas, revisão jurídica dos textos LGPD. Ver `docs/SETUP.md`.

## Próxima etapa
Etapa 5 — classificados, GPS/OBD. Antes disso: configurar Supabase e testar ponta a ponta.
