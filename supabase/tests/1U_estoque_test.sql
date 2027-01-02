-- Estoque de peças (migration 20270102000800).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000f50' || p_n)::uuid $$;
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
  (pg_temp.uid('01'), 'dona@estoque.local', '{"full_name":"Dona"}'), (pg_temp.uid('02'), 'outra@estoque.local', '{"full_name":"Outra"}'), (pg_temp.uid('03'), 'mecanico@estoque.local', '{"full_name":"Mecânico"}');
insert into public.workshops(name, status, created_by) values ('Estoque A', 'approved', pg_temp.uid('01')) returning id as wa \gset
insert into public.workshops(name, status, created_by) values ('Estoque B', 'approved', pg_temp.uid('02')) returning id as wb \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'wa', pg_temp.uid('01'), 'owner'), (:'wb', pg_temp.uid('02'), 'owner'), (:'wa', pg_temp.uid('03'), 'mechanic') on conflict do nothing;

select pg_temp.login('02'); set role authenticated;
insert into public.workshop_parts(workshop_id, name) values (:'wb', 'Peça da B') returning id as pb \gset
reset role; select pg_temp.login('01'); set role authenticated;
insert into public.workshop_parts(workshop_id, name, brand, price_cents, min_quantity) values (:'wa', 'Filtro de óleo', 'Marca X', 4500, 2) returning id as p1 \gset
select pg_temp.expect_error(format($q$insert into public.workshop_parts(workshop_id, name, quantity) values (%L, 'Fraude', 99)$q$, :'wa'), 'permission denied');
select pg_temp.expect_error(format($q$update public.workshop_parts set quantity = 99 where id = %L$q$, :'p1'), 'permission denied');
select pg_temp.expect_error(format($q$insert into public.workshop_parts(workshop_id, name) values (%L, 'Invasão')$q$, :'wb'), 'row-level');
select pg_temp.assert(not exists (select 1 from public.workshop_parts where id = :'pb'), 'não vê peça de outra oficina');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'in', 1, gen_random_uuid())$q$, :'pb'), 'FORBIDDEN');

-- Movimentar
select pg_temp.assert(public.move_part(:'p1', 'in', 5, '00000000-0000-4000-8000-0000000f5099') = 5, 'entrada soma');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'in', 5, '00000000-0000-4000-8000-0000000f5099')$q$, :'p1'), 'PART_MOVE_REPEATED');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'out', 6, gen_random_uuid())$q$, :'p1'), 'PART_NOT_ENOUGH');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'in', 0, gen_random_uuid())$q$, :'p1'), 'PART_QUANTITY');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'order', 1, gen_random_uuid())$q$, :'p1'), 'PART_MOVE_KIND');
select pg_temp.assert(public.move_part(:'p1', 'out', 1, gen_random_uuid()) = 4 and public.move_part(:'p1', 'count', 3, gen_random_uuid()) = 3, 'saída e contagem');
select pg_temp.assert((select sum(delta) = 3 from public.workshop_part_moves where part_id = :'p1'), 'saldo é a soma das movimentações');
select pg_temp.expect_error($q$update public.workshop_part_moves set delta = 1$q$, 'permission denied');
select pg_temp.expect_error($q$delete from public.workshop_part_moves$q$, 'permission denied');
select pg_temp.expect_error($q$delete from public.workshop_parts$q$, 'permission denied');

-- Mecânico consulta, não movimenta
reset role; select pg_temp.login('03'); set role authenticated;
select pg_temp.assert((select quantity = 3 and not low from public.workshop_parts_list(:'wa') where id = :'p1'), 'mecânico consulta');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'in', 1, gen_random_uuid())$q$, :'p1'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select * from public.workshop_parts_list(%L)$q$, :'wb'), 'FORBIDDEN');

