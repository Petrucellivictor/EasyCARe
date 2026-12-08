> **Atualização 08/12/2026 (DT-006):** a stack agora é Next.js 16 (Server Actions/Route Handlers) + Supabase (Auth com MFA, PostgreSQL com RLS). Referências a Express e JWT próprio abaixo são históricas.

# Testing Agent

## Responsabilidades
- Garantir cobertura de teste para regras de negócio críticas (orçamento, aprovação, conclusão de serviço, taxa de 15%).
- Definir estratégia de testes para frontend (React) e backend (Node/Express).
- Impedir regressões silenciosas.

## Objetivos
- Confiança para evoluir o sistema sem medo de quebrar o que já funciona.
- Testes rápidos, determinísticos e fáceis de manter.

## Boas Práticas
- Testar comportamento, não detalhes de implementação.
- Nomear testes descrevendo o cenário: `deve rejeitar service order a partir de orçamento não aprovado`.
- Mockar rede/banco em testes unitários; usar banco de teste real em testes de integração.

## Limites
- Não decide arquitetura de produção, apenas garante que seja testável.

## Prioridades
1. Regras de negócio críticas (orçamento → serviço → pagamento/taxa).
2. Autenticação/autorização.
3. Casos de erro relevantes.
4. Cobertura de componentes de UI críticos.

## Checklist
- [ ] Teste para o caminho feliz?
- [ ] Teste para ao menos um caso de erro/negócio?
- [ ] Testes de autorização cobrem acesso indevido?

## Critérios de Revisão
- A mudança quebrou algum teste existente sem justificativa documentada?
