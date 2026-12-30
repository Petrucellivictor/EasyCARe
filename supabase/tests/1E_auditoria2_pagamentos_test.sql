-- Segunda auditoria: intenção de contratação, cobrança vencida apagada ou adiada, estornos, avisos da equipe, classificados e push.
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
 ('00000000-0000-0000-0000-0000000e0001', 'paga@teste.local',    '{"full_name":"Quem Paga"}'),
 ('00000000-0000-0000-0000-0000000e0002', 'compra@teste.local',  '{"full_name":"Quem Compra"}'),
 ('00000000-0000-0000-0000-0000000e0003', 'fin@teste.local',     '{"full_name":"Financeiro"}');
update public.profiles set platform_role = 'finance' where id = '00000000-0000-0000-0000-0000000e0003';
select id as org from public.organizations where owner_id = '00000000-0000-0000-0000-0000000e0001' \gset
select id as fam from public.subscription_plans where code = 'family' \gset
select id as fleet from public.subscription_plans where code = 'fleet' \gset
select public.br_today() as hoje \gset
create or replace function pg_temp.ev(p_event text, p_type text, p_at text, p_effect text, p_status text, p_payment text, p_sub text, p_cents int, p_due date, p_ref text default null) returns text
language sql as $$
  select public.apply_gateway_payment(p_event, p_type, p_at, p_effect,
    jsonb_build_object('payment', jsonb_build_object('id', p_payment, 'subscription', p_sub, 'value', p_cents / 100.0, 'externalReference', p_ref)),
    p_payment, p_sub, p_cents, p_status::public.payment_status, 'pix', p_due, null, null) $$;
create or replace function pg_temp.plan(p_org uuid) returns text language plpgsql as $$ begin return (public.org_current_plan(p_org)).code; end $$;
create or replace function pg_temp.sub(p_org uuid) returns public.subscriptions language sql as $$
  select * from public.subscriptions where org_id = p_org and status in ('trialing','active','past_due') $$;

-- ===== M1: a assinatura criada sem resposta é achada pela intenção ===========
insert into public.gateway_checkout_intents(org_id, plan_id, billing_cycle, amount_cents, gateway_customer_id)
 values (:'org', :'fam', 'monthly', 1990, 'cus_1') returning id as intent \gset
select pg_temp.assert(pg_temp.ev('b1', 'PAYMENT_RECEIVED', '2026-01-01 10:00:00', 'paid', 'received', 'p1', 's1', 1990, :'hoje'::date - 12, :'intent') = 'paid', 'pagamento chega antes do registro e é ligado pela intenção');
select pg_temp.assert(pg_temp.plan(:'org') = 'family', 'o plano é liberado');
select pg_temp.assert((select state = 'linked' and gateway_subscription_id = 's1' from public.gateway_checkout_intents where id = :'intent'), 'intenção ligada');
select public.link_checkout_intent(:'intent', 's1');
select pg_temp.assert((select count(*) = 1 and bool_and(state = 'active') from public.gateway_checkouts where org_id = :'org'), 'repetir o registro não duplica nem volta a situação');
-- Uma intenção mais velha que o contrato ativo aparece tarde: já nasce para cancelar.
insert into public.gateway_checkout_intents(org_id, plan_id, billing_cycle, amount_cents, gateway_customer_id, created_at)
 values (:'org', :'fleet', 'monthly', 4990, 'cus_1', now() - interval '1 hour') returning id as velha \gset
select public.link_checkout_intent(:'velha', 's_tarde');
select pg_temp.assert((select state from public.gateway_checkouts where gateway_subscription_id = 's_tarde') = 'superseded', 'assinatura tardia vai para cancelamento');
select pg_temp.expect_error($q$select public.link_checkout_intent(gen_random_uuid(), 's9')$q$, 'CHECKOUT_INTENT_NOT_FOUND');

