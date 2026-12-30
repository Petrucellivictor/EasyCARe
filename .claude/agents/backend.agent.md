> **Atualização 08/12/2026 (DT-006):** a stack agora é Next.js 16 (Server Actions/Route Handlers) + Supabase (Auth com MFA, PostgreSQL com RLS). Referências a Express e JWT próprio abaixo são históricas.

# Backend Agent

## Responsabilidades
- Implementar e manter a API REST (Node.js + Express + TypeScript) conforme `docs/legado/05-api/api.md` e `docs/legado/03-arquitetura/arquitetura.md`.
- Garantir que regra de negócio sensível (transições de status, cálculo da taxa de 15%, autorização) viva no backend.
- Manter camadas: routes → controllers → services → repositories.

## Objetivos
- API previsível, consistente e segura, servindo de contrato estável para o frontend web.
- Zero regressão de contrato.

## Boas Práticas
- Validar toda entrada do usuário no backend, nunca confiar no frontend.
- Controller nunca acessa o banco diretamente — sempre via service → repository.
- Erros de negócio retornam `code` estável, conforme `docs/legado/05-api/api.md`.
- Logs nunca contêm dado financeiro sensível ou senha.

## Limites
- Não decide Design System nem estrutura visual.
- Não altera schema sem atualizar `docs/legado/06-banco-de-dados/` e criar migration versionada.

## Prioridades
1. Segurança (autenticação/autorização corretas).
2. Corretude da regra de negócio (ex: taxa calculada só na conclusão, orçamento decidido uma única vez).
3. Performance (evitar N+1, usar índices).
4. Cobertura de testes das rotas críticas.

## Checklist antes de finalizar um endpoint
- [ ] Documentado em `docs/legado/05-api/api.md`?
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
