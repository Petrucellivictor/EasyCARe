# Estado do Projeto: EasyCARe

> Atualize ao final de cada etapa.

## Fase atual (30/12/2026)
As cinco etapas do roadmap estão implementadas. PR 1 (`feat/mvp-proprietario`) e PR 2 (empilhado) aguardam revisão do Victor. Nada em produção.

## O que existe
- **Proprietário:** garagem, manutenção, histórico, prazos, abastecimento, checklist pré-viagem, histórico para venda, viagem por GPS, assistente de IA.
- **Oficina:** `/app/oficina`, com agenda, OS, orçamento, checklist assinado, garantias, galeria e relatórios; conversas em tempo real em `/app/chat`.
- **Classificados, frota, API v1, telemetria** e **Admin** completo (duas etapas obrigatórias para a equipe).
- **Equipe de agentes e memória:** `.claude/agents`, `/piloto`, `nucleo/`.
- Integrações prontas e desligadas até haver credenciais: Resend, Web Push, Asaas, Anthropic.

## Testes
`npm run check`, `npm run test:db`, `npm run test:e2e` (precisa de `npm run db:start`). O CI roda os três.

## Pendências de configuração
Supabase na nuvem, modelos de e-mail, primeiro super_admin, preços, credenciais, revisão jurídica. Ver `docs/SETUP.md`.

## Ressalvas conhecidas
- Asaas e IA só testados com servidor falso; rastreador real e aparelho real não testados.
- Arquivos que somam 4 MB ou mais vão direto ao Storage (DT-022). Testado no Supabase local; falta conferir na hospedagem e no Supabase na nuvem.
- Duas contratações pagas em abas diferentes: a segunda é cancelada, mas o valor precisa de devolução manual (aparece no Admin).
- Link assinado de arquivo emitido antes da exclusão da conta vale até expirar (60 segundos; fotos de anúncio, 5 minutos).
