# Estado do Projeto — EasyCARe

> Atualize ao final de cada etapa.

## Fase atual
**Etapa 2 concluída (MVP do proprietário)** em 08/12/2026. Stack: Next.js 16 + Supabase (DT-006).

## O que existe
- Banco completo (`supabase/migrations`): todas as tabelas da especificação, RLS, auditoria, regras de negócio em gatilhos, storage privado, planos e catálogo.
- Testes: `npm test` (44 unitários) e `npm run test:db` (RLS e regras em PostgreSQL 16).
- App do proprietário completo, Admin (visão geral e planos), página pública, termos e privacidade (minutas).
- Integrações implementadas e desligadas até haver credenciais: Resend, Web Push, Asaas.

## Pendências de configuração
Projeto Supabase, variáveis de ambiente, templates de e-mail com `token_hash`, primeiro super_admin, preços dos planos, credenciais Resend/VAPID/Asaas, revisão jurídica dos textos LGPD. Ver `docs/SETUP.md`.

## Próxima etapa
Etapa 3 — telas do módulo Oficina (banco pronto). Antes: gestão de membros/convites (Família/Frota) e tela de catálogo técnico no Admin.
