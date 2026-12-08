# Skill: Tailwind CSS

## Conceitos
- **Utility-first:** compor estilos via classes utilitárias em vez de CSS customizado por componente.
- **Tema configurável:** tokens do Design System (`docs/legado/04-ui-ux/design-system.md`) mapeados em `tailwind.config`.

## Padrões
- `bg-primary`, nunca `bg-[#1D4ED8]` arbitrário.
- Mobile-first: classes base para mobile, prefixos `sm:`/`md:`/`lg:` para telas maiores.

## Regras
- Nenhum valor arbitrário sem justificativa clara.
- Extrair componente quando a mesma combinação de classes se repetir em 3+ lugares.

## Exemplos

```tsx
<button className="rounded-lg bg-primary px-4 py-2 text-white hover:bg-primary-dark focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50">
  Aprovar orçamento
</button>
```

## Erros Comuns
- Strings de classe gigantes repetidas sem extrair componente.
- Cor em hex direto na classe em vez do token do tema.
- Esquecer estados de foco/disabled (impacta acessibilidade).

## Boas Práticas
- Usar `clsx`/`cn` helper para classes condicionais.
- Ordem consistente de classes (layout → espaçamento → tipografia → cor → estado).

## Checklist de Validação
- [ ] Cores/espaçamentos vêm do tema configurado?
- [ ] Estados de `hover`/`focus-visible`/`disabled` definidos?
- [ ] Combinação repetida foi extraída para componente?
