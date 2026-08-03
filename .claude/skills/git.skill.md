# Skill: Git & Conventional Commits

## Conceitos
- **Conventional Commits:** `tipo(escopo): descrição`.
- **Branch por funcionalidade:** trabalho isolado até estar pronto para integrar.

## Padrões
- Tipos: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`.
- Branch: `<tipo>/<descricao-curta-em-kebab-case>` (ex: `feat/aprovacao-orcamento`).

## Regras
- Nunca commitar segredos (`.env`, chaves de API).
- Mensagem no imperativo.
- Mudança relevante ao usuário final gera entrada em CHANGELOG (se existir no projeto).

## Exemplos

```
feat(quotes): permitir aprovação digital de orçamento pelo proprietário
fix(auth): corrigir expiração incorreta do refresh token
docs(database): atualizar diagrama com tabela payment_records
```

## Erros Comuns
- Commits genéricos ("ajustes", "wip") sem contexto.
- Misturar múltiplas mudanças não relacionadas em um commit.

## Boas Práticas
- Revisar o próprio diff antes de commitar.
- Squash de commits "de trabalho" antes de integrar.

## Checklist de Validação
- [ ] Mensagem segue Conventional Commits?
- [ ] Commit representa uma única mudança lógica?
- [ ] Nenhum segredo commitado?
