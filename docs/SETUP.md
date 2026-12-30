# Configuração e implantação

## 1. Requisitos
- Node.js 20.9+ (recomendado 22) e npm.
- Conta Supabase (plano gratuito serve para desenvolvimento).
- (Produção) Conta Vercel ou outro host Node.js com HTTPS.

## 2. Banco de dados (Supabase)
1. Crie um projeto em supabase.com (região São Paulo, `sa-east-1`).
2. Instale o Supabase CLI e vincule: `supabase link --project-ref <ref>`.
3. Aplique as migrations: `supabase db push` (cria tabelas, RLS, funções, bucket privado, planos e catálogo).
4. Em **Authentication › Providers › Email**: confirmação de e-mail ligada, senha mínima 10.
5. Em **Authentication › URL Configuration**: Site URL = URL do app; Redirect URLs inclui `https://SEU-DOMINIO/auth/confirm`.
6. Em **Authentication › Email Templates**, cole o conteúdo de `supabase/templates/`: `confirmation.html` (Confirm signup), `recovery.html` (Reset password) e `reauthentication.html` (Reauthentication). Os links usam `token_hash` e abrem em qualquer navegador; o modelo padrão só funciona no navegador que fez o cadastro. No ambiente local, o `supabase/config.toml` já aponta para eles (rode `supabase stop` e `supabase start` depois de mudar).
7. **MFA**: em Authentication › Multi-Factor, deixe TOTP habilitado. Quem tem papel na equipe só abre `/admin` com a verificação em duas etapas ativa; sem ela, o app leva para Configurações, onde se ativa.
8. **SMTP próprio** (Authentication › SMTP): o SMTP padrão do Supabase tem limites baixos; use o mesmo provedor do e-mail transacional.
9. Primeiro administrador: após criar sua conta, rode no SQL Editor
   `update public.profiles set platform_role = 'super_admin' where id = (select id from auth.users where email = 'seu@email');`

Ambiente local (Docker ligado): `npm run db:start` + `npm run db:reset` (aplica migrations e o **seed de demonstração**, login `demo@easycare.local` / `Demo12345678`).

## 3. Variáveis de ambiente
Copie `.env.example` para `.env.local` e preencha. Obrigatórias: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`.

| Integração | Variáveis | Sem configurar |
|---|---|---|
| E-mail (Resend) | `RESEND_API_KEY`, `EMAIL_FROM` (domínio verificado) | Alertas só no app; envio registrado como "ignorado" |
| Push | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Botão de push mostra "não configurado" |
| Pagamentos (Asaas) | `ASAAS_API_KEY`, `ASAAS_BASE_URL`, `ASAAS_WEBHOOK_TOKEN` | Planos visíveis, contratação desabilitada |
| Criptografia (Classificados) | `DATA_ENCRYPTION_KEY` | Verificação de anúncio indisponível |
| Assistente de IA | `ANTHROPIC_API_KEY` | Assistente aparece como ainda não disponível |

## 4. Job diário
`vercel.json` agenda `GET /api/cron/maintenance` às 10:00 UTC (07:00 em Brasília). A Vercel envia `Authorization: Bearer $CRON_SECRET` automaticamente quando a variável `CRON_SECRET` existe. Em outro host, agende uma chamada equivalente (ou use `pg_cron` + `pg_net` no Supabase).

## 5. Asaas
1. Crie a conta (sandbox primeiro) e gere a chave de API.
2. Em Integrações › Webhooks, cadastre `https://SEU-DOMINIO/api/webhooks/asaas` com um token secreto (o mesmo de `ASAAS_WEBHOOK_TOKEN`) e os eventos de cobrança (`PAYMENT_*`).
3. No Admin do EasyCARe (`/admin/planos`), defina os preços. Planos com preço zero não podem ser contratados.

## 6. Deploy (Vercel)
1. Importe o repositório, framework Next.js.
2. Cadastre as variáveis de ambiente (Production e Preview).
   Atenção: as funções da Vercel recusam envios acima de 4,5 MB, antes de chegar ao Next (confira o limite vigente na documentação deles). Para aceitar os 15 MB prometidos na tela, use um host Node.js próprio ou envie os arquivos direto ao Supabase Storage por URL assinada (ainda não implementado).
3. Domínio com HTTPS é automático. Confira o cron em Settings › Cron Jobs.

## 7. Verificação
- `npm run check` (tipos, lint, testes unitários) e `npm run test:db` (PostgreSQL 16 local: migrations, RLS e regras).
- `npm run test:e2e`: navegador contra o Supabase local.
- Banco e aplicação sobem juntos: `decide_quote`, `confirm_checklist` e a página da OS dependem das migrations 0700 e 0900.
- Fluxo manual: cadastro → confirmar e-mail → cadastrar veículo → configurar intervalo → registrar última troca → ver previsão → atualizar km → chamar o cron e ver a notificação.
