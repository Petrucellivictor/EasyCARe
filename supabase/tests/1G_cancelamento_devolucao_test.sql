-- Cancelamento no fim do período pago, devoluções e verificação da configuração.
\set ON_ERROR_STOP 1
create or replace function pg_temp.expect_error(p_sql text, p_pattern text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_pattern then raise exception 'Erro inesperado. Esperado /%/, obtido: %', p_pattern, sqlerrm; end if;
    return;
  end;
  raise exception 'Era esperado erro /%/ para: %', p_pattern, p_sql;
end $$;
create or replace function pg_temp.assert(p_cond boolean, p_msg text) returns void
language plpgsql as $$
begin if not coalesce(p_cond, false) then raise exception 'FALHOU: %', p_msg; end if; end $$;
create or replace function pg_temp.login(p_user text, p_aal text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_user, false); perform set_config('request.jwt.claim.aal', p_aal, false); end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('', '');
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000070001', 'g1@teste.local', '{"full_name":"Cancela Em Dia"}'),
 ('00000000-0000-0000-0000-000000070002', 'g2@teste.local', '{"full_name":"Cancela Em Atraso"}'),
 ('00000000-0000-0000-0000-000000070003', 'g3@teste.local', '{"full_name":"Contesta"}'),
 ('00000000-0000-0000-0000-000000070004', 'g4@teste.local', '{"full_name":"Troca"}'),
 ('00000000-0000-0000-0000-000000070005', 'g5@teste.local', '{"full_name":"Financeiro"}'),
 ('00000000-0000-0000-0000-000000070006', 'g6@teste.local', '{"full_name":"Administrador"}'),
 ('00000000-0000-0000-0000-000000070007', 'g7@teste.local', '{"full_name":"Boleto"}');
update public.profiles set platform_role = 'finance' where id = '00000000-0000-0000-0000-000000070005';
update public.profiles set platform_role = 'admin' where id = '00000000-0000-0000-0000-000000070006';
select id as o1 from public.organizations where owner_id = '00000000-0000-0000-0000-000000070001' \gset
select id as o2 from public.organizations where owner_id = '00000000-0000-0000-0000-000000070002' \gset
select id as o3 from public.organizations where owner_id = '00000000-0000-0000-0000-000000070003' \gset
select id as o4 from public.organizations where owner_id = '00000000-0000-0000-0000-000000070004' \gset
select id as o7 from public.organizations where owner_id = '00000000-0000-0000-0000-000000070007' \gset
select id as fam from public.subscription_plans where code = 'family' \gset
select id as fleet from public.subscription_plans where code = 'fleet' \gset
select public.br_today() as hoje \gset
create sequence pg_temp.n;
create or replace function pg_temp.ev(p_type text, p_effect text, p_status text, p_payment text, p_sub text, p_due date, p_method text default 'pix', p_cents int default 1990, p_payload jsonb default '{}') returns text
language plpgsql as $$ declare i bigint := nextval('pg_temp.n'); begin
  return public.apply_gateway_payment('g' || i, p_type, to_char(timestamp '2026-01-01' + i * interval '1 minute', 'YYYY-MM-DD HH24:MI:SS'), p_effect, p_payload, p_payment, p_sub, p_cents, p_status::public.payment_status, p_method, p_due, p_due, null); end $$;
create or replace function pg_temp.plan(p_org uuid) returns text language plpgsql as $$ begin return (public.org_current_plan(p_org)).code; end $$;
create or replace function pg_temp.sub(p_org uuid) returns public.subscriptions language sql as $$
  select * from public.subscriptions where org_id = p_org and status in ('trialing','active','past_due') $$;
create or replace function pg_temp.br(t timestamptz) returns date language sql as $$ select (t at time zone 'America/Sao_Paulo')::date $$;
create or replace function pg_temp.hire(p_org uuid, p_plan uuid, p_sub text) returns void language sql as $$
  insert into public.gateway_checkouts(gateway_subscription_id, gateway_customer_id, org_id, plan_id, billing_cycle, amount_cents) values (p_sub, 'cus', p_org, p_plan, 'monthly', 1990) $$;
select (:'hoje'::date - 10 + interval '1 month')::date as fim \gset

-- ===== Em dia: a cobrança para e o plano vale até o fim do período pago ========
select pg_temp.hire(:'o1', :'fam', 'g_s1');
select pg_temp.assert(pg_temp.ev('PAYMENT_CONFIRMED', 'paid', 'confirmed', 'g_p1', 'g_s1', :'hoje'::date - 10, 'credit_card') = 'paid', 'contratou');
select pg_temp.expect_error(format($q$select public.cancel_subscription_at_period_end(%L, '{}', null)$q$, :'o1'), 'GATEWAY_BILLING_ACTIVE');
select pg_temp.assert(not (pg_temp.sub(:'o1')).cancel_at_period_end, 'sem confirmação do gateway nada muda');
select pg_temp.assert(pg_temp.br(public.cancel_subscription_at_period_end(:'o1', array['g_s1'], '00000000-0000-0000-0000-000000070001')) = :'fim'::date, 'vale até o fim do período');
select pg_temp.assert((select s.cancel_at_period_end and s.gateway_subscription_id is null and s.gateway is null and s.canceled_at is not null and s.status = 'active' and s.plan_id = :'fam' and pg_temp.br(s.current_period_end) = :'fim'::date from pg_temp.sub(:'o1') s), 'cancelamento agendado');
select pg_temp.assert(pg_temp.plan(:'o1') = 'family', 'o plano continua');
select pg_temp.assert(pg_temp.br(public.cancel_subscription_at_period_end(:'o1', '{}', null)) = :'fim'::date, 'repetir não encurta');
select pg_temp.assert((select count(*) = 1 from public.subscription_events where org_id = :'o1' and event = 'cancel_scheduled' and actor_id = '00000000-0000-0000-0000-000000070001'), 'um registro só');
-- Avisos tardios da assinatura cancelada não reativam, não atrasam e não pedem devolução do que já valeu.
select pg_temp.assert(pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p1', 'g_s1', :'hoje'::date - 10, 'credit_card') = 'recorded', 'cartão: o recebido chega semanas depois do confirmado');
select pg_temp.assert(not exists (select 1 from public.subscription_events where org_id = :'o1' and event = 'paid_after_cancel'), 'não é para devolver');
select pg_temp.assert(pg_temp.ev('PAYMENT_OVERDUE', 'overdue', 'overdue', 'g_p1b', 'g_s1', :'fim'::date) = 'replaced_subscription', 'vencida tardia');
select pg_temp.assert(pg_temp.ev('PAYMENT_DELETED', 'none', 'canceled', 'g_p1b', 'g_s1', :'fim'::date) = 'recorded', 'apagada tardia');
select pg_temp.assert((select s.cancel_at_period_end and s.status = 'active' and s.grace_until is null and pg_temp.br(s.current_period_end) = :'fim'::date from pg_temp.sub(:'o1') s), 'nada mudou');
-- Dinheiro novo na cancelada: não muda o plano e entra na lista de devolução.
select pg_temp.assert(pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p1c', 'g_s1', :'fim'::date) = 'replaced_subscription', 'pagamento depois do cancelamento');
select pg_temp.assert(pg_temp.br((pg_temp.sub(:'o1')).current_period_end) = :'fim'::date, 'não estica o plano');
-- Fim do período: sem carência, sem perder dados.
select pg_temp.assert(public.finish_canceled_subscriptions(:'o1') = 0, 'ainda não terminou');
update public.subscriptions set current_period_end = now() - interval '1 second' where org_id = :'o1' and status = 'active';
select pg_temp.assert(pg_temp.plan(:'o1') = 'free', 'vale o Gratuito na hora, mesmo antes da tarefa diária');
select pg_temp.assert(public.finish_canceled_subscriptions(:'o1') = 1 and public.finish_canceled_subscriptions(:'o1') = 0, 'a tarefa registra uma vez');
select pg_temp.assert((select not s.cancel_at_period_end and s.current_period_end is null and s.status = 'active' and s.plan_id <> :'fam' from pg_temp.sub(:'o1') s) and (select count(*) = 1 from public.subscription_events where org_id = :'o1' and event = 'ended'), 'registro no Gratuito');

-- ===== Contratar de novo antes do fim =========================================
select pg_temp.hire(:'o4', :'fam', 'g_s4');
select pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p4', 'g_s4', :'hoje'::date - 10);
select public.cancel_subscription_at_period_end(:'o4', array['g_s4'], null);
select pg_temp.hire(:'o4', :'fam', 'g_s4b');
select pg_temp.assert(pg_temp.ev('PAYMENT_CREATED', 'none', 'pending', 'g_p4b', 'g_s4b', :'fim'::date) = 'recorded' and (pg_temp.sub(:'o4')).cancel_at_period_end, 'contratar sem pagar não desfaz o cancelamento');
select pg_temp.assert(pg_temp.ev('PAYMENT_CONFIRMED', 'paid', 'confirmed', 'g_p4b', 'g_s4b', :'fim'::date) = 'paid', 'pagou a nova');
select pg_temp.assert((select not s.cancel_at_period_end and s.canceled_at is null and s.ended_gateway_subscription_id is null and s.gateway_subscription_id = 'g_s4b' and pg_temp.br(s.current_period_end) = (:'fim'::date + interval '1 month')::date from pg_temp.sub(:'o4') s), 'os dias que faltavam foram somados');
-- Estorno da assinatura antiga não derruba a nova.
select pg_temp.assert(pg_temp.ev('PAYMENT_CHARGEBACK_REQUESTED', 'reversed', 'refunded', 'g_p4', 'g_s4', :'hoje'::date - 10, 'pix', 1990, '{"payment":{"id":"g_p4","subscription":"g_s4","value":19.9}}') = 'old_period_reversed' and pg_temp.plan(:'o4') = 'family', 'contestação da antiga avisa a equipe');
select pg_temp.assert(pg_temp.br((pg_temp.sub(:'o4')).current_period_end) = (:'fim'::date + interval '1 month')::date, 'o plano pago não é cortado');
select pg_temp.assert(pg_temp.ev('PAYMENT_REFUNDED', 'reversed', 'refunded', 'g_p4', 'g_s4', :'hoje'::date - 10, 'pix', 1990, '{"payment":{"id":"g_p4","subscription":"g_s4","value":19.9}}') = 'replaced_subscription', 'segundo aviso do mesmo estorno não repete o alerta');
select pg_temp.login('00000000-0000-0000-0000-000000070005', 'aal2');
select pg_temp.assert((select count(*) = 1 from public.admin_billing_alerts() where gateway_payment_id = 'g_p4' and kind = 'old_period_reversed'), 'a equipe vê uma vez');
select pg_temp.login('', '');
select pg_temp.assert(pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p4', 'g_s4', :'hoje'::date - 10, 'pix', 1990, '{"payment":{"id":"g_p4","subscription":"g_s4","value":19.9}}') = 'recorded', 'contestação vencida');
select pg_temp.login('00000000-0000-0000-0000-000000070005', 'aal2');
select pg_temp.assert(not exists (select 1 from public.admin_billing_alerts() where gateway_payment_id = 'g_p4'), 'o alerta some quando o dinheiro volta');
select pg_temp.login('', '');
-- Mês antigo que já passou não deixa dias sem pagamento: sem alerta.
insert into public.payments(org_id, gateway_subscription_id, amount_cents, status, method, due_date, gateway, gateway_payment_id, activated_at)
values (:'o4', 'g_s4', 1990, 'received', 'pix', :'hoje'::date - 70, 'asaas', 'g_p4z', now() - interval '70 days');
select pg_temp.assert(pg_temp.ev('PAYMENT_REFUNDED', 'reversed', 'refunded', 'g_p4z', 'g_s4', :'hoje'::date - 70) = 'replaced_subscription', 'mês antigo já usado');
-- Equipe muda o plano durante o período cancelado: vale na hora e sem data de fim.
select public.cancel_subscription_at_period_end(:'o4', array['g_s4b'], null);
select public.change_plan_without_billing(:'o4', 'fleet', '{}', null);
select pg_temp.assert(pg_temp.plan(:'o4') = 'fleet' and not (pg_temp.sub(:'o4')).cancel_at_period_end and (pg_temp.sub(:'o4')).current_period_end is null, 'mudança da equipe');
-- Plano dado pela equipe não tem período pago: Gratuito na hora.
select pg_temp.assert(public.cancel_subscription_at_period_end(:'o4', '{}', null) is null and pg_temp.plan(:'o4') = 'free', 'sem período pago');

-- ===== Em atraso: Gratuito na hora =============================================
select pg_temp.hire(:'o2', :'fam', 'g_s2');
select pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p2', 'g_s2', (:'hoje'::date - 2 - interval '1 month')::date);
select pg_temp.ev('PAYMENT_OVERDUE', 'overdue', 'overdue', 'g_p2b', 'g_s2', :'hoje'::date - 2);
select pg_temp.assert(pg_temp.plan(:'o2') = 'family', 'na carência');
select pg_temp.assert(public.cancel_subscription_at_period_end(:'o2', array['g_s2'], null) is null, 'sem período pago');
select pg_temp.assert(pg_temp.plan(:'o2') = 'free' and (select s.status = 'active' and s.grace_until is null and not s.cancel_at_period_end from pg_temp.sub(:'o2') s), 'Gratuito na hora');
-- Cobrança adiada de graça não vira período pago.
select pg_temp.hire(:'o2', :'fam', 'g_s2b');
select pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p2c', 'g_s2b', :'hoje'::date - 10);
update public.subscriptions set current_period_end = now() + interval '90 days' where gateway_subscription_id = 'g_s2b';
select pg_temp.assert(pg_temp.br(public.cancel_subscription_at_period_end(:'o2', array['g_s2b'], null)) = :'fim'::date, 'só o que foi pago');

-- ===== Contestação durante o período cancelado =================================
select pg_temp.hire(:'o3', :'fam', 'g_s3');
select pg_temp.ev('PAYMENT_CONFIRMED', 'paid', 'confirmed', 'g_p3', 'g_s3', :'hoje'::date - 10, 'credit_card');
select public.cancel_subscription_at_period_end(:'o3', array['g_s3'], null);
select pg_temp.assert(pg_temp.ev('PAYMENT_CHARGEBACK_REQUESTED', 'reversed', 'refunded', 'g_p3', 'g_s3', :'hoje'::date - 10, 'credit_card') = 'reversed', 'contestação');
select pg_temp.assert(pg_temp.plan(:'o3') = 'free', 'perde na hora');
select pg_temp.assert(pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p3', 'g_s3', :'hoje'::date - 10, 'credit_card') = 'paid' and pg_temp.plan(:'o3') = 'family' and pg_temp.br((pg_temp.sub(:'o3')).current_period_end) = :'fim'::date, 'contestação vencida devolve o que restava');
select pg_temp.ev('PAYMENT_REFUNDED', 'reversed', 'refunded', 'g_p3', 'g_s3', :'hoje'::date - 10, 'credit_card');
select pg_temp.assert(pg_temp.plan(:'o3') = 'free' and public.finish_canceled_subscriptions(:'o3') = 1 and pg_temp.plan(:'o3') = 'free', 'estorno e tarefa diária');

-- ===== LGPD: assinatura já cancelada não trava a exclusão ======================
select pg_temp.hire(:'o3', :'fam', 'g_s3b');
select pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p3b', 'g_s3b', :'hoje'::date - 10);
select pg_temp.expect_error($q$select public.anonymize_user('00000000-0000-0000-0000-000000070003', '00000000-0000-0000-0000-000000070006')$q$, 'SUBSCRIPTION_ACTIVE');
select public.cancel_subscription_at_period_end(:'o3', array['g_s3b'], null);
select public.anonymize_user('00000000-0000-0000-0000-000000070003', '00000000-0000-0000-0000-000000070006');
select pg_temp.assert((select deleted_at is not null from public.profiles where id = '00000000-0000-0000-0000-000000070003'), 'conta excluída durante o período cancelado');
-- Pagamento que chega depois da exclusão também aparece para devolver.
select pg_temp.assert(pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p3c', 'g_s3b', :'hoje') = 'replaced_subscription', 'pagamento em conta excluída');

-- ===== Devolução ===============================================================
select id as pay1 from public.payments where gateway_payment_id = 'g_p1c' \gset
select id as good from public.payments where gateway_payment_id = 'g_p1' \gset
select pg_temp.hire(:'o7', :'fam', 'g_s7');
select public.confirm_gateway_cancellation(array['g_s7']);
select pg_temp.ev('PAYMENT_CONFIRMED', 'paid', 'confirmed', 'g_p7', 'g_s7', :'hoje', 'boleto');
select id as pay7 from public.payments where gateway_payment_id = 'g_p7' \gset
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000070001', 'aal2');
select pg_temp.expect_error('select * from public.admin_refunds()', 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, 'motivo bom')$q$, :'pay1'), 'FORBIDDEN');
select pg_temp.expect_error('select * from public.payment_refunds', 'permission denied');
select pg_temp.expect_error($q$select public.settle_payment_refund(gen_random_uuid(), 'done')$q$, 'permission denied');
select pg_temp.expect_error('select public.setup_status()', 'permission denied');
select pg_temp.expect_error('select public.finish_canceled_subscriptions()', 'permission denied');
select pg_temp.login('00000000-0000-0000-0000-000000070006', 'aal2');
select pg_temp.assert((select count(*) from public.admin_refunds() where gateway_payment_id in ('g_p1c','g_p3c','g_p7')) = 3, 'administrador consulta');
select pg_temp.assert(not exists (select 1 from public.admin_refunds() where gateway_payment_id in ('g_p1','g_p4','g_p2')), 'o que valeu não aparece');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, 'motivo bom')$q$, :'pay1'), 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-000000070005', 'aal1');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, 'motivo bom')$q$, :'pay1'), 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-000000070005', 'aal2');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, 'motivo bom')$q$, :'good'), 'REFUND_NOT_ALLOWED');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 5, 'motivo bom')$q$, :'pay1'), 'REFUND_AMOUNT_CHANGED');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, ' a ')$q$, :'pay1'), 'REFUND_REASON_REQUIRED');
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, 'motivo bom')$q$, :'pay7'), 'REFUND_NOT_RECEIVED');
select public.request_payment_refund(:'pay1', 1990, 'Pagou depois de cancelar') as r1 \gset
select pg_temp.expect_error(format($q$select public.request_payment_refund(%L, 1990, 'motivo bom')$q$, :'pay1'), 'REFUND_ALREADY_REQUESTED');
reset role;
select pg_temp.login('', '');
set role service_role;
select pg_temp.expect_error($q$update public.payment_refunds set state = 'done'$q$, 'permission denied');
reset role;
select pg_temp.assert((select count(*) = 1 from public.audit_logs where action = 'billing.refund_requested' and entity_id = :'r1' and actor_id = '00000000-0000-0000-0000-000000070005' and metadata->>'reason' = 'Pagou depois de cancelar' and (metadata->>'amount_cents')::int = 1990), 'pedido auditado');
-- Recusa libera nova tentativa; aceite não é devolução.
select pg_temp.assert(public.settle_payment_refund(:'r1', 'failed', 'Saldo insuficiente') = 'failed' and public.settle_payment_refund(:'r1', 'done') = 'failed', 'recusado não vira devolvido');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000070005', 'aal2');
select public.request_payment_refund(:'pay1', 1990, 'Pagou depois de cancelar') as r2 \gset
reset role;
select pg_temp.login('', '');
select public.settle_payment_refund(:'r2', 'processing');
select pg_temp.assert((select status = 'received' from public.payments where id = :'pay1'), 'aceito não é devolvido');
select pg_temp.assert(pg_temp.ev('PAYMENT_REFUND_IN_PROGRESS', 'none', null, 'g_p1c', 'g_s1', :'fim'::date) = 'recorded', 'em processamento');
select pg_temp.assert(pg_temp.ev('PAYMENT_REFUNDED', 'reversed', 'refunded', 'g_p1c', 'g_s1', :'fim'::date) = 'replaced_subscription', 'aviso de devolução');
select pg_temp.assert((select state = 'done' and done_at is not null from public.payment_refunds where id = :'r2') and (select status = 'refunded' from public.payments where id = :'pay1'), 'confirmado pelo gateway');
select pg_temp.assert((select count(*) = 1 from public.audit_logs where action = 'billing.refund_done' and entity_id = :'r2'), 'conclusão auditada');
-- Boleto: espera quem pagou; negado volta para a lista com o motivo.
select pg_temp.ev('PAYMENT_RECEIVED', 'paid', 'received', 'g_p7', 'g_s7', :'hoje', 'boleto');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000070005', 'aal2');
select public.request_payment_refund(:'pay7', 1990, 'Boleto pago em dobro') as r7 \gset
reset role;
select pg_temp.login('', '');
select pg_temp.expect_error(format($q$select public.settle_payment_refund(%L, 'awaiting_payer', null, 'javascript:alert(1)')$q$, :'r7'), 'request_url');
select public.settle_payment_refund(:'r7', 'awaiting_payer', null, 'https://www.asaas.com/x');
select pg_temp.ev('PAYMENT_REFUND_DENIED', 'none', 'received', 'g_p7', 'g_s7', :'hoje', 'boleto', 1990, '{"additionalInfo":{"denialReason":"Conta inválida"}}');
select pg_temp.assert((select state = 'failed' and error = 'Conta inválida' from public.payment_refunds where id = :'r7'), 'devolução negada');
select pg_temp.assert((select public.payment_needs_refund(p) from public.payments p where id = :'pay7'), 'volta para a lista');

-- ===== Verificação da configuração =============================================
create table public.sem_rls_teste(id int);
select pg_temp.assert(public.setup_status()->'tables_without_rls' = '["sem_rls_teste"]', 'acusa tabela sem RLS');
drop table public.sem_rls_teste;
select pg_temp.assert(public.setup_status()->'tables_without_rls' = '[]' and not (public.setup_status()->'buckets') @> '[{"public": true}]', 'RLS em tudo e arquivos privados');
\echo '  ✓ cancelamento no fim do período, devoluções e verificação da configuração'
