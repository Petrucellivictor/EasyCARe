# Skill: Design de API REST

## Conceitos
- **Recurso:** substantivo no plural (`/vehicles`, `/service-orders`).
- **Idempotência:** `GET`/`PUT`/`DELETE` idempotentes; `POST` cria algo novo a cada chamada.
- **Envelope de resposta:** formato consistente conforme `docs/legado/05-api/api.md`.

## Padrões
- Versionamento desde o início: `/api/v1/...`.
- Filtros/paginação via query string.
- Erros de negócio usam `code` estável, não só mensagem em texto livre.

## Regras
- Nunca remover/renomear campo de resposta em uso sem depreciação.
- Toda rota documentada em `docs/legado/05-api/api.md` antes/junto da implementação.

## Exemplos

```
GET /api/v1/vehicles/:id/maintenance-reminders
→ 200 { "data": [{ "rule_type": "oil_change_km", "trigger_km": 45000 }] }

POST /api/v1/quotes/:id/service-orders
→ 201 { "data": { "id": "...", "status": "scheduled" } }
→ 422 { "error": { "code": "QUOTE_NOT_APPROVED", "message": "..." } }
```

## Erros Comuns
- Retornar HTTP 200 mesmo em erro de negócio.
- Misturar formatos de resposta entre endpoints.
- Expor detalhes internos (stack trace) na mensagem de erro.

## Boas Práticas
- Um endpoint, uma responsabilidade clara.
- Paginar listas que podem crescer sem limite.

## Checklist de Validação
- [ ] Endpoint documentado em `docs/legado/05-api/api.md`?
- [ ] Segue o envelope de resposta padrão?
- [ ] Erros de negócio têm `code` estável?
