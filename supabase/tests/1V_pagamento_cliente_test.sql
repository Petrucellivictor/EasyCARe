-- Pagamento visível ao cliente (migration 20270102000900).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000f60' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role; select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
  (pg_temp.uid('01'), 'dona@paga.local', '{"full_name":"Dona"}'), (pg_temp.uid('02'), 'cliente@paga.local', '{"full_name":"Cliente"}'), (pg_temp.uid('03'), 'estranho@paga.local', '{"full_name":"Estranho"}');
insert into public.workshops(name, status, created_by) values ('Paga', 'approved', pg_temp.uid('01')) returning id as w \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'w', pg_temp.uid('01'), 'owner') on conflict do nothing;
select pg_temp.login('01'); set role authenticated;
select public.register_walk_in(:'w', null, 'Cliente Paga', null, null, '{"vehicle_type":"car","make_name":"Fiat","model_name":"Uno","plate":"PAG1A23","current_km":"1000"}') as carro \gset
select public.open_service_order(:'w', :'carro', null, 1000, 'Freio') as os \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os', 'labor', 'Freio', 30000) returning id as i1 \gset
select public.create_order_link(:'os', repeat('1f', 32)) is not null as ok \gset
select public.quote_fingerprint(:'os') as fp \gset
select public.record_quote_answer(:'os', array[:'i1']::uuid[], 'approved_all', :'fp', 'Aprovou por telefone');
select pg_temp.assert(public.order_by_link(repeat('1f', 32)) -> 'payment' = 'null'::jsonb, 'sem registro, o link não fala de pagamento');
select public.add_order_payment(:'os', 10000, 'pix', (now() at time zone 'America/Sao_Paulo')::date, gen_random_uuid()) as p1 \gset
select public.add_order_payment(:'os', 5000, 'cash', (now() at time zone 'America/Sao_Paulo')::date, gen_random_uuid()) as p2 \gset
select public.void_order_payment(:'p2', 'duplicate');

reset role; select pg_temp.login(''); set role anon;
select pg_temp.assert((select (j ->> 'total_cents')::int = 30000 and jsonb_array_length(j -> 'entries') = 1 and j #>> '{entries,0,amount_cents}' = '10000' from (select public.order_by_link(repeat('1f', 32)) -> 'payment' as j) x), 'link mostra total aprovado e o pago, sem o anulado');
select pg_temp.assert((select array_agg(k order by k) = array['amount_cents','kind','method','paid_on'] from jsonb_object_keys(public.order_by_link(repeat('1f', 32)) #> '{payment,entries,0}') k), 'só os campos previstos');
select pg_temp.expect_error(format($q$select public.my_order_payments(%L)$q$, :'os'), 'permission denied');
select pg_temp.expect_error(format($q$select public.order_payment_summary(%L)$q$, :'os'), 'permission denied');

-- O veículo passa para a conta do cliente: ele vê, os outros não
reset role;
select org_id as org from public.organization_members where user_id = pg_temp.uid('02') limit 1 \gset
update public.vehicles set org_id = :'org' where id = :'carro';
select pg_temp.login('02'); set role authenticated;
select pg_temp.assert(public.my_order_payments(:'os') #>> '{entries,0,method}' = 'pix', 'cliente vê pela conta');
select pg_temp.assert((select count(*) = 1 from public.my_payments_export(array[:'carro']::uuid[])), 'cliente leva o resumo na cópia dos dados');
reset role;
insert into auth.mfa_factors(user_id, status) values (pg_temp.uid('02'), 'verified');
set role authenticated;
select set_config('request.jwt.claim.aal', 'aal1', false);
select pg_temp.assert(public.my_order_payments(:'os') is null and not exists (select 1 from public.my_payments_export(array[:'carro']::uuid[])), 'sem o código das duas etapas, não vê');
select set_config('request.jwt.claim.aal', 'aal2', false);
select pg_temp.assert(public.my_order_payments(:'os') is not null, 'com o código, vê');
select pg_temp.assert(not exists (select 1 from public.service_order_payments), 'cliente não lê a tabela');
select pg_temp.expect_error(format($q$select public.order_payment_summary(%L)$q$, :'os'), 'permission denied');
reset role; select pg_temp.login('03'); set role authenticated;
select pg_temp.assert(public.my_order_payments(:'os') is null, 'estranho não vê');
reset role;

-- Link vencido ou encerrado não fala de pagamento; veículo em outra conta sai da vista do dono anterior
update public.service_order_links set expires_at = now() - interval '1 minute' where service_order_id = :'os';
set role anon;
select pg_temp.assert(not public.order_by_link(repeat('1f', 32)) ? 'payment', 'vencido');
reset role;
update public.service_order_links set expires_at = now() + interval '1 day', revoked_at = now() where service_order_id = :'os';
set role anon;
select pg_temp.assert(not public.order_by_link(repeat('1f', 32)) ? 'payment', 'encerrado');
reset role;
select org_id as org3 from public.organization_members where user_id = pg_temp.uid('03') limit 1 \gset
update public.vehicles set org_id = :'org3' where id = :'carro';
select pg_temp.login('02'); set role authenticated;
select pg_temp.assert(public.my_order_payments(:'os') is null and not exists (select 1 from public.my_payments_export(array[:'carro']::uuid[])), 'dono anterior não vê');
reset role;
