# Estado do Projeto: EasyCARe

> Atualize ao final de cada etapa.

## Fase atual (02/01/2027)
As cinco etapas do roadmap estão implementadas. No ar em modo de teste, sem clientes: https://easy-ca-re.vercel.app.

- **Banco:** projeto BD-EasyCARe no Supabase (`us-east-2`), ligado a este repositório. Cada push na `main` aplica sozinho as migrations novas. Ele não aplica `[auth]` nem o `seed.sql`.
- **Site:** Vercel, funções em `cle1`, publica a `main` sozinho.
- **Rodadas de melhoria:** dezessete concluídas até 02/01/2027, uma emendada na outra, sem horário fixo (atas em `nucleo/reunioes/`; decisões DT-027 a DT-045).
- **Visual:** "Raio-X", com o veículo em 3D, desde a rodada 10 (DT-037). Telas novas seguem `docs/DESIGN.md`.
- **Conferido no ar:** cadastro, e-mail de confirmação, login, duas etapas, primeiro veículo com foto e busca pública de anúncios.
- **Tipos:** jet ski e lancha (horas de motor, inscrição) e elétricos desde 02/01/2027 (DT-035); os náuticos também nos classificados (DT-042). Cadastro com CEP e CNPJ e opções de leitura (DT-036).
- **Oficina sem depender do app:** cadastro de balcão, horário por telefone, link da OS para aprovar orçamento (DT-038) e arquivos na OS (DT-039). O cliente pode levar o veículo para a própria conta (DT-041).

## O que existe
- **Proprietário:** garagem, manutenção, histórico, prazos, abastecimento, checklist pré-viagem, histórico para venda, viagem por GPS, assistente de IA.
- **Oficina:** `/app/oficina`, com agenda, OS, orçamento, checklist assinado, garantias, galeria e relatórios; conversas em tempo real em `/app/chat`.
- **Classificados, frota, API v1, telemetria** e **Admin** completo (duas etapas obrigatórias para a equipe).
- **Equipe de agentes:** trabalha como empresa, com reuniões e acordos. Regras e autonomia em `nucleo/CLAUDE.md`; atas em `nucleo/reunioes/`.
- **Buscadores:** o site envia `noindex` até `ALLOW_INDEXING=true` (DT-027).
- Integrações prontas e desligadas até haver credenciais: Resend, Web Push, Asaas, Anthropic.

## Testes
`npm run check`, `npm run test:db`, `npm run test:e2e` (precisa de `npm run db:start`). O CI roda os três. `acessibilidade.spec.ts` confere a WCAG 2.1 AA (parte automática) em cerca de 60 telas, claro e escuro. Leitor de tela real ainda não foi testado.

## Pendências de configuração
SMTP próprio e modelos de e-mail (sem isso, só a equipe do projeto no Supabase recebe e-mail), senha mínima de 10 caracteres no Supabase, Resend, Web Push, Asaas, IA e revisão jurídica. Antes de clientes: Vercel Pro (o plano grátis proíbe uso comercial) e plano pago do Supabase (o grátis pausa sem uso e não tem backup). Passo a passo em `docs/PUBLICAR.md`; `npm run verificar` diz o que falta.

## Ressalvas conhecidas
- CEP (ViaCEP) e CNPJ (BrasilAPI) só testados com servidor falso.
- O link da OS não prova quem respondeu: não há confirmação por SMS.
- Asaas e IA só testados com servidor falso; rastreador real e aparelho real não testados.
- Arquivos que somam 4 MB ou mais vão direto ao Storage (DT-022). Testado no Supabase local; falta conferir na hospedagem e no Supabase na nuvem.
- Pagamento em dobro ou em assinatura cancelada: o financeiro devolve pelo Admin, com um clique confirmado (DT-023). Ainda não conferido no Asaas real.
- Link assinado de arquivo emitido antes da exclusão da conta vale até expirar (60 segundos; fotos de anúncio, 5 minutos).
- Contestação de pagamento antigo, depois de cancelar e contratar de novo, não corta o plano novo: vira aviso em "Pagamentos para conferir" (DT-025).