-- OS: separada ao aprovar, baixada uma vez na entrega
reset role; select pg_temp.login('01'); set role authenticated;
select public.register_walk_in(:'wa', null, 'Cliente Estoque', null, null, '{"vehicle_type":"car","make_name":"Fiat","model_name":"Uno","plate":"EST1A23","current_km":"1000"}') as carro \gset
select public.open_service_order(:'wa', :'carro', null, 1000, 'Óleo') as os \gset
select pg_temp.expect_error(format($q$insert into public.service_order_items(service_order_id, kind, description, part_id) values (%L, 'part', 'X', %L)$q$, :'os', :'pb'), 'PART_OF_OTHER_WORKSHOP');
select pg_temp.expect_error(format($q$insert into public.service_order_items(service_order_id, kind, description, part_id) values (%L, 'labor', 'X', %L)$q$, :'os', :'p1'), 'PART_OF_OTHER_WORKSHOP');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, quantity, part_id) values (:'os', 'part', 'Filtro de óleo', 4500, 2, :'p1') returning id as i1 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, quantity, part_id) values (:'os', 'part', 'Filtro reserva', 4500, 1, :'p1') returning id as i2 \gset
select pg_temp.assert((select free = 3 from public.workshop_parts_list(:'wa') where id = :'p1'), 'pendente não separa');
select public.quote_fingerprint(:'os') as fp \gset
select public.record_quote_answer(:'os', array[:'i1']::uuid[], 'approved_partial', :'fp', 'Aprovou por telefone');
select pg_temp.assert((select quantity = 3 and reserved = 2 and free = 1 and low from public.workshop_parts_list(:'wa', 'FILTRO') where id = :'p1'), 'aprovada fica separada e avisa para repor');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'count', 1, gen_random_uuid(), 3)$q$, :'p1'), 'PART_INSTALLED');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'in', 1, gen_random_uuid(), 1)$q$, :'p1'), 'PART_INSTALLED');
select pg_temp.expect_error(format($q$select public.move_part(%L, 'count', 1, gen_random_uuid())$q$, :'p1'), 'PART_RESERVED_CHANGED');
select pg_temp.assert(public.move_part(:'p1', 'count', 1, gen_random_uuid(), 2) = 3, 'contagem soma a peça já instalada, que só sai na entrega');
update public.workshop_parts set is_active = false where id = :'p1';
select pg_temp.expect_error(format($q$insert into public.service_order_items(service_order_id, kind, description, part_id) values (%L, 'part', 'X', %L)$q$, :'os', :'p1'), 'PART_OF_OTHER_WORKSHOP');
update public.workshop_parts set is_active = true where id = :'p1';
update public.service_orders set status = 'diagnosing' where id = :'os';
update public.service_orders set status = 'in_service' where id = :'os';
update public.service_orders set status = 'completed' where id = :'os';
select pg_temp.assert((select quantity = 3 from public.workshop_parts where id = :'p1'), 'só sai na entrega');
select public.deliver_service_order(:'os', 1010, '{}', array['Filtro de óleo']) is not null as ok \gset
select pg_temp.assert((select quantity = 1 and reserved = 0 from public.workshop_parts_list(:'wa') where id = :'p1'), 'entrega baixa a aprovada e libera a separação');
select pg_temp.assert((select count(*) = 1 and min(delta) = -2 and min(balance) = 1 from public.workshop_part_moves where service_order_id = :'os'), 'uma baixa só, com o saldo depois dela');

-- Contagem errada não segura a entrega: o saldo fica negativo e avisa
select public.open_service_order(:'wa', :'carro', null, 1010, 'Óleo') as os2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, quantity, part_id) values (:'os2', 'part', 'Filtro de óleo', 4500, 3, :'p1') returning id as i3 \gset
select public.quote_fingerprint(:'os2') as fp \gset
select public.record_quote_answer(:'os2', array[:'i3']::uuid[], 'approved_all', :'fp', 'Aprovou por telefone');
update public.service_orders set status = 'diagnosing' where id = :'os2';
update public.service_orders set status = 'in_service' where id = :'os2';
update public.service_orders set status = 'completed' where id = :'os2';
select public.deliver_service_order(:'os2', 1020, '{}', array['Filtro de óleo']) is not null as ok \gset
select pg_temp.assert((select quantity = -2 and low from public.workshop_parts_list(:'wa') where id = :'p1'), 'saldo negativo aparece para repor');
reset role;
select pg_temp.assert((select count(*) = 3 from public.audit_logs where entity_type = 'workshop_parts' and entity_id = :'p1'), 'auditoria do cadastro, sem repetir a movimentação');
select pg_temp.login(''); set role anon;
select pg_temp.expect_error($q$select * from public.workshop_parts$q$, 'permission denied');
reset role;
