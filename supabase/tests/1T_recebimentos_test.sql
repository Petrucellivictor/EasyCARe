-- Recebimentos da OS (migration 20270102000700).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000f40' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
create or replace function pg_temp.pay(p_so uuid, p_cents int, p_date date default null, p_key uuid default null, p_method text default 'pix') returns uuid
language sql as $$ select public.add_order_payment(p_so, p_cents, p_method, coalesce(p_date, (now() at time zone 'America/Sao_Paulo')::date), coalesce(p_key, gen_random_uuid())) $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role; select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
  (pg_temp.uid('01'), 'dona@caixa.local', '{"full_name":"Dona"}'), (pg_temp.uid('02'), 'outra@caixa.local', '{"full_name":"Outra"}'),
  (pg_temp.uid('03'), 'mecanico@caixa.local', '{"full_name":"Mecânico"}'), (pg_temp.uid('04'), 'balcao@caixa.local', '{"full_name":"Balcão"}');
insert into public.workshops(name, status, created_by) values ('Caixa A', 'approved', pg_temp.uid('01')) returning id as wa \gset
insert into public.workshops(name, status, created_by) values ('Caixa B', 'approved', pg_temp.uid('02')) returning id as wb \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'wa', pg_temp.uid('01'), 'owner'), (:'wb', pg_temp.uid('02'), 'owner'),
  (:'wa', pg_temp.uid('03'), 'mechanic'), (:'wa', pg_temp.uid('04'), 'attendant') on conflict do nothing;

select pg_temp.login('01'); set role authenticated;
select public.register_walk_in(:'wa', null, 'Cliente Caixa', '(11) 90000-0000', null, '{"vehicle_type":"car","make_name":"Fiat","model_name":"Uno","plate":"CXA1A23","current_km":"1000"}') as carro \gset
select public.open_service_order(:'wa', :'carro', null, 1000, 'Freio') as os \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, quantity) values (:'os', 'part', 'Pastilha', 10000, 2) returning id as i1 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os', 'labor', 'Polimento', 99900) returning id as i2 \gset
update public.service_orders set discount_cents = 5000 where id = :'os';

select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100)$q$, :'os'), 'PAYMENT_NOTHING_APPROVED');
select public.quote_fingerprint(:'os') as fp \gset
select public.record_quote_answer(:'os', array[:'i1']::uuid[], 'approved_partial', :'fp', 'Aprovou por telefone');

-- Sinal antes do serviço pronto: vale até o total aprovado com desconto (R$ 150)
select pg_temp.pay(:'os', 5000, null, '00000000-0000-4000-8000-0000000f4099') as p1 \gset
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 5000, null, '00000000-0000-4000-8000-0000000f4099')$q$, :'os'), 'PAYMENT_REPEATED');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 10001)$q$, :'os'), 'PAYMENT_OVER_BALANCE');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 0)$q$, :'os'), 'PAYMENT_AMOUNT');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100, current_date + 2)$q$, :'os'), 'PAYMENT_DATE');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100, current_date - 60)$q$, :'os'), 'PAYMENT_DATE');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100, null, null, 'cheque')$q$, :'os'), 'check constraint');
select pg_temp.assert(not exists (select 1 from public.workshop_receivables(:'wa')), 'em andamento ainda não está a receber');
select pg_temp.expect_error($q$update public.service_order_payments set amount_cents = 1$q$, 'permission denied');
select pg_temp.expect_error($q$delete from public.service_order_payments$q$, 'permission denied');
select pg_temp.expect_error(format($q$select public.service_order_total(%L)$q$, :'os'), 'permission denied');

update public.service_orders set status = 'diagnosing' where id = :'os';
update public.service_orders set status = 'in_service' where id = :'os';
update public.service_orders set status = 'completed' where id = :'os';
select pg_temp.assert((select total_cents = 15000 and paid_cents = 5000 and balance_cents = 10000 and customer_name = 'Cliente Caixa' from public.workshop_receivables(:'wa') where id = :'os'), 'saldo da OS pronta');

-- Mecânico não vê nem registra; atendente registra e não anula
reset role; select pg_temp.login('03'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.service_order_payments), 'mecânico não lê recebimentos');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100)$q$, :'os'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select * from public.workshop_receivables(%L)$q$, :'wa'), 'FORBIDDEN');
reset role; select pg_temp.login('04'); set role authenticated;
select pg_temp.pay(:'os', 10000, null, null, 'cash') as p2 \gset
select pg_temp.assert(not exists (select 1 from public.workshop_receivables(:'wa')), 'OS quitada sai da lista');
select pg_temp.expect_error(format($q$select public.void_order_payment(%L, 'wrong_amount')$q$, :'p2'), 'FORBIDDEN');
reset role; select pg_temp.login('02'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.service_order_payments), 'outra oficina não lê');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100)$q$, :'os'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.void_order_payment(%L, 'wrong_amount')$q$, :'p2'), 'FORBIDDEN');

