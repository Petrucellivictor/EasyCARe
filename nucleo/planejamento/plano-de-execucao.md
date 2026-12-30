# Plano de execução: sistema completo (30/12/2026)

**Pedido do Victor:** montar a equipe de agentes com núcleo de memória e auditoria, e usá-la para completar o EasyCARe.

**Critério de pronto:** cada item funciona no navegador contra um Supabase de verdade (local), tem regra garantida no banco com teste, passou pela auditoria sem achado crítico ou alto em aberto, e o que depende de credencial aparece como desligado.

## Frentes (cada uma dona dos seus arquivos)

| Frente | Migration | Pastas |
|---|---|---|
| A. Classificados | `20261230000100_classificados.sql` | `src/app/app/classificados`, `src/app/(public)/anuncios`, `src/app/admin/classificados`, `src/components/listing`, `src/lib/listings` |
| B. Oficina e conversas | `20261230000200_oficina_conversas.sql` | `src/app/app/chat`, `src/app/app/oficina`, `src/app/app/oficinas`, `src/app/app/agendamentos`, `src/components/chat`, `src/components/workshop` |
| C. Frota, integrações e admin | `20261230000300_frota_integracoes.sql` | `src/app/app/frota`, `src/app/api/v1`, `src/app/admin/{notificacoes,relatorios}`, `src/lib/{fleet,api,telemetry,ai}` |
| Piloto | núcleo, app instalável, testes de ponta a ponta, junção | `nucleo`, `.claude`, `tests/e2e`, menus |
