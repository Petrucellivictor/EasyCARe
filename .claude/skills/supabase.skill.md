# Skill: Supabase (referência — não adotado atualmente)

> **Status atual:** o EasyCARe usa Node.js + Express + PostgreSQL "puro" (ver `docs/09-decisoes/`). Mantido como referência para reavaliação futura.

## Conceitos
- Supabase oferece PostgreSQL gerenciado + auth + storage + realtime prontos via API/SDK.
- **Row Level Security (RLS):** controla acesso a linhas por usuário — relevante para dados financeiros e de veículo.

## Quando Reconsiderar
- Reduzir manutenção de infraestrutura de auth/backend.
- Necessidade de realtime (ex: chat, status de ordem de serviço ao vivo) sem WebSockets manuais.

## Regras (caso adotado)
- RLS habilitado em toda tabela com dado sensível, com policies por `role`.
- Chave `service_role` nunca exposta ao frontend.

## Checklist (caso adotado)
- [ ] RLS habilitado em todas as tabelas sensíveis?
- [ ] Nenhuma chave `service_role` exposta no frontend?
- [ ] Policies testadas para cada `role` (vehicle_owner, shop_staff)?