-- Anular guarda tudo e reabre o saldo
reset role; select pg_temp.login('01'); set role authenticated;
select pg_temp.expect_error(format($q$select public.void_order_payment(%L, null)$q$, :'p2'), 'PAYMENT_VOID_REASON');
select public.void_order_payment(:'p2', 'wrong_method');
select pg_temp.expect_error(format($q$select public.void_order_payment(%L, 'duplicate')$q$, :'p2'), 'PAYMENT_ALREADY_VOIDED');
select pg_temp.assert((select amount_cents = 10000 and voided_by = pg_temp.uid('01') and void_reason is not null from public.service_order_payments where id = :'p2'), 'anulado continua registrado');
select pg_temp.assert((select balance_cents = 10000 from public.workshop_receivables(:'wa') where id = :'os'), 'saldo volta depois de anular');
select public.deliver_service_order(:'os', 1010, '{}', array['Pastilha']) is not null as entregue \gset
select pg_temp.pay(:'os', 4000) as p3 \gset
select pg_temp.assert((select balance_cents = 6000 from public.workshop_receivables(:'wa') where id = :'os'), 'entregue continua a receber e aceita pagamento');

-- Devolução: só gerência, até o que foi pago; não reabre o saldo e segura a anulação do que foi devolvido
select pg_temp.expect_error(format($q$select public.add_order_payment(%L, 9001, 'pix', current_date - 1, gen_random_uuid(), 'refund')$q$, :'os'), 'REFUND_OVER_PAID');
reset role; select pg_temp.login('04'); set role authenticated;
select pg_temp.expect_error(format($q$select public.add_order_payment(%L, 100, 'pix', current_date - 1, gen_random_uuid(), 'refund')$q$, :'os'), 'FORBIDDEN');
reset role; select pg_temp.login('01'); set role authenticated;
select public.add_order_payment(:'os', 7000, 'pix', current_date - 1, gen_random_uuid(), 'refund') as r1 \gset
select pg_temp.assert((select balance_cents = 6000 from public.workshop_receivables(:'wa') where id = :'os'), 'devolver não reabre o saldo');
select pg_temp.expect_error(format($q$select public.void_order_payment(%L, 'duplicate')$q$, :'p1'), 'PAYMENT_HAS_REFUND');
-- pago 90, devolvido 70, total 150: cabem mais 130
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 13001)$q$, :'os'), 'PAYMENT_OVER_BALANCE');
select pg_temp.pay(:'os', 13000) as p4 \gset
select pg_temp.assert(not exists (select 1 from public.workshop_receivables(:'wa') where id = :'os'), 'pago de novo depois da devolução');
select public.void_order_payment(:'p4', 'duplicate');
select public.void_order_payment(:'r1', 'wrong_amount');
-- Cliente do app retira o acesso: a dívida fica, o veículo some
reset role;
update public.vehicle_access_grants set revoked_at = now() where vehicle_id = :'carro';
select pg_temp.login('01'); set role authenticated;
select pg_temp.assert((select balance_cents = 6000 and plate is null and make_name is null from public.workshop_receivables(:'wa') where id = :'os'), 'sem acesso, a lista não mostra o veículo');
select public.register_walk_in(:'wa', null, 'Outro Cliente', null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol","plate":"CXA9Z99","current_km":"1000"}') as carro2 \gset
select public.open_service_order(:'wa', :'carro2', null, 1000, 'Óleo') as os2 \gset
select pg_temp.expect_error(format($q$update public.service_orders set payment_tracked = false where id = %L$q$, :'os2'), 'SO_IMMUTABLE');

-- OS antiga, sem controle: só aparece depois do primeiro registro
reset role; select pg_temp.login('');
alter table public.service_orders disable trigger user;
update public.service_orders set payment_tracked = false where id = :'os';
alter table public.service_orders enable trigger user;
select pg_temp.assert((select count(*) = 4 from public.audit_logs where entity_type = 'service_order_payments' and entity_id in (:'p1', :'p2', :'p3')), 'auditoria: 3 registros e 1 anulação');
select pg_temp.login('01'); set role authenticated;
select pg_temp.assert(exists (select 1 from public.workshop_receivables(:'wa')), 'OS antiga com registro aparece');
select public.void_order_payment(:'p1', 'duplicate'); select public.void_order_payment(:'p3', 'duplicate');
select pg_temp.assert(not exists (select 1 from public.workshop_receivables(:'wa')), 'OS antiga sem registro não é dada como em aberto');
reset role; select pg_temp.login(''); set role anon;
select pg_temp.expect_error($q$select * from public.service_order_payments$q$, 'permission denied');
select pg_temp.expect_error(format($q$select pg_temp.pay(%L, 100)$q$, :'os'), 'permission denied');
reset role;
