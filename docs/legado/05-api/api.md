# API — Contrato — EasyCARe

## Convenções

- Base URL: `/api/v1`. JSON em request/response. `Authorization: Bearer <access_token>` em rotas protegidas. Datas ISO 8601 UTC.

### Envelope de resposta
```json
{ "data": {}, "meta": {} }
```
```json
{ "error": { "code": "QUOTE_NOT_APPROVED", "message": "...", "details": {} } }
```

## Autenticação
- `POST /auth/register` `{ email, password, role, full_name }`
- `POST /auth/login` `{ email, password }` → `{ access_token, expires_in }` + cookie `refresh_token`
- `POST /auth/refresh` / `POST /auth/logout`

## Veículos
- `POST /vehicles` `{ vehicle_type, brand, model, year, fuel_type, transmission_type, engine, current_km, avg_weekly_km }`
- `GET /vehicles` (proprietário — lista os próprios)
- `GET /vehicles/:id` / `PATCH /vehicles/:id`

## Orçamentos
- `POST /vehicles/:id/quote-requests` `{ shop_id, description }`
- `POST /quote-requests/:id/quotes` `{ estimated_value, description }`
- `PATCH /quotes/:id/approve` / `PATCH /quotes/:id/reject`

## Ordens de Serviço
- `POST /quotes/:id/service-orders` `{ scheduled_at }`
- `POST /vehicles/:id/service-orders` (serviço direto, sem orçamento)
- `PATCH /service-orders/:id/complete` `{ final_value, payment_method, items[] }` → retorna `platform_fee` calculada
- `GET /vehicles/:id/service-orders`

## Fotos e Documentos
- `POST /vehicles/:id/photos/upload-url` → URL assinada
- `POST /vehicles/:id/photos` `{ storage_key, photo_type }`
- `POST /service-orders/:id/warranty-documents` `{ storage_key, document_type }`

## Checklist
- `POST /service-orders/:id/checklist` `{ items[], notes }`

## Chat
- `POST /vehicles/:id/messages` `{ content, attachment_key }`
- `GET /vehicles/:id/messages?page=1`

## Notificações
- `GET /vehicles/:id/maintenance-reminders`

## Relatórios
- `GET /vehicles/:id/reports/history?format=pdf|xlsx`
- `GET /shops/:id/reports/revenue?format=pdf|xlsx&from=...&to=...`

## Erros de Negócio

| code | Significado |
|---|---|
| `INVALID_CREDENTIALS` | E-mail ou senha incorretos |
| `EMAIL_ALREADY_EXISTS` | E-mail já cadastrado |
| `QUOTE_ALREADY_DECIDED` | Orçamento já foi aprovado/rejeitado |
| `QUOTE_NOT_APPROVED` | Serviço criado a partir de orçamento não aprovado |
| `SERVICE_ORDER_ALREADY_COMPLETED` | Conclusão de ordem já concluída |
| `FORBIDDEN` | Ação não permitida para o usuário autenticado |
