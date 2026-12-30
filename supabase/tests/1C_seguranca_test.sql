-- Segurança: duas etapas valendo no RLS e assinaturas pagas.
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
 ('00000000-0000-0000-0000-0000000c0001', 'mfa@teste.local',   '{"full_name":"Com Duas Etapas"}'),
 ('00000000-0000-0000-0000-0000000c0002', 'sem@teste.local',   '{"full_name":"Sem Duas Etapas"}'),
 ('00000000-0000-0000-0000-0000000c0003', 'equipe@teste.local','{"full_name":"Equipe Nova"}');
update public.profiles set platform_role = 'admin' where id = '00000000-0000-0000-0000-0000000c0003';
insert into auth.mfa_factors(user_id, status) values
 ('00000000-0000-0000-0000-0000000c0001', 'verified'), ('00000000-0000-0000-0000-0000000c0002', 'unverified');
select id as org_m from public.organizations where owner_id = '00000000-0000-0000-0000-0000000c0001' \gset
select id as org_s from public.organizations where owner_id = '00000000-0000-0000-0000-0000000c0002' \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km)
 values (:'org_m', '00000000-0000-0000-0000-0000000c0001', 'car', 'Fiat', 'Uno', 1000) returning id as veh \gset
insert into public.notifications(user_id, kind, title, body) values ('00000000-0000-0000-0000-0000000c0001', 'system', 'Aviso', 'Texto');

-- ===== Toda tabela pública e o Storage têm a trava ==========================
select pg_temp.assert(not exists (
  select 1 from pg_tables t where t.schemaname = 'public'
   and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename and p.permissive = 'RESTRICTIVE' and p.policyname like 'mfa_required%')
     <> case when exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename and 'anon' = any(p.roles)) then 3 else 1 end
), 'toda tabela nova precisa da política mfa_required');
select pg_temp.assert(exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'mfa_required'), 'Storage com trava');

-- ===== Só com a senha (aal1), quem tem duas etapas não lê nem escreve ========
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000c0001', 'aal1');
select pg_temp.assert(not public.mfa_ok(), 'sessão só com senha não vale');
select pg_temp.assert((select count(*) from public.vehicles) = 0, 'não lê veículos');
select pg_temp.assert((select count(*) from public.profiles) = 0, 'não lê o próprio perfil');
select pg_temp.assert((select count(*) from public.notifications) = 0, 'não lê as próprias notificações');
select pg_temp.assert((select count(*) from public.organization_members) = 0, 'não lê vínculos');
select pg_temp.assert((select count(*) from public.subscription_plans) > 0, 'planos continuam públicos');
select pg_temp.assert(not public.can_manage_vehicle(:'veh'), 'não administra veículo');
select pg_temp.expect_error($q$insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://fcm.googleapis.com/x', 'a', 'b')$q$, 'row-level security');
select pg_temp.expect_error($q$select public.create_organization('Burla', 'family')$q$, 'MFA_REQUIRED');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'Troca', current_date, 1000, 'self', '{}'::uuid[])$q$, :'veh'), 'FORBIDDEN');
-- Com o código (aal2), tudo volta.
select pg_temp.login('00000000-0000-0000-0000-0000000c0001', 'aal2');
select pg_temp.assert((select count(*) from public.vehicles) = 1 and (select count(*) from public.notifications) = 1 and public.can_manage_vehicle(:'veh'), 'com o código acessa os dados');
-- Quem não terminou de ativar não fica trancado.
select pg_temp.login('00000000-0000-0000-0000-0000000c0002', 'aal1');
select pg_temp.assert((select count(*) from public.profiles) = 1 and public.is_org_member(:'org_s'), 'sem autenticador ativo, a senha basta');

