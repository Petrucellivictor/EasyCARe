# Fluxos de Usuário — EasyCARe

## Fluxo 1 — Proprietário solicita orçamento e aprova serviço

```mermaid
flowchart TD
    A[Proprietário acessa EasyCARe no navegador] --> B{Já tem conta?}
    B -- Não --> C[Cadastro]
    B -- Sim --> D[Login]
    C --> D
    D --> E[Cadastra veículo, se ainda não cadastrado]
    E --> F[Solicita orçamento a uma oficina]
    F --> G[Oficina envia orçamento]
    G --> H{Proprietário aprova?}
    H -- Sim --> I[Orçamento aprovado + serviço agendado]
    H -- Não --> J[Orçamento rejeitado, fluxo encerrado]
```

## Fluxo 2 — Oficina conclui serviço e registra pagamento

```mermaid
flowchart TD
    A[Funcionário da oficina acessa o painel web] --> B[Seleciona ordem em andamento]
    B --> C[Registra itens de serviço realizados]
    C --> D[Informa valor final e meio de pagamento]
    D --> E[Sistema calcula taxa de 15% da plataforma]
    E --> F[Serviço concluído + registro financeiro criado]
```

## Fluxo 3 — Notificação preventiva

```mermaid
flowchart TD
    A[Regra de manutenção cadastrada] --> B{Tempo ou KM atingido?}
    B -- Sim --> C[Notificação exibida/enviada ao proprietário]
    C --> D[Proprietário solicita orçamento direto da notificação]
```

## Notas de Design de Fluxo

- Aprovação de orçamento e conclusão de serviço são ações financeiras — sempre com confirmação explícita e resumo claro.
- Como o produto é só web, todo fluxo crítico deve ser testado tanto em tela de desktop quanto em viewport mobile antes de considerar concluído.
