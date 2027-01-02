-- Jet ski, lancha e elétricos (migrations 20270102000100 e 20270102000200).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000fe0' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;


reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values (pg_temp.uid('01'), 'dono@nautica.local', '{"full_name":"Dono"}'), (pg_temp.uid('02'), 'oficina@nautica.local', '{"full_name":"Oficina"}');
select id as org from public.organizations where owner_id = pg_temp.uid('01') \gset
select public.change_org_plan(:'org', 'fleet');
insert into public.workshops(name, status, created_by) values ('Náutica 1P', 'approved', pg_temp.uid('02')) returning id as ws \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'ws', pg_temp.uid('02'), 'owner') on conflict do nothing;

-- ===== 1. Cadastro pelo dono =====
select pg_temp.login('01'); set role authenticated;
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, hull_registration, created_by) values (:'org', 'jetski', 'Sea-Doo', 'GTI', 120, 'ABC-123456', auth.uid()) returning id as jet \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'boat', 'Focker', '242', 0, auth.uid()) returning id as lancha \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, fuel, plate, created_by) values (:'org', 'car', 'BYD', 'Dolphin', 1000, 'electric', 'NAU1T23', auth.uid()) returning id as ev \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, fuel, created_by) values (:'org', 'motorcycle', 'Honda', 'CG', 1000, 'flex', auth.uid()) returning id as moto \gset
select pg_temp.expect_error(format($q$update public.vehicles set plate = 'ABC1D23' where id = %L$q$, :'jet'), 'vehicles_identificacao_por_tipo');
select pg_temp.expect_error(format($q$update public.vehicles set hull_registration = 'XYZ-1' where id = %L$q$, :'ev'), 'vehicles_identificacao_por_tipo');
select pg_temp.expect_error(format($q$update public.vehicles set hull_registration = 'abc-1' where id = %L$q$, :'lancha'), 'hull_registration');
select pg_temp.expect_error(format($q$update public.vehicles set hull_registration = 'ABC-123456' where id = %L$q$, :'lancha'), 'uq_vehicles_org_hull');
update public.vehicles set hull_registration = 'LAN-9' where id = :'lancha';

-- ===== 2. Horas de motor =====
insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (:'jet', 150, auth.uid());
select pg_temp.assert((select current_km = 150 from public.vehicles where id = :'jet'), 'horas atualizadas');
select pg_temp.expect_error(format('insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 1500, auth.uid())', :'jet'), 'KM_IMPLAUSIBLE');
select pg_temp.expect_error(format('insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 149, auth.uid())', :'jet'), 'KM_DECREASE');
insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (:'ev', 5000, auth.uid());
select pg_temp.assert((select current_km = 5000 from public.vehicles where id = :'ev'), 'carro continua com a folga em km');
select pg_temp.expect_error(format($q$insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (%L, 'boat', 'X', 'Y', 100001, auth.uid())$q$, :'org'), 'HOURS_TOO_HIGH');
select public.correct_odometer(:'jet', 900, 'Horímetro lido errado');
select pg_temp.assert((select current_km = 900 from public.vehicles where id = :'jet'), 'correção com motivo passa da folga');
select public.correct_odometer(:'jet', 150, 'Voltando ao certo');

-- ===== 3. Troca de tipo =====
-- sem histórico pode: a pessoa só errou a escolha
update public.vehicles set vehicle_type = 'jetski' where id = :'lancha';
update public.vehicles set vehicle_type = 'other', hull_registration = null where id = :'lancha';
update public.vehicles set vehicle_type = 'boat' where id = :'lancha';
select pg_temp.expect_error(format($q$update public.vehicles set vehicle_type = 'car', hull_registration = null where id = %L$q$, :'jet'), 'USAGE_UNIT_LOCKED');
select pg_temp.expect_error(format($q$update public.vehicles set vehicle_type = 'boat', plate = null where id = %L$q$, :'ev'), 'USAGE_UNIT_LOCKED');
-- só a leitura inicial já trava: 1.000 km virariam 1.000 h
select pg_temp.expect_error(format($q$update public.vehicles set vehicle_type = 'jetski' where id = %L$q$, :'moto'), 'USAGE_UNIT_LOCKED');
update public.vehicles set vehicle_type = 'boat' where id = :'jet';
update public.vehicles set vehicle_type = 'jetski' where id = :'jet';

-- ===== 4. Recursos só em km =====
select pg_temp.expect_error(format($q$select public.enable_phone_gps(%L, 'v1')$q$, :'jet'), 'TELEMETRY_WATERCRAFT');
select pg_temp.expect_error(format($q$select public.create_telemetry_source(%L, 'tracker', 'R', 'ec_tel_nau', repeat('a', 64), 'v1')$q$, :'lancha'), 'TELEMETRY_WATERCRAFT');
select pg_temp.expect_error(format($q$insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state) values (%L, %L, auth.uid(), 'Jet ski à venda', 100, 'Santos', 'SP')$q$, :'jet', :'org'), 'LISTING_WATERCRAFT');
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (:'jet', :'org', 'vessel_registration', 'Título da embarcação', current_date + 60), (:'jet', :'org', 'dpem', 'Seguro DPEM', current_date + 60);

