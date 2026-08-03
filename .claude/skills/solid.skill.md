# Skill: Princípios SOLID

## Conceitos
- **S — Single Responsibility:** um módulo/classe tem um único motivo para mudar.
- **O — Open/Closed:** aberto para extensão, fechado para modificação.
- **L — Liskov Substitution:** uma implementação alternativa substitui a original sem quebrar o sistema.
- **I — Interface Segregation:** interfaces pequenas e específicas.
- **D — Dependency Inversion:** módulos de alto nível dependem de abstrações, não de detalhes.

## Padrões (aplicados ao EasyCARe)
- `services` dependem de uma abstração de `repository`, não da implementação SQL — permite trocar de banco/mockar em teste.

## Regras
- `service` fazendo consulta SQL diretamente é sinal de violação — deveria delegar ao `repository`.

## Exemplos

```ts
class ServiceOrderService {
  constructor(private serviceOrderRepository: ServiceOrderRepository) {}

  async create(data: CreateServiceOrderInput): Promise<ServiceOrder> {
    const quote = await this.serviceOrderRepository.findQuoteById(data.quoteId);
    if (quote.status !== 'approved') {
      throw new BusinessError('QUOTE_NOT_APPROVED', 422);
    }
    return this.serviceOrderRepository.insert(data);
  }
}
```

## Erros Comuns
- `service` chamando `db.query(...)` diretamente em vez de usar o `repository`.
- Função "canivete suíço" fazendo validação, regra de negócio e formatação de resposta ao mesmo tempo.

## Boas Práticas
- Aplicar SOLID de forma pragmática — não criar abstração para tudo "por precaução" (over-engineering viola YAGNI).

## Checklist de Validação
- [ ] `service` acessa o banco só via `repository`?
- [ ] Função/classe tem motivo único para mudar?
