# Configuração e implantação

**Para colocar no ar, do zero, siga `docs/PUBLICAR.md`** (Supabase, e-mail, Vercel, Asaas, primeiro administrador, atualização e volta atrás). Este arquivo cobre o ambiente de desenvolvimento e os detalhes técnicos.

## 1. Requisitos
- Node.js 20.9+ (recomendado 22) e npm.
- Docker, para o Supabase local.

## 2. Banco de dados local
`npm run db:start` + `npm run db:reset` aplica as migrations e o **seed de demonstração** (login `demo@easycare.local` / `Demo12345678`). O seed é só para o ambiente local. O `supabase/config.toml` já traz os modelos de e-mail, a senha mínima e as duas etapas; na nuvem isso é feito no painel (PUBLICAR, passo 6). Depois de mudar o `config.toml`, rode `supabase stop` e `supabase start`.

Na versão 3 do Supabase CLI, `db push`, `db dump` e `migration list` usam o banco **local** por padrão. Para a nuvem, use `--remote`.

## 3. Variáveis de ambiente
Copie `.env.example` para `.env.local` e preencha. Obrigatórias: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`. `npm run chaves` gera `CRON_SECRET`, `DATA_ENCRYPTION_KEY`, `ASAAS_WEBHOOK_TOKEN` e o par VAPID. `npm run verificar` confere tudo sem mostrar valores (`-- --producao --arquivo caminho` para o que vai ao ar); a tela equivalente é `/admin/configuracao`.

O Next.js expande `$` nos arquivos `.env`: a chave do Asaas precisa ser escrita `\$aact_...` no `.env.local`. Aspas não resolvem. No painel da Vercel ela vai sem a barra.

| Integração | Variáveis | Sem configurar |
|---|---|---|
| E-mail (Resend) | `RESEND_API_KEY`, `EMAIL_FROM` (domínio verificado) | Alertas só no app; envio registrado como "ignorado" |
| Push | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Botão de push mostra "não configurado" |
| Pagamentos (Asaas) | `ASAAS_API_KEY`, `ASAAS_BASE_URL`, `ASAAS_WEBHOOK_TOKEN` | Planos visíveis, contratação desabilitada |
| Criptografia (Classificados) | `DATA_ENCRYPTION_KEY` | Verificação de anúncio indisponível |
| Assistente de IA | `ANTHROPIC_API_KEY` | Assistente aparece como ainda não disponível |

## 4. Job diário
`vercel.json` agenda `GET /api/cron/maintenance` às 10:00 UTC (07:00 em Brasília) e fixa a região `gru1`. A Vercel envia `Authorization: Bearer $CRON_SECRET` quando a variável existe. Em outro host, agende uma chamada equivalente (ou use `pg_cron` + `pg_net` no Supabase).

## 5. Asaas
Webhook em `/api/webhooks/asaas`, com `ASAAS_WEBHOOK_TOKEN` e os eventos `PAYMENT_*`. A devolução pelo Admin usa a permissão `PAYMENT_REFUND:WRITE` da chave de API. Conta, sandbox e produção: PUBLICAR, passos 7, 9 e 11.

## 6. Hospedagem
Atenção: as funções da Vercel recusam envios acima de 4,5 MB, antes de chegar ao Next (confira o limite vigente na documentação deles). Para aceitar os 15 MB prometidos na tela, use um host Node.js próprio ou envie os arquivos direto ao Supabase Storage por URL assinada (ainda não implementado).

## 7. Verificação
- `npm run check` (tipos, lint, testes unitários) e `npm run test:db` (PostgreSQL 16 local: migrations, RLS e regras).
- `npm run test:e2e`: navegador contra o Supabase local.
- Banco e aplicação sobem juntos: `decide_quote`, `confirm_checklist` e a página da OS dependem das migrations 0700 e 0900; a tela de assinatura e o Admin dependem da 1100.
- Migration nova: atualize `REQUIRED_MIGRATION` em `src/lib/setup/checks.mjs` (um teste cobra).
- Fluxo manual: cadastro → confirmar e-mail → cadastrar veículo → configurar intervalo → registrar última troca → ver previsão → atualizar km → chamar o cron e ver a notificação.
