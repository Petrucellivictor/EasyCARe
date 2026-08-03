# Skill: Performance

## Conceitos
- **Latência vs. throughput:** tempo de uma requisição vs. quantas requisições o sistema aguenta.
- **N+1 queries:** N itens disparam N queries adicionais em vez de uma otimizada.
- **Critical rendering path:** recursos necessários para renderizar a primeira tela visível.

## Padrões
- Listagens no backend usam `JOIN`/query em lote, nunca loop com query por item.
- Frontend web carrega apenas o necessário por rota (code splitting).

## Regras
- Tabela usada em filtro/ordenação frequente tem índice.
- Imagens sempre com dimensão definida (evita layout shift).

## Exemplos

```ts
// Errado — N+1
const serviceOrders = await getServiceOrders(shopId);
for (const order of serviceOrders) {
  order.ownerName = await getOwnerName(order.vehicleId);
}

// Certo — uma query só
const serviceOrders = await getServiceOrdersWithOwnerNames(shopId);
```

## Erros Comuns
- Carregar todos os registros sem paginação.
- Imagens sem `width`/`height`, causando layout shift.
- Repetir a mesma consulta múltiplas vezes na mesma tela.

## Boas Práticas
- Medir com ferramentas reais (Lighthouse, `EXPLAIN ANALYZE`).
- Paginação obrigatória em listas sem limite conhecido.

## Checklist de Validação
- [ ] Listagem evita N+1?
- [ ] Índice para a query mais frequente?
- [ ] Imagens otimizadas e com lazy loading?