-- ===== Equipe da plataforma: duas etapas é obrigatória ========================
select pg_temp.login('00000000-0000-0000-0000-0000000c0003', 'aal1');
select pg_temp.assert(not public.is_platform_staff(), 'equipe sem duas etapas não tem poderes');
select pg_temp.assert((select platform_role from public.profiles where id = auth.uid()) = 'admin', 'mas lê o próprio perfil para poder ativar');
select pg_temp.expect_error($q$select * from public.admin_org_overview()$q$, 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-0000000c0003', 'aal2');
select pg_temp.assert(public.is_platform_staff(array['admin']::public.platform_role[]), 'com o código, a equipe trabalha');
reset role;
select pg_temp.login('', '');

-- ===== Assinaturas pagas ======================================================
select id as fam from public.subscription_plans where code = 'family' \gset
select id as fleet from public.subscription_plans where code = 'fleet' \gset
create or replace function pg_temp.pay(p_event text, p_type text, p_at text, p_effect text, p_payment text, p_sub text, p_cents int, p_due date, p_paid date default null) returns text
language sql as $$
  select public.apply_gateway_payment(p_event, p_type, p_at, p_effect, '{}'::jsonb, p_payment, p_sub, p_cents,
    case p_effect when 'paid' then 'received' when 'overdue' then 'overdue' when 'reversed' then 'refunded' end::public.payment_status, 'pix', p_due, p_paid, null) $$;
create or replace function pg_temp.plan(p_org uuid) returns text language plpgsql as $$ begin return (public.org_current_plan(p_org)).code; end $$;
insert into public.gateway_checkouts(gateway_subscription_id, gateway_customer_id, org_id, plan_id, billing_cycle, amount_cents)
 values ('sub_1', 'cus_1', :'org_s', :'fam', 'monthly', 1990);
select public.br_today() as hoje \gset

select pg_temp.assert(pg_temp.pay('e0', 'PAYMENT_RECEIVED', '2026-01-01 10:00:00', 'paid', 'pay_0', 'sub_x', 1990, :'hoje') = 'unknown_subscription', 'assinatura desconhecida é ignorada');
select pg_temp.assert(pg_temp.pay('e1', 'PAYMENT_RECEIVED', '2026-01-01 10:00:00', 'paid', 'pay_1', 'sub_1', 100, :'hoje') = 'amount_mismatch', 'valor menor não libera o plano');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'free', 'valor menor não libera o plano');
select pg_temp.assert(pg_temp.pay('e2', 'PAYMENT_RECEIVED', '2026-01-02 10:00:00', 'paid', 'pay_1', 'sub_1', 1990, :'hoje', '2026-03-05') = 'paid', 'pagamento libera o plano');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'family', 'pagamento libera o plano');
select pg_temp.assert((select paid_at at time zone 'America/Sao_Paulo' from public.payments where gateway_payment_id = 'pay_1') = '2026-03-05 00:00', 'dia do pagamento em Brasília');
select pg_temp.assert((select (current_period_end at time zone 'America/Sao_Paulo')::date from public.subscriptions where gateway_subscription_id = 'sub_1') = (:'hoje'::date + interval '1 month')::date, 'período de um mês');
select pg_temp.assert(pg_temp.pay('e2', 'PAYMENT_RECEIVED', '2026-01-02 10:00:00', 'paid', 'pay_1', 'sub_1', 1990, :'hoje') = 'duplicate', 'evento repetido não reaplica');
select pg_temp.assert(pg_temp.pay('e3', 'PAYMENT_OVERDUE', '2026-01-01 23:00:00', 'overdue', 'pay_1', 'sub_1', 1990, :'hoje') = 'out_of_order', 'evento antigo não volta no tempo');
select pg_temp.assert((select status from public.subscriptions where gateway_subscription_id = 'sub_1') = 'active', 'evento antigo não volta no tempo');

-- Atraso: 7 dias de carência depois do vencimento, depois gratuito; pagar traz o plano de volta.
select pg_temp.assert(pg_temp.pay('e4', 'PAYMENT_OVERDUE', '2026-02-02 10:00:00', 'overdue', 'pay_2', 'sub_1', 1990, :'hoje'::date - 7) = 'overdue', 'na carência o plano vale');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'family', 'na carência o plano vale');
update public.subscriptions set grace_until = public.billing_grace_end(:'hoje'::date - 8) where gateway_subscription_id = 'sub_1';
select pg_temp.assert(pg_temp.plan(:'org_s') = 'free', 'carência vencida derruba o plano');
select pg_temp.assert(pg_temp.pay('e5', 'PAYMENT_RECEIVED', '2026-02-12 10:00:00', 'paid', 'pay_2', 'sub_1', 1990, :'hoje'::date - 7) = 'paid', 'pagar devolve o plano');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'family', 'pagar devolve o plano');
-- Sem nenhum aviso do gateway, o período vencido há mais de 7 dias também encerra.
update public.subscriptions set current_period_end = now() - interval '9 days' where gateway_subscription_id = 'sub_1';
select pg_temp.assert(pg_temp.plan(:'org_s') = 'free', 'período vencido sem renovação encerra');
update public.subscriptions set current_period_end = now() + interval '20 days' where gateway_subscription_id = 'sub_1';

