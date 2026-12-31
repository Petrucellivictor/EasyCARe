# Como colocar o EasyCARe no ar

Este guia é para quem nunca publicou um site. Siga na ordem. Quando o passo tiver um **Confira**, só avance se ele der certo. Os demais são conferidos juntos no passo 10.

Preços e limites foram conferidos nas páginas oficiais em 30/12/2026. Eles mudam: confira de novo antes de pagar. Os links estão no fim.

## O que você vai usar e quanto custa

| Serviço | Para quê | Custo |
|---|---|---|
| Supabase | Banco de dados, login e arquivos | Grátis para testar. Para clientes de verdade, Pro a partir de US$ 25 por mês |
| Vercel | Deixa o site no ar | Pro: US$ 20 por mês por pessoa que publica. O plano grátis (Hobby) **não pode** ser usado em negócio |
| Domínio | O endereço, como `seudominio.com.br` | R$ 40 por ano no Registro.br |
| Resend | Envia os e-mails | Grátis até 3.000 e-mails por mês e 100 por dia |
| Asaas | Cobra as assinaturas | Tarifa por cobrança recebida. Veja a tabela da sua conta no Asaas |
| Anthropic (opcional) | Assistente de sintomas | Cobrado por uso |

**Por que não ficar no plano grátis do Supabase com clientes:** o projeto pausa depois de uma semana sem uso, não tem cópia de segurança e vai só até 500 MB de banco e 1 GB de arquivos. O Pro guarda cópias diárias de 7 dias.

**Por que não usar o plano grátis da Vercel:** os termos dela dizem que o Hobby é só para uso pessoal ou não comercial. O EasyCARe cobra assinatura, então precisa do Pro.

## Regras que evitam dor de cabeça

1. **Senhas e chaves não vão para e-mail, mensagem nem para o GitHub.** Use um gerenciador de senhas.
2. **O banco é atualizado antes do app, e os dois no mesmo momento.** O app novo depende do banco novo, e o app antigo pode falhar com ele. Faça um logo depois do outro.
3. **Nunca rode o `seed.sql` no banco de verdade.** Ele cria uma conta de demonstração com senha conhecida. O comando deste guia não roda esse arquivo.
4. **Primeiro teste a cobrança no ambiente de testes do Asaas.** Só depois troque para o de verdade.

## Passo 1. Preparar o computador

1. Instale o Node.js 22 (nodejs.org, versão LTS) e o Git (git-scm.com).
2. Abra o terminal, baixe o projeto e entre na pasta:
   ```
   git clone https://github.com/petrucellivictor/easycare.git
   cd easycare
   npm ci
   ```

**Confira:** `npm run chaves` mostra uma lista de chaves. Não use essas ainda.

## Passo 2. Criar o arquivo com as chaves

1. Na pasta do projeto, copie `.env.example` com o nome `.env.producao`. O Git ignora esse arquivo, então ele não vai para o GitHub.
2. Rode `npm run chaves` e copie as cinco linhas para o `.env.producao`, no lugar das linhas vazias de mesmo nome.
3. Guarde uma cópia dessas chaves no gerenciador de senhas. Cuidado especial com `DATA_ENCRYPTION_KEY`: se ela se perder ou for trocada, os dados de RENAVAM e chassi já guardados não abrem mais.
4. Preencha o resto conforme os próximos passos. O que você não for usar agora, deixe vazio.

**Confira:** `npm run verificar -- --producao --sem-rede --arquivo .env.producao` mostra o que já está certo e o que falta. Ele nunca mostra o valor das chaves. Rode quantas vezes quiser.

## Passo 3. Escolher o domínio

1. Registre o domínio em registro.br.
2. Decida o endereço do app, por exemplo `app.seudominio.com.br`.
3. No `.env.producao`: `NEXT_PUBLIC_APP_URL=https://app.seudominio.com.br`, sem barra no final.

A ligação do domínio com o site é no passo 8.

## Passo 4. Criar o banco no Supabase

1. Crie a conta em supabase.com e um projeto novo. Região: **South America (São Paulo)**, `sa-east-1`. A região não muda depois.
2. Guarde a senha do banco que você criou.
3. Copie para o `.env.producao`:
   - botão **Connect**: a *Project URL* vai em `NEXT_PUBLIC_SUPABASE_URL`;
   - **Settings, API Keys**: a que começa com `sb_publishable_` vai em `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`;
   - na mesma página, a que começa com `sb_secret_` vai em `SUPABASE_SECRET_KEY`. **Não troque uma pela outra:** a secreta dá acesso a tudo.
4. No terminal, entre na conta e ligue a pasta ao projeto. O código do projeto (20 letras) está no endereço do painel:
   ```
   npx supabase login
   npx supabase link CODIGO_DO_PROJETO
   ```
