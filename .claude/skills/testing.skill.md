# Skill: Testes Automatizados

## Conceitos
- **Teste unitário:** função/módulo isolado, dependências mockadas.
- **Teste de integração:** colaboração entre módulos reais (rota → banco de teste).
- **Pirâmide de testes:** muitos unitários rápidos, menos integração, poucos e2e.

## Padrões
- Services/hooks/utils: testes unitários.
- Rotas críticas (login, aprovação de orçamento, conclusão de serviço): testes de integração.

## Regras
- Regra de negócio crítica tem teste de sucesso e ao menos um de falha.
- Testes não dependem de ordem de execução.

## Exemplos

```ts
describe('createServiceOrder', () => {
  it('deve criar uma ordem de serviço a partir de um orçamento aprovado', async () => { /* ... */ });

  it('deve rejeitar criação a partir de orçamento não aprovado', async () => {
    // arrange: quote com status 'sent'
    // act: tenta criar service order
    // assert: erro com code 'QUOTE_NOT_APPROVED'
  });
});
```

## Erros Comuns
- Testar detalhes de implementação em vez de comportamento observável.
- Testes dependentes de estado deixado por execução anterior.
- Ausência de teste para casos de erro/negócio.

## Boas Práticas
- Nomear testes descrevendo cenário e resultado esperado.
- Rodar a suíte antes de qualquer merge/deploy.

## Checklist de Validação
- [ ] Regra crítica tem teste de sucesso e de falha?
- [ ] Teste roda isolado?