-- Estorno do pagamento mais novo retira o plano na hora; o de um pagamento antigo não.
select pg_temp.assert(pg_temp.pay('e6', 'PAYMENT_REFUNDED', '2026-02-13 10:00:00', 'reversed', 'pay_2', 'sub_1', 1990, :'hoje'::date - 7) = 'recorded', 'estorno antigo só registra');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'family', 'estorno antigo só registra');
select pg_temp.assert(pg_temp.pay('e7', 'PAYMENT_CHARGEBACK_REQUESTED', '2026-02-14 10:00:00', 'reversed', 'pay_1', 'sub_1', 1990, :'hoje') = 'reversed', 'contestação retira o plano');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'free', 'contestação retira o plano');
select pg_temp.assert(pg_temp.pay('e8', 'PAYMENT_RECEIVED', '2026-02-20 10:00:00', 'paid', 'pay_1', 'sub_1', 1990, :'hoje') = 'paid', 'contestação vencida devolve o plano');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'family', 'contestação vencida devolve o plano');

-- Troca de plano: a antiga fica para cancelar e não manda mais no plano.
insert into public.gateway_checkouts(gateway_subscription_id, gateway_customer_id, org_id, plan_id, billing_cycle, amount_cents)
 values ('sub_2', 'cus_1', :'org_s', :'fleet', 'yearly', 99900);
select pg_temp.assert(pg_temp.pay('e9', 'PAYMENT_CONFIRMED', '2026-03-01 10:00:00', 'paid', 'pay_3', 'sub_2', 99900, :'hoje') = 'paid', 'troca paga muda o plano');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'fleet', 'troca paga muda o plano');
select pg_temp.assert((select state from public.gateway_checkouts where gateway_subscription_id = 'sub_1') = 'superseded', 'a antiga espera cancelamento');
select pg_temp.assert(pg_temp.pay('e10', 'PAYMENT_OVERDUE', '2026-03-02 10:00:00', 'overdue', 'pay_4', 'sub_1', 1990, :'hoje') = 'replaced_subscription', 'evento da assinatura trocada é ignorado');
select pg_temp.assert((select status from public.subscriptions where org_id = :'org_s' and status <> 'canceled') = 'active', 'evento da assinatura trocada é ignorado');
select pg_temp.assert(pg_temp.pay('e11', 'PAYMENT_RECEIVED', '2026-03-03 10:00:00', 'paid', 'pay_4', 'sub_1', 1990, :'hoje') = 'replaced_subscription', 'pagamento na antiga vira pendência de devolução');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'fleet' and (select count(*) from public.subscription_events where org_id = :'org_s' and event = 'paid_after_cancel') = 1, 'pagamento na antiga vira pendência de devolução');

-- Cancelar: o banco recusa enquanto o gateway não confirmou.
select pg_temp.assert(public.plan_change_error(:'org_s', 'free') is null, 'mudança permitida');
select pg_temp.assert(pg_temp.plan(:'org_s') = 'fleet', 'consulta não muda nada');
select pg_temp.expect_error(format($q$select public.change_plan_without_billing(%L, 'free', array['sub_2'], null)$q$, :'org_s'), 'GATEWAY_BILLING_ACTIVE');
select public.change_plan_without_billing(:'org_s', 'free', array['sub_1','sub_2'], null);
select pg_temp.assert(pg_temp.plan(:'org_s') = 'free' and (select gateway_subscription_id is null from public.subscriptions where org_id = :'org_s' and status = 'active'), 'cancelado nos dois lados');

-- Falha no meio desfaz tudo, inclusive o registro do evento: o reenvio processa do zero.
insert into public.gateway_checkouts(gateway_subscription_id, gateway_customer_id, org_id, plan_id, billing_cycle, amount_cents)
 values ('sub_3', 'cus_1', :'org_s', :'fam', 'monthly', 1990);
select pg_temp.expect_error(format($q$select public.apply_gateway_payment('e12', 'X', null, 'paid', '{}'::jsonb, 'pay_9', 'sub_3', null, 'received', null, %L)$q$, :'hoje'), 'null value');
select pg_temp.assert(not exists (select 1 from public.payment_webhook_events where event_id = 'e12'), 'falha não deixa o evento gravado');
select pg_temp.assert(pg_temp.pay('e12', 'X', null, 'paid', 'pay_9', 'sub_3', 1990, :'hoje') = 'paid', 'reenvio funciona');

-- Nada disso é acessível ao usuário.
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000c0002', 'aal2');
select pg_temp.expect_error($q$select public.apply_gateway_payment('z', 'X', null, 'paid', '{}'::jsonb)$q$, 'permission denied');
select pg_temp.expect_error(format($q$select public.change_plan_without_billing(%L, 'fleet', '{}', null)$q$, :'org_s'), 'permission denied');
select pg_temp.expect_error($q$select * from public.gateway_checkouts$q$, 'permission denied');
reset role;
select pg_temp.login('', '');
\echo '  ✓ segurança: duas etapas no RLS, equipe, assinaturas, carência, estorno, troca e cancelamento'