5. Veja o que será feito e depois crie as tabelas:
   ```
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```
   Ele lista as mudanças e pergunta se pode continuar. Leia, confira o nome do projeto e responda `y`.

   O `--remote` é obrigatório: sem ele, o comando mexe só no banco do seu computador.

**Confira:** `npm run verificar -- --producao --arquivo .env.producao` mostra OK em "Supabase responde", "Banco atualizado", "Proteção das tabelas" e "Arquivos privados".

## Passo 5. Ligar o envio de e-mails (Resend)

O e-mail que vem com o Supabase serve só para teste: envia 2 por hora e só para pessoas da sua equipe. Sem este passo, **nenhum cliente consegue confirmar o cadastro**.

1. Crie a conta em resend.com. Em **Domains**, adicione o seu domínio ou um subdomínio, como `avisos.seudominio.com.br`.
2. O Resend mostra alguns registros de DNS. Copie cada um, igual, na área de DNS do seu domínio.
3. Espere a verificação. Costuma levar até 15 minutos, mas pode chegar a 72 horas.
4. Crie uma chave de API e preencha `RESEND_API_KEY` e `EMAIL_FROM` no `.env.producao`. O remetente precisa ser do domínio verificado.
5. No Supabase, em **Authentication, Emails, SMTP Settings**, ligue o SMTP próprio:
   - servidor `smtp.resend.com`, porta `465`, usuário `resend`, senha: a chave do Resend;
   - e-mail e nome do remetente: os mesmos do `EMAIL_FROM`.
6. Com SMTP próprio, o Supabase começa em 30 e-mails por hora. Se for divulgar o app, aumente em **Authentication, Rate Limits**.

## Passo 6. Ajustar o login no Supabase

Em **Authentication**:

1. **URL Configuration:** Site URL = o endereço do app. Em Redirect URLs, adicione `https://app.seudominio.com.br/auth/confirm`.
2. **Email:** deixe a confirmação de e-mail ligada, senha mínima de 10 caracteres, com letras e números, e troca de senha segura ligada.
3. **Email Templates:** cole o conteúdo dos arquivos da pasta `supabase/templates`. Se a tela não deixar editar, volte ao passo 5: no plano grátis, só quem ligou o SMTP próprio edita os modelos.

   | Modelo no Supabase | Arquivo | Assunto |
   |---|---|---|
   | Confirm signup | `confirmation.html` | Confirme seu e-mail no EasyCARe |
   | Reset password | `recovery.html` | Redefinir sua senha no EasyCARe |
   | Reauthentication | `reauthentication.html` | Código de confirmação do EasyCARe |

4. **Multi-Factor:** o aplicativo autenticador (TOTP) já vem ligado. Não desligue: o painel administrativo depende dele.

## Passo 7. Preparar a cobrança de teste (Asaas)

Pode pular e voltar depois: sem isso, os planos aparecem, mas ninguém contrata.

1. Crie uma conta em **sandbox.asaas.com**. É separada da conta de verdade e nenhum dinheiro circula. Use dados fictícios.
2. Em **Integrações**, gere a chave de API. Ela aparece uma vez só. Se a tela pedir permissões, inclua clientes, assinaturas, cobranças e estornos.
3. No `.env.producao`:
   ```
   ASAAS_API_KEY=$aact_hmlg_...
   ASAAS_BASE_URL=https://api-sandbox.asaas.com/v3
   ```
   Copie a chave inteira, com o `$`. **Exceção:** no arquivo `.env.local`, usado no computador, escreva `\$aact_...`. Sem a barra, o programa lê a chave como vazia.
4. Não limite a chave por endereço IP: o servidor da Vercel muda de endereço.

O aviso automático de pagamento (webhook) é criado no passo 9, quando o site já existir.

## Passo 8. Publicar na Vercel

1. Crie a conta em vercel.com, no plano **Pro**, e importe o repositório do GitHub. Ela reconhece o Next.js sozinha.
2. Antes de publicar, abra **Environment Variables** e cadastre as variáveis do `.env.producao`, no ambiente **Production**. Aqui o `$` da chave do Asaas vai sem barra.
3. Publique. O arquivo `vercel.json` fixa a região das funções em `cle1` (Ohio), porque o banco atual, BD-EasyCARe, está em `us-east-2` (DT-026). Se o seu banco estiver em São Paulo, troque para `gru1`. O arquivo também agenda a tarefa diária para 7h de Brasília.
4. Em **Settings, Domains**, adicione `app.seudominio.com.br`. A Vercel mostra o registro de DNS a criar no seu domínio. O https é automático.

Mudou uma variável? Ela só vale depois de publicar de novo (**Deployments**, menu da última publicação, **Redeploy**).

