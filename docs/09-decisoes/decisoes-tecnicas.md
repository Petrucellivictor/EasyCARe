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

## DT-006 — TanStack Query para estado de servidor no frontend

**Contexto:** cada feature do MVP+V1.0 (veículos, oficinas, orçamentos, ordens de serviço, fotos, chat, notificações, relatórios) precisa de loading/erro/estado vazio consistentes (regra obrigatória do `CLAUDE.md`), o que geraria lógica de fetch/cache duplicada em ~15 hooks customizados se escrita manualmente a cada vez.

**Decisão:** usar `@tanstack/react-query` **dentro** dos hooks customizados que a arquitetura já define (ex.: `useVehicles` chama `useQuery`/`useMutation` internamente) — a camada `features/<domínio>/hooks` continua sendo o único ponto de contato dos componentes com dados de servidor, sem expor a biblioteca diretamente.

**Justificativa:** elimina repetição de loading/erro/cache/retry (DRY), sem violar a regra de "nenhuma lógica de negócio no frontend" (a biblioteca só gerencia estado de requisição, a decisão de negócio permanece no backend).

## DT-007 — Storage de arquivos via adapter local (porta `StorageService`) em desenvolvimento

**Contexto:** DT-002 já fixou storage S3-compatível para fotos/documentos, mas o ambiente de desenvolvimento local não tem Docker nem conta cloud configurada ainda.

**Decisão:** implementar uma interface `StorageService` (porta) no backend, com um adapter de filesystem local para desenvolvimento — o backend serve os arquivos em `/uploads` e emite uma URL "assinada" (HMAC + expiração) seguindo exatamente o mesmo contrato (`upload-url` → upload direto → confirmação) que um adapter S3-compatível real usaria em produção.

**Justificativa:** evita depender de infraestrutura adicional (Docker/MinIO/conta cloud) só para validar o fluxo de upload localmente (YAGNI), mantendo a troca futura para S3/Cloudflare R2 restrita a um novo adapter — nenhuma reescrita de contrato ou de camada de domínio.

## DT-008 — Aceitar o advisory GHSA-qwww-vcr4-c8h2 do `react-router` sem upgrade de major version

**Contexto:** `npm audit` reporta severidade alta em `react-router` (dependência de `react-router-dom`) — "RSC Mode CSRF Bypass Allows Action Execution Before 400 Response". A correção completa exigiria migrar para `react-router` 8.3+ (breaking change), já que toda a série `react-router-dom` 7.12–7.18 (a mais recente disponível) permanece na faixa vulnerável.

**Decisão:** manter `react-router-dom` ^7.1 por ora. A vulnerabilidade é específica do **modo RSC/framework** (React Server Components, `action`/`loader` no servidor) — o EasyCARe usa roteamento puramente declarativo no cliente (`BrowserRouter`/`Routes`/`Route`/`Link`, SPA servida por Vite), sem framework mode nem RSC, tornando o vetor de ataque inaplicável ao nosso uso.

**Justificativa:** evita um upgrade de major version com risco real de regressão sem ganho de segurança correspondente. Reavaliar se o projeto passar a usar `action`/`loader` do React Router ou modo framework.

---

*Novas decisões devem ser adicionadas no formato acima, numeradas sequencialmente (DT-009, ...).*
