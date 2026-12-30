# Skill: Acessibilidade (WCAG 2.1 AA)

## Conceitos
- **WCAG:** padrão internacional de acessibilidade web — nível AA como meta.
- **Leitor de tela:** depende de HTML semântico e ARIA corretos.
- **Foco visível:** indicação clara do elemento ativo ao navegar por teclado.

## Padrões
- Elementos interativos nativamente focáveis (`<button>`, `<a href>`, `<input>`).
- Toda imagem informativa com `alt` descritivo.
- Contraste mínimo 4.5:1 (tokens já calibrados em `docs/legado/04-ui-ux/design-system.md`).

## Regras
- Formulários com `<label>` associado, nunca só `placeholder`.
- Erro de formulário associado ao campo via `aria-describedby`.
- Nenhuma informação transmitida só por cor.

## Exemplos

```html
<label for="final-value">Valor final</label>
<input id="final-value" type="number" aria-describedby="final-value-error" required>
<span id="final-value-error" role="alert">Informe um valor válido</span>
```

## Erros Comuns
- `<div onClick>` no lugar de `<button>`.
- Placeholder como único rótulo do campo.
- Contraste insuficiente.

## Boas Práticas
- Testar fluxos críticos só com teclado.
- Rodar auditor automático (axe/Lighthouse) + teste manual.

## Checklist de Validação
- [ ] Todo elemento interativo é focável por teclado?
- [ ] Toda imagem informativa tem `alt`?
- [ ] Contraste atende 4.5:1?
