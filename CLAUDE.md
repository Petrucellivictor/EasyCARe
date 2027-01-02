# CLAUDE.md — Fonte de Verdade do Projeto EasyCARe

Contexto permanente para qualquer trabalho no EasyCARe. Em conflito com instruções pontuais, este documento prevalece, salvo pedido explícito do usuário (e então este arquivo é atualizado primeiro).

Leia também `nucleo/memoria/contexto-atual.md`, `nucleo/CLAUDE.md` (regras da equipe, autonomia e portão de publicação) e `docs/ROADMAP.md` antes de começar.

## 1. Objetivo
Plataforma SaaS de gestão automotiva: manutenção preventiva inteligente para qualquer veículo (carro, moto, picape, van, caminhão, ônibus, jet ski e lancha; a combustão, híbrido ou elétrico), conectando proprietários, oficinas e frotas. Especificação completa: `docs/legado/` (visão original) + `docs/ARQUITETURA.md`.

## 2. Plataforma e stack (DT-001, DT-006)
Produto **web responsivo** (sem app nativo nesta fase).
| Camada | Tecnologia |
|---|---|
| Frontend + backend | Next.js 16 (App Router, Server Components, Server Actions, Route Handlers), React 19, TypeScript strict |
| Estilo | Tailwind CSS 4, tokens em `src/app/globals.css` |
| Banco | PostgreSQL 16 no Supabase, migrations SQL em `supabase/migrations` |
| Auth | Supabase Auth (e-mail, MFA TOTP, sessões em cookies HttpOnly via `@supabase/ssr`) |
| Arquivos | Supabase Storage privado + URLs assinadas |
| Pagamentos | Asaas (assinaturas) |

> Next.js 16 tem mudanças (ex.: `proxy.ts` no lugar de `middleware.ts`, `params` assíncronos). Consulte `node_modules/next/dist/docs/` antes de usar APIs do framework.

## 3. Regras permanentes
1. **Regras de negócio críticas ficam no banco** (gatilhos/RLS/funções), além da validação no servidor. A interface só faz validação de UX.
2. RLS obrigatório em toda tabela nova; nada de política permissiva "true" para dados de usuário.
3. Chave secreta do Supabase apenas no servidor e só após checar o acesso do usuário.
4. Nunca usar `any`. Usar `unknown` + type guard.
5. **Não inventar dados técnicos** (intervalos, especificações). Sem fonte → "não configurado" ou entrada manual com fonte.
6. Histórico e dados financeiros nunca são sobrescritos: anulação com motivo, eventos e auditoria.
7. Integrações externas: implementar de verdade e deixar desligadas até haver credenciais, sinalizando na interface. Nada de simulação.
8. Toda funcionalidade: tipagem, erro, loading, estado vazio, teste quando houver regra.
9. Dados de demonstração só no `supabase/seed.sql`, com `is_demo = true`.
10. Jet ski e lancha contam horas de motor, não km: mostre o uso com `formatUsage`/`usageUnit` (`src/lib/usage.ts`) e use inscrição no lugar da placa (DT-035).
11. Conventional Commits. Decisões relevantes em `docs/09-decisoes/decisoes-tecnicas.md`.

## 4. Qualidade
`npm run check` e `npm run test:db` precisam passar. WCAG 2.1 AA, alvo de toque ≥ 44px, mobile-first, números (km, placas, valores) com a classe `num` (algarismos de largura fixa). Visual e interação seguem `docs/DESIGN.md`.

## 5. Estados de manutenção (cores)
Verde em dia · Azul programada · Amarelo próxima · Laranja urgente · Vermelho vencida · Cinza não configurada/sem histórico.
