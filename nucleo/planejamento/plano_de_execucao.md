# Plano de execução

## Rodada 1: confiança (31/12/2026)
**Objetivo:** o app não promete o que não faz, não esconde falhas e não aceita abuso.
**Acordos e donos:** [ata de abertura](../reunioes/2026-12-31-abertura.md).

| Dono | Arquivos |
|---|---|
| programador_backend | `supabase/`, `src/lib`, `src/app/admin`, `src/app/api`, assinatura, agendamentos, configurações, histórico, relatórios, `next.config.ts` |
| programador_frontend | `src/app/app/veiculos`, Início, `src/components/dashboard`, página pública |
| Piloto | `nucleo/`, `.claude/`, junção e publicação |

## Sistema completo (30/12/2026)

**Pedido do Victor:** montar a equipe de agentes com núcleo de memória e auditoria, e usá-la para completar o EasyCARe.

**Critério de pronto:** cada item funciona no navegador contra um Supabase de verdade (local), tem regra garantida no banco com teste, passou pela auditoria sem achado crítico ou alto em aberto, e o que depende de credencial aparece como desligado.

### Frentes (cada uma dona dos seus arquivos)

| Frente | Migration | Pastas |
|---|---|---|
| A. Classificados | `20261230000100_classificados.sql` | `src/app/app/classificados`, `src/app/(public)/anuncios`, `src/app/admin/classificados`, `src/components/listing`, `src/lib/listings` |
| B. Oficina e conversas | `20261230000200_oficina_conversas.sql` | `src/app/app/chat`, `src/app/app/oficina`, `src/app/app/oficinas`, `src/app/app/agendamentos`, `src/components/chat`, `src/components/workshop` |
| C. Frota, integrações e admin | `20261230000300_frota_integracoes.sql` | `src/app/app/frota`, `src/app/api/v1`, `src/app/admin/{notificacoes,relatorios}`, `src/lib/{fleet,api,telemetry,ai}` |
| Piloto | núcleo, app instalável, testes de ponta a ponta, junção | `nucleo`, `.claude`, `tests/e2e`, menus |