-- ===== 5. Oficina: entrada e saída em horas =====
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'jet', :'ws', 'history', auth.uid());
select pg_temp.login('02');
select pg_temp.expect_error(format('select public.open_service_order(%L, %L, null, 1500, null)', :'ws', :'jet'), 'KM_IMPLAUSIBLE_WORKSHOP');
select public.open_service_order(:'ws', :'jet', null, 155, 'Revisão') as so \gset
reset role; select pg_temp.login('');
set session_replication_role = replica;
update public.service_orders set status = 'completed' where id = :'so';
insert into public.service_order_items(service_order_id, kind, description, quantity, unit_price_cents, approval_status, approved_by, approved_at) values (:'so', 'labor', 'Revisão', 1, 10000, 'approved', pg_temp.uid('01'), now());
set session_replication_role = default;
select pg_temp.login('02'); set role authenticated;
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 1550, ''{}'', array[''Revisão''])', :'so'), 'KM_IMPLAUSIBLE_WORKSHOP');
select public.deliver_service_order(:'so', 156, '{}', array['Revisão']);
select pg_temp.login('01');
select pg_temp.assert((select current_km = 156 from public.vehicles where id = :'jet'), 'saída grava as horas');

-- ===== 6. Catálogo =====
reset role; select pg_temp.login('');
select pg_temp.assert((select string_agg(code, ' ' order by code collate "C") from public.maintenance_catalog where not 'boat' = any (coalesce(applies_to, '{boat}')) and system in ('hull','propulsion','cooling','engine')) = 'diesel_water_separator motorcycle_chain_kit radiator supercharger_inspection', 'fora da lancha');
select pg_temp.assert(not exists (select 1 from public.maintenance_catalog where system in ('brakes','suspension_steering','tires') and (applies_to is null or applies_to && '{jetski,boat}')), 'embarcação não tem freio, suspensão nem pneu');
select pg_temp.assert(not exists (select 1 from public.maintenance_catalog where system in ('hull','propulsion') and (applies_to is null or not applies_to <@ '{jetski,boat}')), 'casco e propulsão só em embarcação');
select pg_temp.assert((select bool_and(energy = 'combustion') and count(*) = 5 from public.maintenance_catalog where code in ('engine_oil','oil_filter','spark_plugs','fuel_filter','timing_belt')), 'óleo e velas são de motor a combustão');
select pg_temp.assert(not exists (select 1 from public.maintenance_intervals i join public.maintenance_catalog c on c.id = i.catalog_id where c.energy = 'traction_battery' or c.system in ('hull','propulsion')), 'nenhum intervalo inventado');

-- elétrico com óleo já registrado continua vendo o item; moto a combustão não ganha item de bateria de tração
select id as oleo from public.maintenance_catalog where code = 'engine_oil' \gset
select id as pastilha from public.maintenance_catalog where code = 'brake_pads' \gset
select id as tracao from public.maintenance_catalog where code = 'traction_battery_health' \gset
select pg_temp.login('01'); set role authenticated;
insert into public.maintenance_intervals(catalog_id, vehicle_id, km_interval, source_type, confidence, created_by) values (:'oleo', :'ev', 1000, 'user_defined', 'low', auth.uid()), (:'pastilha', :'ev', 1000, 'user_defined', 'low', auth.uid()), (:'tracao', :'ev', 1000, 'user_defined', 'low', auth.uid()), (:'tracao', :'moto', 1000, 'user_defined', 'low', auth.uid());
select pg_temp.assert((select array_agg(catalog_id) = array[:'oleo'::uuid] from public.catalog_in_use(array[:'ev'::uuid])), 'só o óleo está fora do tipo de energia do elétrico');
select pg_temp.assert((select array_agg(catalog_id) = array[:'tracao'::uuid] from public.catalog_in_use(array[:'moto'::uuid])), 'bateria de tração fora da moto a combustão');

-- ===== 7. Frota: horas não entram em custo por km =====
reset role; select pg_temp.login('');
update public.vehicle_odometer_readings set read_at = now() - interval '60 days', km = 1 where vehicle_id = :'jet' and id = (select min(id) from public.vehicle_odometer_readings where vehicle_id = :'jet');
select pg_temp.assert((select tracked_km is null and cost_per_km_cents is null from public.fleet_rows(:'org') where id = :'jet'), 'sem km nem custo por km na embarcação');
select pg_temp.assert((select tracked_km is not null from public.fleet_rows(:'org') where id = :'ev'), 'carro segue com km rodados');

-- ===== 8. Exclusão da conta apaga a inscrição =====
select pg_temp.assert(pg_get_functiondef('public.anonymize_user(uuid,uuid,uuid,text)'::regprocedure) like '%set plate = null, hull_registration = null,%', 'exclusão limpa a inscrição');
