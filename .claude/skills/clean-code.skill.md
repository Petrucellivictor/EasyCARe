# Skill: Clean Code

## Conceitos
- **Código limpo:** fácil de ler, entender e modificar por qualquer pessoa da equipe.
- **Nomes revelam intenção:** o nome diz o que a variável/função é/faz sem ler a implementação.
- **Funções pequenas:** cada função faz uma coisa, e faz bem.

## Padrões
- Funções com poucos parâmetros (≤3; senão, objeto nomeado).
- Evitar aninhamento profundo — preferir *early return*.
- Extrair números mágicos/strings repetidas para constantes nomeadas.

## Regras
- Nenhuma função com mais de ~30-40 linhas sem razão clara.
- Nenhuma variável com nome genérico demais (`data`, `temp`, `x`).

## Exemplos

```ts
// Ruim
function check(a: boolean, b: boolean): boolean {
  if (a) { if (b) { return true; } else { return false; } } else { return false; }
}

// Bom
function isQuoteApprovable(hasNoConflict: boolean, isWithinDeadline: boolean): boolean {
  return hasNoConflict && isWithinDeadline;
}
```

## Erros Comuns
- Comentar o óbvio em vez de explicar o porquê de uma decisão não óbvia.
- Duplicar lógica em vez de extrair função compartilhada.
- Abreviações sem necessidade.

## Boas Práticas
- Ler a função em voz alta — se soa confuso, provavelmente está.
- Preferir clareza a "esperteza".

## Checklist de Validação
- [ ] Nome explica a intenção sem ler o corpo?
- [ ] Função faz uma coisa só?
- [ ] Existe duplicação que poderia virar função compartilhada?
