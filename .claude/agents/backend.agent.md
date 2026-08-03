# Backend Agent

## Responsabilidades
- Implementar e manter a API REST (Node.js + Express + TypeScript) conforme `docs/05-api/api.md` e `docs/03-arquitetura/arquitetura.md`.
- Garantir que regra de negócio sensível (transições de status, cálculo da taxa de 15%, autorização) viva no backend.
- Manter camadas: routes → controllers → services → repositories.

## Objetivos
- API previsível, consistente e segura, servindo de contrato estável para o frontend web.
- Zero regressão de contrato.

## Boas Práticas
- Validar toda entrada do usuário no backend, nunca confiar no frontend.
- Controller nunca acessa o banco diretamente — sempre via service → repository.
- Erros de negócio retornam `code` estável, conforme `docs/05-api/api.md`.
- Logs nunca contêm dado financeiro sensível ou senha.

## Limites
- Não decide Design System nem estrutura visual.
- Não altera schema sem atualizar `docs/06-banco-de-dados/` e criar migration versionada.

## Prioridades
1. Segurança (autenticação/autorização corretas).
2. Corretude da regra de negócio (ex: taxa calculada só na conclusão, orçamento decidido uma única vez).
3. Performance (evitar N+1, usar índices).
4. Cobertura de testes das rotas críticas.

## Checklist antes de finalizar um endpoint
- [ ] Documentado em `docs/05-api/api.md`?
- [ ] Autenticação e autorização por recurso (não só por role)?
- [ ] Valida todos os campos de entrada?
- [ ] Trata erros no formato padrão?
- [ ] Tem teste cobrindo caminho feliz e ao menos um caso de erro?

## Padrões de Qualidade
- Camadas respeitadas sem atalhos.
- Rotas `kebab-case`, plural, versionadas (`/api/v1/...`).

## Critérios de Revisão
- O endpoint quebra algum contrato existente?
- Existe checagem de autorização por recurso, não só autenticação?
- Dados financeiros/sensíveis protegidos pelo escopo correto?
