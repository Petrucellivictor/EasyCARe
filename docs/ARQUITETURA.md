# Arquitetura do EasyCARe

## Visão geral

```
Navegador (web responsivo, mobile-first)
   │  HTTPS
   ▼
Next.js 16 (App Router) — frontend + backend (Node.js)
   ├─ Server Components: leitura com o cliente do usuário (RLS aplicado)
   ├─ Server Actions: escrita validada (zod) + regras no banco
   ├─ Route Handlers (REST): arquivos, exportações, push, webhooks, cron
   └─ Proxy: renovação de sessão e redirecionamento otimista
   │
   ▼
Supabase
   ├─ PostgreSQL 16: dados, RLS, gatilhos de regra de negócio, auditoria
   ├─ Auth: e-mail/senha, verificação de e-mail, recuperação, MFA (TOTP), sessões
   └─ Storage privado com URLs assinadas de 60 s; arquivos grandes entram pelo bucket de passagem upload-inbox (DT-022)
   │
   ├─ Job diário (Vercel Cron → /api/cron/maintenance): recalcula previsões e notifica
   ├─ Resend (e-mail) · Web Push (VAPID) · WhatsApp (futuro)
   └─ Asaas (cobrança recorrente: Pix, boleto, cartão tokenizado no gateway)
```

### Por que essa stack
- **Uma base de código** (Next.js) para web, tablet e celular, como já decidido (DT-001: produto web).
- **Supabase** entrega Postgres gerenciado + Auth com MFA + Storage privado + RLS, reduzindo infraestrutura própria. O código não depende de recursos proprietários além do Auth/Storage; o banco é Postgres puro (migrations SQL versionadas).
- **Regras críticas no banco** (limite de veículos, km só por leitura, histórico imutável, aprovação de orçamento, selo de verificação): valem para qualquer cliente (web, app futuro, API), não só para a interface.

## Camadas de segurança
1. **RLS em todas as tabelas** (`supabase/migrations/…_rls.sql`): proprietário só vê a própria organização; oficina só vê veículos com autorização ativa (`vehicle_access_grants`) e no escopo concedido (básico, histórico, documentos).
2. **Funções SECURITY DEFINER** com `search_path` vazio para operações atômicas (`record_maintenance`, `void_maintenance_record`, `change_org_plan`).
3. **Chave secreta** (service role) usada apenas no servidor, depois da checagem de acesso, para recálculo de previsões, job e webhooks.
4. **Auditoria append-only** (`audit_logs`) por gatilhos em veículos, registros, planos, assinaturas, pagamentos, membros, intervalos, verificações e papéis.
5. **Cabeçalhos de segurança** (HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy) em `next.config.ts`.

## Modelo de dados (resumo)
| Domínio | Tabelas |
|---|---|
| Contas | `profiles`, `organizations` (pessoal/família/empresa), `organization_members` (titular, admin, gestor, motorista, leitura), `organization_invitations` |
| Planos | `subscription_plans`, `subscriptions`, `subscription_events`, `payments`, `payment_webhook_events` |
| Veículos | `vehicle_makes`, `vehicle_models`, `vehicle_versions`, `vehicles`, `vehicle_specifications`, `vehicle_odometer_readings` (VehicleUsage), `telemetry_sources`, `vehicle_documents` |
| Manutenção | `maintenance_catalog`, `maintenance_intervals`, `maintenance_schedules`, `maintenance_records`, `maintenance_record_items`, `maintenance_record_parts`, `maintenance_attachments` |
| Notificações | `notifications` (dedupe), `notification_deliveries`, `notification_preferences`, `push_subscriptions` |
| Oficinas | `workshops`, `workshop_employees`, `workshop_services`, `workshop_customers`, `vehicle_access_grants`, `appointments`, `appointment_events`, `service_orders`, `service_order_items`, `service_order_status_history`, `quote_approvals`, `checklists`, `checklist_items`, `warranties`, `chat_conversations`, `chat_messages`, `reviews` |
| Classificados | `vehicle_listings`, `listing_verifications` (RENAVAM/chassi cifrados), `listing_favorites`, `listing_reports` |
| LGPD/Auditoria | `audit_logs`, `consents`, `data_subject_requests` |

Correspondência com a lista da especificação: Users → `auth.users` + `profiles`; VehicleUsage → `vehicle_odometer_readings`; Customers → `workshop_customers`.

## Motor de manutenção (`src/lib/maintenance/engine.ts`)
- Funções puras e testadas. Entrada: intervalo (km/meses, normal e severo, com fonte e confiabilidade), linha de base (última realização válida), uso (km atual, data da leitura, média semanal, uso severo).
- `dueKm = base.km + intervalo_km`; `dataPorTempo = base.data + meses`; `dataPorKm = leitura + (dueKm − kmAtual) / (média semanal / 7)`.
- **Vence pelo primeiro limite**: `estimatedDueDate = min(dataPorKm, dataPorTempo)`; `dueBy = km | time`.
- Status: vencida (< 0 dias ou km), urgente (≤ 7 dias ou ≤ 3% do intervalo, entre 100 e 500 km), próxima (≤ 30 dias ou ≤ 10%, entre 300 e 1.500 km), programada (≤ 60 dias ou agendada), em dia.
- **Sem dados, sem invenção**: sem intervalo → `not_configured`; sem última realização → `needs_baseline`.
- Prioridade de intervalo: veículo (usuário) > versão > modelo; depois confiabilidade e data.
- Registro de manutenção reinicia o ciclo (nova `cycleKey`); registros anulados são ignorados.

## Notificações (`src/lib/maintenance/notifications.ts`)
- Faixas por dias (30, 20, 15, 7, 1, 0) e por km (1000, 500, 200), configuráveis por usuário; após o vencimento, a cada N dias.
- Uma notificação por faixa e ciclo: `dedupe_key` único no banco (`usuário:agenda:ciclo:gatilho`).
- Canais: no app (sempre), e-mail (Resend), push (VAPID). Cada envio fica em `notification_deliveries` (enviado, falhou, ignorado por falta de configuração).

## Equipe de agentes e memória
`.claude/agents` define os papéis (CEO, arquiteto, CMO, CFO, pesquisador, programadores de backend e frontend, testador, auditor, fiscalizador, RH, memória) e `/piloto` conduz um pedido grande: reunião de abertura, construção, testes, auditoria, correção e publicação. As regras da equipe estão em `nucleo/CLAUDE.md`. `nucleo/` guarda memória, plano, tarefas e diário em Markdown (abre como cofre do Obsidian). `npm run nucleo -- buscar "termo"` procura nesses textos.

## Módulos avançados
- **Classificados:** `/app/classificados` e `/anuncios`; documentos de verificação cifrados com `DATA_ENCRYPTION_KEY`.
- **Tempo real:** conversas pelo Supabase Realtime, com o mesmo RLS das tabelas.
- **Frota e integrações:** `/app/frota`, API `/api/v1` com chave guardada só como hash, telemetria e viagem por GPS com consentimento.
- **IA:** `src/lib/ai` retira dados pessoais antes do envio e aplica alertas de segurança fixos, fora do modelo.
- **Decisão sobre o que foi visto:** `service_order_view` entrega o conteúdo e a impressão na mesma leitura (DT-019).
