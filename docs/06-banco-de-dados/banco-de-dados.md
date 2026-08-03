# Banco de Dados — EasyCARe

PostgreSQL. Tabelas `snake_case`, plural. Toda tabela: `id UUID`, `created_at`, `updated_at`; `deleted_at` (soft delete) em veículos, ordens de serviço e registros financeiros.

## Diagrama de Entidades

```mermaid
erDiagram
    USERS ||--o| VEHICLE_OWNERS : "é um"
    USERS ||--o| SHOP_STAFF : "é um"
    VEHICLE_OWNERS ||--o{ VEHICLES : possui
    REPAIR_SHOPS ||--o{ SHOP_STAFF : possui
    VEHICLES ||--o{ QUOTE_REQUESTS : gera
    REPAIR_SHOPS ||--o{ QUOTE_REQUESTS : recebe
    QUOTE_REQUESTS ||--o{ QUOTES : recebe
    QUOTES ||--o| SERVICE_ORDERS : origina
    VEHICLES ||--o{ SERVICE_ORDERS : possui
    SERVICE_ORDERS ||--o{ SERVICE_ITEMS : detalha
    SERVICE_ORDERS ||--o| PAYMENT_RECORDS : gera
    VEHICLES ||--o{ VEHICLE_PHOTOS : possui
    SERVICE_ORDERS ||--o{ WARRANTY_DOCUMENTS : possui
    SERVICE_ORDERS ||--o| VEHICLE_CHECKLISTS : possui
    VEHICLES ||--o{ CHAT_MESSAGES : referente_a
    VEHICLES ||--o{ MAINTENANCE_REMINDERS : gera
```

## Tabelas Principais

| Tabela | Propósito |
|---|---|
| `users` | Conta de acesso (proprietário ou equipe de oficina) |
| `vehicle_owners` | Dados do proprietário |
| `repair_shops` | Dados da oficina |
| `shop_staff` | Vínculo usuário ↔ oficina, com papel |
| `vehicles` | Cadastro completo do veículo |
| `quote_requests` | Solicitação de orçamento |
| `quotes` | Orçamento enviado pela oficina |
| `service_orders` | Serviço agendado/em andamento/concluído |
| `service_items` | Itens detalhados de uma ordem de serviço |
| `payment_records` | Registro financeiro auditável (inclui taxa da plataforma) |
| `vehicle_photos` | Fotos do veículo |
| `warranty_documents` | Fotos/documentos de garantia e nota fiscal |
| `vehicle_checklists` | Checklist de entrada (opcional) |
| `chat_messages` | Mensagens entre proprietário e oficina |
| `maintenance_reminders` | Regras e disparos de manutenção preventiva |

## Campos-chave de `vehicles`

`vehicle_type`, `brand`, `model`, `year`, `fuel_type`, `transmission_type`, `engine` (opcional), `current_km`, `avg_weekly_km` (opcional). Nenhum desses três enums estava com valores fechados na documentação original (PRD/regras de negócio só citavam os nomes dos campos) — definidos na Fase 2:

- `vehicle_type`: `car` | `motorcycle` | `truck` | `bus` (corresponde a carro/moto/caminhão/ônibus do PRD).
- `fuel_type`: `gasoline` | `ethanol` | `flex` | `diesel` | `gnv` | `electric` | `hybrid`.
- `transmission_type`: `manual` | `automatic` | `cvt`.

Placa do veículo **não faz parte do schema** — a documentação (API, banco, PRD) nunca a lista como campo; não implementada na Fase 2.

## Campos-chave de `service_orders`

`status` (`scheduled`/`in_progress`/`completed`/`cancelled`), `final_value`, `payment_method`, `platform_fee` (15% de `final_value`, calculado na conclusão).

## Políticas de Segurança

- Acesso ao banco restrito à camada de repositories do backend.
- `payment_records` nunca sobrescrito sem gerar novo registro auditável.
- Proprietário só acessa veículos próprios; oficina só acessa veículos com orçamento/serviço vinculado.
- Soft delete em `vehicles`, `service_orders`, `payment_records` — nunca `DELETE` físico.

## Migrations

Numeradas, reversíveis (`up`/`down`), nunca editadas após aplicadas em produção. Local: `backend/src/migrations/` (ver `docs/03-arquitetura/estrutura-de-pastas.md`).