**Confira:** o endereço abre com o cadeado do https e a página de entrada aparece.

## Passo 9. Criar o primeiro administrador

1. No site, crie a sua conta e confirme o e-mail.
2. No Supabase, abra **SQL Editor** e rode, com o seu e-mail:
   ```sql
   update public.profiles set platform_role = 'super_admin'
   where id = (select id from auth.users where email = 'voce@seudominio.com.br');
   ```
3. No app, abra **Configurações** e ative a **verificação em duas etapas** com um aplicativo autenticador. Sem ela, o painel não abre.
4. Abra `/admin/configuracao`. A tela mostra o que está certo e o que falta no servidor no ar.
5. Confira os preços em `/admin/planos`. A instalação já traz os valores definidos em `docs/PRECOS.md`. Plano com preço zero não pode ser contratado.
6. No Asaas, os avisos ao cliente por e-mail e SMS vêm ligados e custam por cobrança paga; a ligação em atraso é cobrada à parte. Desligue o que não quiser nas configurações de notificação da conta.

Depois, ligue o aviso de pagamentos. No Asaas de testes, menu do usuário, **Integrações, Webhooks, Criar Webhook**:

- URL: `https://app.seudominio.com.br/api/webhooks/asaas`. Use o endereço final: se ele redirecionar, o aviso se perde.
- Token de autenticação: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`.
- E-mail: o seu. É por ele que o Asaas avisa se algo falhar.
- Eventos: os de cobrança, todos os que começam com `PAYMENT_`.

## Passo 10. Testar antes de divulgar

Use uma segunda conta, como se fosse cliente.

- [ ] Cadastro: o e-mail chega e o link funciona.
- [ ] Esqueci a senha: o e-mail chega.
- [ ] Cadastrar um veículo, registrar uma manutenção e enviar uma foto.
- [ ] Contratar um plano. No sandbox, abra a cobrança e confirme o pagamento. O plano muda no app em instantes.
- [ ] Voltar ao Gratuito: a tela mostra "Cancelada, vale até" e a assinatura some do Asaas.
- [ ] Devolução: em **Assinaturas**, no painel, só aparece quando entra dinheiro em assinatura já cancelada.
- [ ] No dia seguinte, em **Cron Jobs** na Vercel, a tarefa diária rodou com resposta 200. Em `/admin/configuracao`, "Última execução" está OK.
- [ ] `/admin/configuracao` sem nenhum item FALTA.

Antes de abrir para o público, peça a revisão jurídica dos Termos e da Política de Privacidade. Os textos atuais são minutas.

## Passo 11. Ligar a cobrança de verdade

1. Cancele as assinaturas de teste no app.
2. Abra a conta no Asaas de produção e conclua a aprovação do cadastro.
3. Gere a chave de produção (`$aact_prod_...`) e crie o webhook de novo, na conta de produção. As duas contas não compartilham nada.
4. Na Vercel, troque `ASAAS_API_KEY` e `ASAAS_BASE_URL=https://api.asaas.com/v3` e publique de novo.
5. Contrate um plano com o seu próprio cartão ou Pix, confira e cancele.

**Confira:** `/admin/configuracao` mostra "Produção: chave e endereço combinam".

Bom saber:
- O Asaas desliga a chave depois de 3 meses sem uso.
- Se o site falhar 15 vezes seguidas ao receber avisos, o Asaas para de enviar. Corrija a causa e reative em Integrações, Webhooks. Ele guarda os avisos por 14 dias.

## Passo 12. Liberar o site para o Google

Até aqui o site pede aos buscadores para não aparecer na busca. Faça este passo só no dia do lançamento, com os textos revisados.

1. Na Vercel, em **Environment Variables**, crie `ALLOW_INDEXING` com o valor `true`, só no ambiente **Production**.
2. Publique de novo (**Deployments**, **Redeploy**). Sem isso, nada muda.

**Confira:** no terminal, `curl -sI https://app.seudominio.com.br` não mostra mais a linha `x-robots-tag`. Para voltar atrás, apague a variável e publique de novo.

## Como atualizar depois

Faça na ordem, em horário de pouco movimento.

1. Baixe a versão nova: `git pull` e `npm ci`.
2. Guarde uma cópia do banco. No Pro ela é diária. Para uma cópia na hora (a página do Supabase pede o Docker Desktop instalado):
   ```
   npx supabase db dump --remote -f ../easycare-copia-estrutura.sql
   npx supabase db dump --remote -f ../easycare-copia-dados.sql --use-copy --data-only
   ```
   As cópias saem fora da pasta do projeto, de propósito. Esses arquivos têm dados de clientes. Guarde em lugar seguro e nunca no GitHub.
