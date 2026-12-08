# Estado do Projeto — EasyCARe

> Atualize ao final de cada etapa.

## Fase atual
**Etapa 3 concluída (Oficina + membros + catálogo técnico)** em 08/12/2026. Stack: Next.js 16 + Supabase (DT-006). Decisões da etapa em DT-010.

## O que existe
- Banco completo (`supabase/migrations`): todas as tabelas da especificação, RLS, auditoria, regras de negócio em gatilhos, storage privado, planos e catálogo.
- Testes: `npm test` (49 unitários) e `npm run test:db` (RLS e regras em PostgreSQL 16, incluindo `11_etapa3_test.sql`).
- App do proprietário completo, membros/convites e várias contas, busca de oficinas, agendamento, aprovação de orçamento, checklist, chat e avaliação.
- Módulo Oficina em `/app/oficina` (cadastro com aprovação, agenda, OS, orçamento, checklists, garantias, entrega para o histórico, clientes, serviços, equipe).
- Admin: visão geral, planos, aprovação de oficinas, catálogo, base de veículos e intervalos técnicos com fonte.
- Integrações implementadas e desligadas até haver credenciais: Resend, Web Push, Asaas.

## Pendências de configuração
Projeto Supabase, variáveis de ambiente, templates de e-mail com `token_hash`, primeiro super_admin, preços dos planos, credenciais Resend/VAPID/Asaas, revisão jurídica dos textos LGPD. Ver `docs/SETUP.md`.

## Próxima etapa
Etapa 4 — Admin restante (usuários, assinaturas/pagamentos, moderação, níveis de acesso) e relatórios da oficina. Etapa 5 — classificados, GPS/OBD.
