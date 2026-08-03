# Skill: PostgreSQL

## Conceitos
- **Transações:** operações tudo-ou-nada (ex: concluir serviço + criar registro financeiro) em uma transação.
- **Índices:** aceleram busca em troca de espaço/custo de escrita.
- **EXPLAIN ANALYZE:** entender o plano de execução e identificar gargalos.

## Padrões
- Migrations gerenciadas por ferramenta (ex: `node-pg-migrate`), nunca alteração manual em produção.
- Conexões via *pool*.

## Regras
- Toda escrita envolvendo múltiplas tabelas relacionadas (concluir serviço + registro financeiro) em transação.
- Checagens de estado (ex: "orçamento ainda não decidido") na mesma transação da escrita, evitando condição de corrida.

## Exemplos

```sql
BEGIN;
  SELECT status FROM quotes WHERE id = $1 FOR UPDATE;
  -- se status = 'sent', prossegue
  UPDATE quotes SET status = 'approved' WHERE id = $1;
COMMIT;
```

## Erros Comuns
- Checar estado fora de transação com lock — condição de corrida em decisões concorrentes.
- Assumir lentidão do banco sem rodar `EXPLAIN ANALYZE`.
- Pool mal configurado, esgotando conexões sob carga.

## Boas Práticas
- `FOR UPDATE` para evitar condição de corrida em decisões de orçamento.
- Monitorar queries lentas (`pg_stat_statements`).

## Checklist de Validação
- [ ] Operações relacionadas em transação quando necessário?
- [ ] Proteção contra condição de corrida em checagens de estado?
