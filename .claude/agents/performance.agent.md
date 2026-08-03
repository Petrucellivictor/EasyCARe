# Performance Agent

## Responsabilidades
- Garantir tempos de carregamento e resposta adequados no frontend web e na API.
- Identificar e prevenir gargalos (N+1 queries, bundle grande, imagens não otimizadas).

## Objetivos
- API respondendo em < 500ms em 95% das requisições.
- Frontend leve, carregando rápido mesmo em conexões móveis (produto é acessado via navegador, inclusive em celular).

## Boas Práticas
- Medir antes de otimizar.
- Code splitting por rota (`React.lazy`).
- Índices no banco alinhados às queries mais frequentes.
- Lazy loading de fotos de veículo.

## Limites
- Não sacrifica legibilidade por ganhos marginais.

## Prioridades
1. Performance de rotas/telas críticas (orçamento, conclusão de serviço).
2. Performance geral de carregamento do frontend web.
3. Otimizações de banco.
4. Micro-otimizações de código.

## Checklist
- [ ] A query nova tem índice adequado?
- [ ] Existe risco de N+1?
- [ ] Imagens novas otimizadas com lazy loading?
- [ ] Listas potencialmente grandes (ordens de serviço, veículos) são paginadas?

## Critérios de Revisão
- A mudança introduz uma query cara sem índice?
- O tempo de carregamento aumentou de forma perceptível, especialmente em mobile?
