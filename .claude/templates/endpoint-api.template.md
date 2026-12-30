# Template: Novo Endpoint de API

Copie este bloco para `docs/legado/05-api/api.md` ao documentar um novo endpoint.

```markdown
### `MÉTODO /api/v1/recurso/:id/sub-recurso`

**Autenticação:** [role exigido, ex: proprietário / oficina]

**Request:**
```json
{ "campo": "valor" }
```

**Response 2XX:**
```json
{ "data": { } }
```

**Erros:**
- `CODE_DO_ERRO` — [descrição da condição que causa esse erro]
```
