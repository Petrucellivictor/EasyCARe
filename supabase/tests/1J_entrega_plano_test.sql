-- Entrega da OS e plano de manutenção (migration 20261231000500).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-00000000e' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('001'), 'dono@entrega.local', '{"full_name":"Dono"}'), (pg_temp.uid('002'), 'oficina@entrega.local', '{"full_name":"Oficina"}'),
 (pg_temp.uid('003'), 'rival@entrega.local', '{"full_name":"Rival"}');
select id as org from public.organizations where owner_id = pg_temp.uid('001') \gset
select id as oil from public.maintenance_catalog where code = 'engine_oil' \gset
select id as pads from public.maintenance_catalog where code = 'brake_pads' \gset
select id as tires from public.maintenance_catalog where code = 'tire_replacement' \gset
set role authenticated;
select pg_temp.login('001');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km) values (:'org', auth.uid(), 'car', 'Marca', 'Modelo', 30000) returning id as v \gset
select pg_temp.login('002');
select public.create_workshop('Oficina Entrega', null, null, null, null, null, null, null, 'Recife', 'PE', null, null, '{}', '{car}') as ws \gset
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'ws', 'Freios', 60) returning id as svc \gset
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'ws', 'Não pedido', 60) returning id as other \gset
reset role;
select pg_temp.login('');
update public.workshops set status = 'approved' where id = :'ws';
set role authenticated;
select pg_temp.login('001');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (:'v', :'org', :'ws', auth.uid(), now() + interval '2 days', array[:'svc']::uuid[]) returning id as ap \gset
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v', :'ws', 'basic', auth.uid());
select pg_temp.login('002');
update public.appointments set status = 'confirmed' where id = :'ap';
select public.open_service_order(:'ws', :'v', :'ap', 30000, null) as so \gset

-- o item só pode citar um serviço que o cliente pediu
select pg_temp.expect_error(format($q$insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id) values (%L, 'labor', 'x', 100, %L)$q$, :'so', :'other'), 'REQUESTED_SERVICE_INVALID');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, catalog_id) values (:'so', 'labor', 'Óleo', 10000, :'oil') returning id as i1 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, catalog_id, requested_service_id) values (:'so', 'labor', 'Pastilhas', 20000, :'pads', :'svc') returning id as i2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, catalog_id) values (:'so', 'part', 'Óleo premium', 30000, :'oil');
update public.service_orders set status = 'awaiting_approval' where id = :'so';
select pg_temp.login('001');
-- dúvida não decide nada; depois vem a aprovação parcial
select public.decide_quote(:'so', '{}', 'clarification_requested', public.quote_fingerprint(:'so'), 'Qual marca?');
select pg_temp.assert((select count(*) from public.service_order_items where service_order_id = :'so' and approval_status = 'pending') = 3, 'dúvida mantém os itens pendentes');
select public.decide_quote(:'so', array[:'i1']::uuid[], 'approved_partial', public.quote_fingerprint(:'so'));
select pg_temp.login('002');
select pg_temp.expect_error(format($q$update public.service_order_items set requested_service_id = null where id = %L$q$, :'i2'), 'ITEM_LOCKED');
update public.service_orders set status = 'in_service' where id = :'so';
update public.service_orders set status = 'completed' where id = :'so';

select pg_temp.login('003');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30010)', :'so'), 'FORBIDDEN');
select pg_temp.login('002');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30010, array[%L]::uuid[])', :'so', :'pads'), 'PLAN_ITEM_NOT_APPROVED');
select pg_temp.assert((select status from public.service_orders where id = :'so') = 'completed', 'entrega recusada não muda a OS');
-- óleo tem uma linha aprovada e outra recusada: vale a aprovada; pneus foi marcado à parte
select public.deliver_service_order(:'so', 30010, array[:'oil', :'tires']::uuid[]) as rec \gset
reset role;
select pg_temp.assert((select array_agg(catalog_id order by catalog_id) from public.maintenance_record_items where record_id = :'rec')
  = (select array_agg(x order by x) from unnest(array[:'oil', :'tires']::uuid[]) x), 'só o aprovado e o marcado entram no histórico');
select pg_temp.assert((select total_cost_cents from public.maintenance_records where id = :'rec') = 10000, 'recusado não entra no valor');
set role anon;
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30010)', :'so'), 'permission denied');
reset role;
select pg_temp.login('');
-- ===== Serviço pedido, vínculo visto pelo cliente e confirmação =====
-- Três OS: A recusa o serviço sem vínculo na linha; B aprova outra linha do mesmo serviço; C não orça o que foi pedido.
create or replace function pg_temp.new_so(p_v uuid, p_org uuid, p_ws uuid, p_svc uuid, p_cat uuid) returns uuid language plpgsql as $$
declare v_ap uuid; v_so uuid;
begin
  perform pg_temp.login('001');
  insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids, catalog_ids)
  values (p_v, p_org, p_ws, auth.uid(), now() + interval '3 days', array[p_svc], array[p_cat]) returning id into v_ap;
  perform pg_temp.login('002');
  update public.appointments set status = 'confirmed' where id = v_ap;
  v_so := public.open_service_order(p_ws, p_v, v_ap, 30010, null);
  return v_so;
