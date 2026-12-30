# EasyCARe

Plataforma SaaS de gestão automotiva: manutenção preventiva inteligente para carros, motos, picapes, vans, caminhões e ônibus, conectando proprietários, oficinas e frotas.

> **Status:** as cinco etapas do roadmap estão implementadas e testadas em Supabase local. Falta configurar a produção (Supabase na nuvem, preços e credenciais). Ver [`docs/ROADMAP.md`](docs/ROADMAP.md).

## O que já funciona
- Cadastro/login com verificação de e-mail, recuperação de senha, **MFA** e gestão de sessões.
- Garagem virtual e página completa de cada veículo (identificação, plano de manutenção, histórico, despesas, documentos e fotos, especificações, oficinas utilizadas, indicador preventivo).
- **Motor de manutenção**: km e tempo, o que vencer primeiro, com média semanal, uso severo e fonte de cada intervalo. Sem intervalos inventados.
- Registro de serviços (oficina ou por conta própria) com peças, garantias e anexos privados; histórico imutável com anulação justificada; exportação PDF e CSV.
- Notificações 30/20/15/7/1/0 dias e por km, sem duplicidade; no app, e-mail e push.
- Planos Gratuito, Família, Frota e Frota Pro com limite de veículos validado **no banco**; cobrança recorrente via Asaas.
- **Oficina**: agenda, ordem de serviço, orçamento aprovado pelo cliente, checklist assinado, garantias, conversa em tempo real, relatórios.
- **Classificados** com verificação, **frota** com motoristas, **API v1**, telemetria, viagem por GPS e assistente de sintomas com IA.
- **Admin**: usuários, assinaturas, oficinas, moderação, LGPD, catálogo, avisos, relatórios e auditoria.
- LGPD: consentimentos, exportação dos dados, solicitações do titular, auditoria.

## Stack
Next.js 16 (React 19, TypeScript, Tailwind CSS 4) · Supabase (PostgreSQL 16 com RLS, Auth, Storage privado) · Resend · Web Push · Asaas · Vercel Cron.

## Começando
```bash
npm install
cp .env.example .env.local   # preencha as chaves do Supabase
npm run db:start && npm run db:reset   # Supabase local (precisa de Docker) com dados de demonstração
npm run dev
```
Para colocar no ar: [`docs/PUBLICAR.md`](docs/PUBLICAR.md). Ambiente e detalhes técnicos: [`docs/SETUP.md`](docs/SETUP.md). Arquitetura: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Testes
```bash
npm run check     # tipos + lint + testes unitários (motor, notificações, validação, criptografia)
npm run test:db   # sobe um PostgreSQL 16 temporário: migrations + RLS + regras de negócio
npm run test:e2e  # navegador de verdade contra o Supabase local
```

## Estrutura
```
src/app/(public)     página inicial, termos, privacidade
src/app/(auth)       entrar, cadastro, MFA, recuperação de senha
src/app/app          ambiente do proprietário
src/app/admin        EasyCARe Admin
src/app/api          arquivos, exportações, push, cron, webhooks
src/lib/maintenance  motor de manutenção e regras de notificação (puro, testado)
supabase/migrations  esquema, RLS, funções, storage, configuração
supabase/tests       testes de banco
tests/e2e            testes de ponta a ponta
.claude/, nucleo/    equipe de agentes, memória, plano e diário (`/piloto`, `npm run nucleo`)
docs/                arquitetura, configuração, roadmap, decisões (docs/legado: documentação anterior)
```
