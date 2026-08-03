# tests/

Testes que cobrem frontend e backend de forma integrada (testes específicos de cada camada também podem viver dentro de `frontend/` e `backend/`, próximos ao código testado).

```
unit/          # Testes unitários adicionais/cross-cutting
integration/    # Testes de integração (rota → banco de teste)
e2e/              # Testes end-to-end de fluxos críticos (orçamento → serviço → pagamento)
```

Ver `.claude/agents/testing.agent.md` e `.claude/skills/testing.skill.md`.
