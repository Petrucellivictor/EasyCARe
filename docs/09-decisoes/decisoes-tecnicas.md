# Decisões Técnicas — EasyCARe

Registro de decisões técnicas relevantes: contexto, alternativas consideradas, decisão e justificativa.

---

## DT-001 — Produto exclusivamente web (sem app nativo)

**Contexto:** o briefing original citava "aplicativo e plataforma web". Era preciso decidir se o MVP incluiria app mobile nativo.

**Decisão:** o EasyCARe é um produto **exclusivamente web**, responsivo (mobile-first), acessível de qualquer dispositivo via navegador — sem app nativo (iOS/Android) nesta fase.

**Justificativa:** reduz superfície de manutenção (uma única base de código), acelera entrega do MVP, e cobre o uso real esperado (proprietários e mecânicos acessando pelo navegador do celular). App nativo pode ser reavaliado como extração futura se houver demanda comprovada (ver backlog em `docs/07-roadmap/`).

## DT-002 — Stack: React + TypeScript + Tailwind, Node.js + Express + PostgreSQL

**Contexto:** o domínio do produto exigiu tipagem rica (veículos, orçamentos, ordens de serviço, dados financeiros) e o vocabulário do briefing (hooks, Context, Atomic Design, proibição de `any`) apontava para React.

**Decisão:** frontend em React + TypeScript strict + Tailwind CSS; backend em Node.js + Express + TypeScript; banco PostgreSQL; storage de arquivos S3-compatível.

**Justificativa:** stack madura, amplamente documentada, com tipagem forte de ponta a ponta — importante para dados financeiros (taxa de 15%) e regras de negócio com múltiplos estados (orçamento, ordem de serviço).

## DT-003 — Autenticação via JWT + Refresh Token em cookie HttpOnly

**Decisão:** access token JWT (15 min) + refresh token em cookie `HttpOnly`, `Secure`, `SameSite=Strict`.

**Justificativa:** evita exposição do token a XSS (diferente de `localStorage`), mantendo a API stateless para o access token.

## DT-004 — Soft delete para dados de veículo, serviço e financeiros

**Decisão:** `deleted_at` em vez de `DELETE` físico em `vehicles`, `service_orders`, `payment_records`.

**Justificativa:** preserva histórico para auditoria e disputas sobre serviços/pagamentos, além de permitir recuperação em caso de erro operacional.

## DT-005 — Pagamento como registro declarativo no MVP (sem gateway)

**Contexto:** o modelo de monetização (taxa de 15%) depende de saber o valor e o meio de pagamento de cada serviço, mas processar pagamento real (gateway, split automático) é uma peça de complexidade e compliance significativa.

**Decisão:** no MVP, o sistema **registra** o meio de pagamento e o valor informados pela oficina ao concluir o serviço, calculando e armazenando a taxa da plataforma — sem custodiar ou processar dinheiro de fato.

**Justificativa:** reduz risco regulatório e de implementação na primeira fase, permitindo validar o produto e o modelo de cobrança antes de investir em integração de gateway. Gateway real e split automático ficam no backlog (`docs/07-roadmap/`).

**Trade-off aceito:** risco de "pagamento por fora" sem registro — mitigado por incentivo de produto (valor do histórico completo), não por bloqueio técnico. Reavaliar ao evoluir para processamento real.

---

*Novas decisões devem ser adicionadas no formato acima, numeradas sequencialmente (DT-006, DT-007, ...).*