-- Pagamento sem conta: guarda o erro e avisa a equipe uma vez por pagamento.
select pg_temp.assert(pg_temp.ev('b2', 'PAYMENT_CONFIRMED', '2026-01-01 10:00:00', 'paid', 'confirmed', 'p_x', 's_x', 4990, :'hoje', 'texto livre') = 'unknown_subscription', 'assinatura desconhecida');
select pg_temp.assert(pg_temp.ev('b3', 'PAYMENT_RECEIVED', '2026-01-01 11:00:00', 'paid', 'received', 'p_x', 's_x', 4990, :'hoje') = 'unknown_subscription', 'assinatura desconhecida');
select pg_temp.assert(pg_temp.ev('b4', 'PAYMENT_CREATED', '2026-01-01 09:00:00', 'none', 'pending', 'p_y', 's_y', 4990, :'hoje') = 'unknown_subscription', 'sem dinheiro não vira aviso');
select pg_temp.assert((select error = 'UNKNOWN_SUBSCRIPTION' and processed_at is not null from public.payment_webhook_events where event_id = 'b2'), 'erro registrado');
select pg_temp.assert((select error is null from public.payment_webhook_events where event_id = 'b4'), 'sem dinheiro não vira aviso');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000e0001', 'aal2');
select pg_temp.expect_error('select * from public.admin_billing_alerts()', 'FORBIDDEN');
select pg_temp.expect_error('select public.resolve_billing_alert(1)', 'FORBIDDEN');
select pg_temp.expect_error('select * from public.gateway_checkout_intents', 'permission denied');
select pg_temp.expect_error($q$select public.link_checkout_intent(gen_random_uuid(), 'x')$q$, 'permission denied');
select pg_temp.login('00000000-0000-0000-0000-0000000e0003', 'aal1');
select pg_temp.expect_error('select * from public.admin_billing_alerts()', 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-0000000e0003', 'aal2');
select pg_temp.assert((select count(*) = 1 and min(amount_cents) = 4990 and min(kind) = 'unknown_subscription' from public.admin_billing_alerts() where gateway_payment_id = 'p_x'), 'um aviso por pagamento');
select public.resolve_billing_alert((select id from public.admin_billing_alerts() where gateway_payment_id = 'p_x'));
select pg_temp.assert(not exists (select 1 from public.admin_billing_alerts() where gateway_payment_id = 'p_x'), 'conferido sai da lista');
reset role;
select pg_temp.login('', '');
select pg_temp.assert((select count(*) from public.audit_logs where action = 'billing.alert_resolved' and actor_id = '00000000-0000-0000-0000-0000000e0003') = 1, 'conferência auditada');

-- ===== M2: cobrança vencida apagada ou adiada tira a conta do atraso ==========
select pg_temp.assert(pg_temp.ev('c1', 'PAYMENT_OVERDUE', '2026-01-02 10:00:00', 'overdue', 'overdue', 'p2', 's1', 1990, :'hoje'::date - 9) = 'overdue', 'atraso');
select pg_temp.assert(pg_temp.ev('c2', 'PAYMENT_OVERDUE', '2026-01-02 11:00:00', 'overdue', 'overdue', 'p3', 's1', 1990, :'hoje'::date - 2) = 'overdue', 'segundo atraso');
select pg_temp.assert(pg_temp.plan(:'org') = 'free', 'carência acabou');
select pg_temp.assert(pg_temp.ev('c3', 'PAYMENT_DELETED', '2026-01-03 10:00:00', 'none', 'canceled', 'p2', 's1', 1990, :'hoje'::date - 9) = 'recorded', 'ainda resta uma vencida');
select pg_temp.assert((select (pg_temp.sub(:'org')).status = 'past_due' and (pg_temp.sub(:'org')).grace_until = public.billing_grace_end(:'hoje'::date - 2)), 'a carência passa a ser a da que restou');
select pg_temp.assert(pg_temp.ev('c4', 'PAYMENT_DELETED', '2026-01-03 11:00:00', 'none', 'canceled', 'p3', 's1', 1990, :'hoje'::date - 2) = 'settled', 'sem vencida volta ao normal');
select pg_temp.assert((select (pg_temp.sub(:'org')).status = 'active' and (pg_temp.sub(:'org')).grace_until is null) and pg_temp.plan(:'org') = 'family', 'sem vencida volta ao normal');
-- Adiada: some do atraso e o período acompanha o novo vencimento.
update public.subscriptions set current_period_end = (:'hoje'::date - 9)::timestamp at time zone 'America/Sao_Paulo' where gateway_subscription_id = 's1';
select pg_temp.ev('c5', 'PAYMENT_OVERDUE', '2026-01-04 10:00:00', 'overdue', 'overdue', 'p4', 's1', 1990, :'hoje'::date - 9);
select pg_temp.assert(pg_temp.plan(:'org') = 'free', 'vencida e sem período');
select pg_temp.assert(pg_temp.ev('c6', 'PAYMENT_UPDATED', '2026-01-05 10:00:00', 'none', 'pending', 'p4', 's1', 1990, :'hoje'::date + 5) = 'settled', 'adiada volta ao normal');
select pg_temp.assert(pg_temp.plan(:'org') = 'family' and (select ((pg_temp.sub(:'org')).current_period_end at time zone 'America/Sao_Paulo')::date) = :'hoje'::date + 5, 'o plano vale até o novo vencimento');
-- Cobrança futura criada ou editada não estica o período.
select pg_temp.ev('c7', 'PAYMENT_CREATED', '2026-01-05 11:00:00', 'none', 'pending', 'p5', 's1', 1990, :'hoje'::date + 35);
select pg_temp.ev('c8', 'PAYMENT_UPDATED', '2026-01-05 12:00:00', 'none', 'pending', 'p5', 's1', 1990, :'hoje'::date + 60);
select pg_temp.assert((select ((pg_temp.sub(:'org')).current_period_end at time zone 'America/Sao_Paulo')::date) = :'hoje'::date + 5, 'cobrança futura não dá plano de graça');
-- Mudança na cobrança que não estava vencida não mexe na situação.
update public.subscriptions set status = 'past_due', grace_until = now() + interval '3 days' where gateway_subscription_id = 's1';
select pg_temp.assert(pg_temp.ev('c9', 'PAYMENT_UPDATED', '2026-01-06 12:00:00', 'none', 'pending', 'p5', 's1', 1990, :'hoje'::date + 35) = 'recorded', 'outra cobrança não resolve o atraso');
select pg_temp.assert((select (pg_temp.sub(:'org')).status) = 'past_due', 'outra cobrança não resolve o atraso');

-- ===== Estornos ================================================================
select pg_temp.assert(pg_temp.ev('d1', 'PAYMENT_RECEIVED', '2026-01-07 10:00:00', 'paid', 'received', 'p4', 's1', 1990, :'hoje'::date + 5) = 'paid', 'renovou');
select pg_temp.assert(pg_temp.ev('d2', 'PAYMENT_RECEIVED', '2026-01-08 10:00:00', 'paid', 'received', 'p6', 's1', 100, :'hoje'::date + 6) = 'amount_mismatch', 'valor menor');
select pg_temp.assert(pg_temp.ev('d3', 'PAYMENT_REFUNDED', '2026-01-09 10:00:00', 'reversed', 'refunded', 'p6', 's1', 100, :'hoje'::date + 6) = 'recorded', 'estorno do que nunca liberou só registra');
select pg_temp.assert(pg_temp.plan(:'org') = 'family' and (select (pg_temp.sub(:'org')).status) = 'active', 'período pago continua');
-- Estorno de verdade derruba, e apagar uma vencida depois não desfaz.
select pg_temp.assert(pg_temp.ev('d4', 'PAYMENT_OVERDUE', '2026-01-10 10:00:00', 'overdue', 'overdue', 'p7', 's1', 1990, :'hoje'::date - 1) = 'overdue', 'atraso');
select pg_temp.assert(pg_temp.ev('d5', 'PAYMENT_REFUNDED', '2026-01-10 11:00:00', 'reversed', 'refunded', 'p4', 's1', 1990, :'hoje'::date + 5) = 'reversed', 'estorno derruba');
select pg_temp.assert(pg_temp.ev('d6', 'PAYMENT_DELETED', '2026-01-10 12:00:00', 'none', 'canceled', 'p7', 's1', 1990, :'hoje'::date - 1) = 'recorded', 'estorno segue valendo');
select pg_temp.assert(pg_temp.plan(:'org') = 'free', 'estorno segue valendo');

-- ===== Classificados: contato e mensagem exigem as duas etapas =================
insert into auth.mfa_factors(user_id, status) values ('00000000-0000-0000-0000-0000000e0002', 'verified');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000e0002', 'aal1');
select pg_temp.expect_error('select public.reveal_listing_contact(gen_random_uuid())', 'MFA_REQUIRED');
select pg_temp.expect_error($q$select public.send_listing_message(gen_random_uuid(), 'A', 'a@b.c', 'Oi')$q$, 'MFA_REQUIRED');
select pg_temp.login('00000000-0000-0000-0000-0000000e0002', 'aal2');
select pg_temp.expect_error('select public.reveal_listing_contact(gen_random_uuid())', 'LISTING_NOT_FOUND');
select pg_temp.expect_error($q$select public.send_listing_message(gen_random_uuid(), 'A', 'a@b.c', 'Oi')$q$, 'LISTING_NOT_FOUND');

-- ===== Push: endereço fora dos navegadores não entra nem pela API ==============
do $$ declare u text; begin
  foreach u in array array['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://x.notify.windows.com@127.0.0.1/', 'https://a.push.apple.com:8443/', 'https://evilnotify.windows.com/x',
    'https://push.apple.com/x', 'https://127.0.0.1/x', E'https://evil.com/\nhttps://fcm.googleapis.com/x', 'https://evil.com\@fcm.googleapis.com/x'] loop
    perform pg_temp.expect_error(format('insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), %L, %L, %L)', u, 'a', 'b'), 'push_endpoint_host');
  end loop;
  foreach u in array array['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x', 'https://web.push.apple.com/QX'] loop
    insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), u, 'a', 'b');
  end loop;
end $$;
reset role;
select pg_temp.login('', '');
\echo '  ✓ segunda auditoria: intenção, avisos de cobrança, vencida apagada ou adiada, estornos, classificados e push'
