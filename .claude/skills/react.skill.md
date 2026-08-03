# Skill: React

## Conceitos
- **Componente funcional + hooks:** unidade de UI com estado via `useState`, `useEffect`, etc.
- **Elevação de estado:** quando dois componentes precisam do mesmo dado, o estado sobe para o ancestral comum.
- **Renderização condicional:** loading/vazio/erro/sucesso sem lógica de negócio misturada à apresentação.

## Padrões
- Um componente = um arquivo `.tsx`, `PascalCase`.
- Organisms de domínio em `frontend/src/features/<dominio>/components/`; atoms/molecules genéricos em `frontend/src/components/`.
- Toda busca de dado usa hook customizado (`useVehicles`), nunca `fetch` direto no componente.

## Regras
- Nenhum componente de apresentação importa `services` diretamente.
- `useEffect` sempre com array de dependências correto.
- `key` em listas sempre um id estável, nunca o índice.

## Exemplos

```tsx
function ServiceOrderList({ vehicleId }: { vehicleId: string }) {
  const { data: orders, isLoading, error } = useServiceOrders(vehicleId);

  if (isLoading) return <SkeletonList rows={3} />;
  if (error) return <ErrorState message={error.message} />;
  if (!orders?.length) return <EmptyState message="Nenhum serviço registrado ainda." />;

  return (
    <ul className="space-y-2">
      {orders.map((order) => <ServiceOrderCard key={order.id} order={order} />)}
    </ul>
  );
}
```

## Erros Comuns
- Usar índice do array como `key` em lista que pode reordenar/filtrar.
- Fazer `fetch` dentro de `useEffect` de componente de apresentação em vez de extrair para hook.
- Estado derivado guardado em `useState` quando poderia ser calculado no render.

## Boas Práticas
- `React.memo` apenas com prova de re-render custoso.
- Code splitting por rota com `React.lazy` + `Suspense`.
- Formulários controlados com validação clara por campo.

## Checklist de Validação
- [ ] Componente com responsabilidade única?
- [ ] Estados de loading/vazio/erro/sucesso cobertos?
- [ ] Nenhum `fetch` direto em componente de apresentação?
- [ ] `key` de lista é id estável?