end $$;
create or replace function pg_temp.finish(p_so uuid) returns void language plpgsql as $$
begin
  perform pg_temp.login('002');
  update public.service_orders set status = 'in_service' where id = p_so;
  update public.service_orders set status = 'completed' where id = p_so;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
update public.workshop_services set catalog_id = :'pads' where id = :'svc';
set role authenticated;

select pg_temp.new_so(:'v', :'org', :'ws', :'svc', :'pads') as sa \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'sa', 'labor', 'Lavagem', 5000) returning id as ok \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id) values (:'sa', 'labor', 'Freios', 20000, :'svc');
update public.service_orders set status = 'awaiting_approval' where id = :'sa';
-- o cliente aprova o vínculo que viu
select public.quote_fingerprint(:'sa') as seen \gset
update public.service_order_items set catalog_id = :'tires' where id = :'ok';
select pg_temp.login('001');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, array[%L]::uuid[], 'approved_partial', %L)$q$, :'sa', :'ok', :'seen'), 'QUOTE_CHANGED');
select public.decide_quote(:'sa', array[:'ok']::uuid[], 'approved_partial', public.service_order_view(:'sa') ->> 'quote');
select pg_temp.assert((select items -> 0 ->> 'catalog_id' = :'tires' from public.quote_approvals where service_order_id = :'sa'), 'a decisão guarda o item do plano');
select pg_temp.finish(:'sa');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30020, array[%L]::uuid[])', :'sa', :'pads'), 'PLAN_ITEM_NOT_APPROVED');
-- recusado já foi decidido pelo cliente: não pede confirmação
select public.deliver_service_order(:'sa', 30020) as ra \gset

select pg_temp.new_so(:'v', :'org', :'ws', :'svc', :'pads') as sb \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id) values (:'sb', 'labor', 'Freios', 20000, :'svc') returning id as ok \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id) values (:'sb', 'part', 'Disco', 40000, :'svc');
update public.service_orders set status = 'awaiting_approval' where id = :'sb';
select pg_temp.login('001');
select public.decide_quote(:'sb', array[:'ok']::uuid[], 'approved_partial', public.quote_fingerprint(:'sb'));
select pg_temp.finish(:'sb');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30030)', :'sb'), 'UNLINKED_REQUESTS');
-- a linha aprovada não diz ao cliente que conta como pastilhas: não libera o item recusado na outra
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30030, array[%L]::uuid[])', :'sb', :'pads'), 'PLAN_ITEM_NOT_APPROVED');
select public.deliver_service_order(:'sb', 30030, '{}', array['s:' || :'svc']) as rb \gset

select pg_temp.new_so(:'v', :'org', :'ws', :'svc', :'oil') as sc \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'sc', 'labor', 'Lavagem', 5000) returning id as ok \gset
update public.service_orders set status = 'awaiting_approval' where id = :'sc';
select pg_temp.login('001');
select public.decide_quote(:'sc', array[:'ok']::uuid[], 'approved_all', public.quote_fingerprint(:'sc'));
select pg_temp.finish(:'sc');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30040)', :'sc'), 'UNLINKED_REQUESTS');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30040, ''{}'', array[%L])', :'sc', 's:' || :'svc'), 'UNLINKED_REQUESTS');
select pg_temp.expect_error(format('select public.so_unlinked_requests(%L, null)', :'sc'), 'permission denied');
select public.deliver_service_order(:'sc', 30040, '{}', array['s:' || :'svc', 'c:' || :'oil']) as rc \gset
reset role;
select pg_temp.assert((select array_agg(catalog_id) from public.maintenance_record_items where record_id = :'ra') = array[:'tires']::uuid[], 'recusado fora do histórico');
select pg_temp.assert((select count(*) from public.maintenance_record_items where record_id = :'rb') = 0, 'linha aprovada sem item do plano não cobre a recusada');
select pg_temp.assert((select count(*) = 1 and bool_and(entity_id = :'sc' and org_id = :'org' and actor_id = pg_temp.uid('002') and metadata -> 'requests' = to_jsonb(array['c:' || :'oil', 's:' || :'svc']))
                        from public.audit_logs where action = 'service_order.unlinked_confirmed' and org_id = :'org' and entity_id <> :'sb'), 'confirmação auditada só quando houve pedido sem vínculo');
select pg_temp.login('');
\echo '  ✓ entrega da OS: aprovado marca o plano, recusado nunca, e só serviço pedido vira vínculo'
