# Skill: TypeScript (Strict, zero `any`)

## Conceitos
- **Strict mode:** flags do compilador que forçam tipagem rigorosa.
- **`unknown` vs `any`:** `unknown` exige refinamento antes de uso; `any` desliga a checagem — proibido no projeto.
- **Type narrowing:** refinar tipo amplo para tipo específico via `if`/`typeof`/`in`.

## Padrões
- Toda função exportada com tipos explícitos de parâmetro e retorno.
- Tipos de domínio (`Vehicle`, `ServiceOrder`, `Quote`) centralizados em `frontend/src/types/` (e equivalente no backend), nunca redefinidos localmente de forma divergente.

## Regras
- **Nunca usar `any`.** Em fronteira com dado externo não tipado, usar `unknown` + type guard.
- Nenhum `// @ts-ignore` sem comentário explicando o motivo.

## Exemplos

```ts
// Errado
function parseResponse(data: any) { return data.value; }

// Certo
function parseResponse(data: unknown): number {
  if (typeof data === 'object' && data !== null && 'value' in data && typeof (data as { value: unknown }).value === 'number') {
    return (data as { value: number }).value;
  }
  throw new Error('Formato de resposta inesperado');
}
```

## Erros Comuns
- Usar `any` "temporariamente" para destravar o build.
- Tipar como `Record<string, any>` quando a forma real do dado é conhecida.
- Duplicar a mesma `interface` em arquivos diferentes com pequenas divergências.

## Boas Práticas
- `interface` para formas de objeto extensíveis; `type` para uniões e utilitários.
- Utility types (`Partial`, `Pick`, `Omit`) para derivar variações de um tipo base.

## Checklist de Validação
- [ ] Zero `any` no código novo?
- [ ] Toda função exportada com tipos explícitos?
- [ ] Tipos de domínio vêm de `types/`, sem duplicação divergente?
