# Skill: Documentação Técnica

## Conceitos
- **Documentação viva:** atualizada junto com o código, nunca desatualizada "por design".
- **Fonte única de verdade:** cada informação tem um lugar definido (contrato de API só em `docs/legado/05-api/`).

## Padrões
- Funcionalidade nova relevante: atualizar o documento correspondente em `docs/`.
- Decisões técnicas importantes em `docs/09-decisoes/decisoes-tecnicas.md`, com contexto, alternativas e justificativa.

## Regras
- Nenhuma mudança relevante é concluída sem a documentação correspondente atualizada.
- Exemplos de código na documentação devem ser válidos, não pseudocódigo impreciso.

## Exemplos

```markdown
## DT-00X — Decisão sobre X

**Contexto:** ...
**Alternativas consideradas:** ...
**Decisão:** ...
**Justificativa:** ...
```

## Erros Comuns
- Documentação descrevendo versão antiga do sistema.
- Duplicação divergente da mesma informação em documentos diferentes.

## Boas Práticas
- Atualizar documentação no mesmo commit/PR da mudança de comportamento.
- Preferir exemplo prático a parágrafo abstrato.

## Checklist de Validação
- [ ] Mudança refletida na documentação correspondente?
- [ ] Existe exemplo prático quando o conceito é complexo?
