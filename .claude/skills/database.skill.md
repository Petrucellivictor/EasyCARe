# Skill: Modelagem de Dados

## Conceitos
- **Normalização:** evitar duplicação de dado (nome da oficina não é repetido em cada ordem de serviço, é referenciado por `shop_id`).
- **Soft delete:** marcar `deleted_at` em vez de excluir fisicamente — essencial para veículos e dados financeiros.
- **Constraint vs. regra de aplicação:** o banco garante integridade estrutural; regras mais complexas (ex: "orçamento só decidido uma vez") vivem no service.

## Padrões
- Toda entidade principal (`vehicles`, `repair_shops`, `quotes`, `service_orders`) documentada em `docs/legado/06-banco-de-dados/` com diagrama Mermaid atualizado.
- Relacionamentos sempre via FK explícita.

## Regras
- Nenhuma tabela sem `id`, `created_at`, `updated_at`.
- Tabelas com dado de veículo/serviço/financeiro sempre com `deleted_at`.
- Toda FK possui índice.

## Exemplos

```sql
CREATE TABLE service_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  shop_id UUID NOT NULL REFERENCES repair_shops(id),
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','in_progress','completed','cancelled')),
  final_value NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_service_orders_shop_scheduled ON service_orders(shop_id, scheduled_at);
```

## Erros Comuns
- Esquecer índice em coluna usada para busca frequente.
- Usar `DELETE` físico em veículo/serviço, perdendo histórico.
- Guardar enum como texto livre sem `CHECK`.

## Boas Práticas
- Nomear FK sempre como `<entidade_singular>_id`.
- Documentar colunas sensíveis com comentário explícito.
- Revisar `docs/legado/06-banco-de-dados/` a cada migration.

## Checklist de Validação
- [ ] Tabela nova tem `id`, `created_at`, `updated_at`, `deleted_at` quando aplicável?
- [ ] FKs têm índice?
- [ ] Enums têm `CHECK`?
- [ ] Documentação atualizada?