3. Se o Supabase estiver ligado ao GitHub (**Settings, Integrations**, com *Deploy to production* na `main`), como no BD-EasyCARe, pule este passo: juntar a mudança na `main` já atualiza o banco. Banco e site sobem ao mesmo tempo, então confira os dois depois. Sem essa ligação, atualize **o banco primeiro**: `npx supabase db push --remote --dry-run`, leia, e então `npx supabase db push --remote`.
4. **Logo em seguida**, publique o app. Normalmente isso acontece ao juntar a mudança na branch `main` no GitHub, porque a Vercel publica sozinha. Por isso, quando o passo 3 for manual, faça-o antes de juntar.
5. Abra `/admin/configuracao` e refaça os testes principais.

## Como voltar atrás

- **O site quebrou depois de uma publicação:** na Vercel, na página do projeto, **Instant Rollback**, e escolha a versão anterior. Vale na hora. Depois disso, publicações novas não entram sozinhas: quando corrigir, use **Manage** e escolha a versão nova.
- **As variáveis não voltam** com o Instant Rollback: a versão antiga usa as que tinha quando foi publicada.
- **O banco não volta junto.** Uma atualização de banco se corrige com outra atualização. Voltar uma cópia apaga tudo o que os clientes fizeram depois dela: só em último caso, com ajuda.
- **Uma chave vazou:** apague a chave no serviço (Supabase, Asaas, Resend), crie outra, troque na Vercel e publique de novo. Não troque a `DATA_ENCRYPTION_KEY` sem ajuda.

## Se algo não funciona

| O que acontece | O que olhar |
|---|---|
| Não chega e-mail de cadastro | Passo 5: domínio verificado no Resend e SMTP ligado no Supabase |
| O link do e-mail abre `localhost` | `NEXT_PUBLIC_APP_URL` na Vercel, Site URL no Supabase, e publique de novo |
| `/admin` manda para Configurações | Ative a verificação em duas etapas |
| Pagou e o plano não mudou | Webhook do Asaas: endereço, token e se a fila está parada. Veja também "Pagamentos para conferir" em Assinaturas |
| "Última execução" com FALTA em `/admin/configuracao` | Vercel, **Cron Jobs**: veja se rodou e o registro (**Logs**). Confira `CRON_SECRET`. As tarefas que deram certo não são desfeitas |
| "Supabase não respondeu" | No plano grátis, o projeto pode estar pausado. Abra o painel e reative |
| Devolução por Pix recusada | Falta saldo na conta Asaas. Coloque saldo e tente de novo |

## Fontes conferidas em 30/12/2026

- Supabase: [preços](https://supabase.com/pricing), [e-mail próprio](https://supabase.com/docs/guides/auth/auth-smtp), [modelos de e-mail no plano grátis](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier), [chaves de API](https://supabase.com/docs/guides/getting-started/api-keys), [lista para produção](https://supabase.com/docs/guides/deployment/going-into-prod), [atualizar o banco](https://supabase.com/docs/guides/deployment/database-migrations), [cópia do banco](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [comandos](https://supabase.com/docs/reference/cli/introduction), [duas etapas](https://supabase.com/docs/guides/auth/auth-mfa/totp)
- Vercel: [termos, seção 4 (Hobby)](https://vercel.com/legal/terms), [plano Hobby e preço por pessoa no Pro](https://vercel.com/docs/plans/hobby), [preços](https://vercel.com/pricing), [regiões](https://vercel.com/docs/regions), [região das funções](https://vercel.com/docs/functions/configuring-functions/region), [tarefa diária](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [variáveis](https://vercel.com/docs/environment-variables/managing-environment-variables), [domínio](https://vercel.com/docs/domains/set-up-custom-domain), [voltar atrás](https://vercel.com/docs/instant-rollback)
- Resend: [preços](https://resend.com/pricing), [domínio](https://resend.com/docs/add-a-domain), [uso com o Supabase](https://resend.com/docs/send-with-supabase-smtp)
- Asaas: [sandbox](https://docs.asaas.com/docs/sandbox), [confirmar pagamento de teste](https://docs.asaas.com/docs/como-adicionar-dinheiro-para-testes), [chaves de API](https://docs.asaas.com/docs/chaves-de-api), [ambientes](https://docs.asaas.com/docs/autentica%C3%A7%C3%A3o-1), [webhook](https://docs.asaas.com/docs/criar-novo-webhook-pela-aplicacao-web), [fila parada](https://docs.asaas.com/docs/como-reativar-fila-interrompida), [estorno de cartão e Pix](https://docs.asaas.com/reference/estornar-cobranca), [estorno de boleto](https://docs.asaas.com/reference/estornar-boleto)
- Domínio: [Registro.br](https://registro.br/dominio/)
