-- Papel Leitura só consulta e catálogo por tipo de veículo (migration 20261231001000).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000fd0' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('01'), 'dono@rodada7.local', '{"full_name":"Dono"}'), (pg_temp.uid('02'), 'adm@rodada7.local', '{"full_name":"Adm"}'),
 (pg_temp.uid('03'), 'gestor@rodada7.local', '{"full_name":"Gestor"}'), (pg_temp.uid('04'), 'motorista@rodada7.local', '{"full_name":"Motorista"}'),
 (pg_temp.uid('05'), 'leitura@rodada7.local', '{"full_name":"Leitura"}'), (pg_temp.uid('06'), 'fora@rodada7.local', '{"full_name":"Fora"}'),
 (pg_temp.uid('07'), 'oficina@rodada7.local', '{"full_name":"Oficina"}');
select id as org from public.organizations where owner_id = pg_temp.uid('01') \gset
select public.change_org_plan(:'org', 'fleet');
insert into public.organization_members(org_id, user_id, role) values (:'org', pg_temp.uid('02'), 'admin'), (:'org', pg_temp.uid('03'), 'manager'), (:'org', pg_temp.uid('04'), 'driver'), (:'org', pg_temp.uid('05'), 'viewer');
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'motorcycle', 'Honda', 'CG', 5000, pg_temp.uid('01')) returning id as v \gset
insert into public.workshops(name, status, created_by) values ('Oficina R7', 'approved', pg_temp.uid('07')) returning id as ws \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'ws', pg_temp.uid('07'), 'owner') on conflict do nothing;

-- ===== 1. Matriz por papel =====
-- "pedido" foi feito pela própria pessoa da Leitura quando era motorista: nem ele ela responde.
set session_replication_role = replica;
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, status, confirmed_start) values (:'v', :'org', :'ws', pg_temp.uid('05'), now() + interval '3 days', 'reschedule_proposed', now() + interval '4 days') returning id as proposto \gset
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (:'v', :'org', :'ws', pg_temp.uid('05'), now() + interval '3 days') returning id as pedido \gset
insert into public.service_orders(workshop_id, vehicle_id, number, status) values (:'ws', :'v', 1, 'delivered') returning id as so \gset
set session_replication_role = default;
insert into public.chat_conversations(workshop_id, org_id, vehicle_id, appointment_id) values (:'ws', :'org', :'v', :'proposto') returning id as conversa \gset
insert into public.chat_messages(conversation_id, sender_id, sender_side, kind, body) values (:'conversa', pg_temp.uid('07'), 'workshop', 'text', 'Bom dia');
insert into public.telemetry_sources(vehicle_id, org_id, kind, created_by, enabled, disabled_at) values (:'v', :'org', 'phone_gps', pg_temp.uid('05'), false, now()) returning id as celular \gset

create temp table acoes(ordem serial, nome text, sql text);
insert into acoes(nome, sql) values
 ('cancela', format('update public.appointments set status = ''canceled'' where id = %L', :'proposto')),
 ('aceita', format('update public.appointments set status = ''confirmed'' where id = %L', :'proposto')),
 ('abre', format('select public.open_conversation(null, %L)', :'pedido')),
 ('abreos', format('select public.open_conversation(%L, null)', :'so')),
 ('escreve', format('insert into public.chat_messages(conversation_id, sender_id, sender_side, kind, body) values (%L, auth.uid(), ''customer'', ''text'', ''oi'')', :'conversa')),
 ('avalia', format('insert into public.reviews(workshop_id, author_id, service_order_id, rating) values (%L, auth.uid(), %L, 5)', :'ws', :'so')),
 ('anexa', format('select 1 / public.workshop_file_access(%L, true)::int', 'chat/' || :'conversa' || '/a.png')),
 ('assina', format('select 1 / public.workshop_file_access(%L, true)::int', 'signature/' || :'so' || '/a.png')),
 ('fotopedido', format('select 1 / public.workshop_file_access(%L, true)::int', 'appointment/' || :'pedido' || '/a.png')),
 ('fotolinha', format('insert into public.appointment_photos(appointment_id, path, created_by) values (%L, %L, auth.uid())', :'pedido', 'appointment/' || :'pedido' || '/a.png')),
 ('religa', format('select public.set_telemetry_source(%L, true, ''v1'')', :'celular')),
 ('km', format('insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 5010, auth.uid())', :'v')),
 ('registra', format('select public.record_maintenance(%L, ''Filtro'', public.br_today(), 5010, ''self'', ''{}'')', :'v')),
 ('autoriza', format('insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (%L, %L, ''basic'', auth.uid())', :'v', :'ws')),
 ('convida', format('insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (%L, ''x@rodada7.local'', ''viewer'', repeat(''7'', 64), auth.uid())', :'org'));
grant select on acoes to authenticated;
-- "!" é a recusa que diz que é o papel. Cada tentativa é desfeita.
create or replace function pg_temp.faz() returns text language plpgsql as $$
declare v text := ''; a record; n int;
begin
  for a in select * from acoes order by ordem loop
    begin
      execute a.sql;
      get diagnostics n = row_count;
      if n > 0 then raise exception 'desfaz' using errcode = 'P0099'; end if;
    exception when sqlstate 'P0099' then v := v || a.nome || ' ';
      when division_by_zero then null;
      when insufficient_privilege then if sqlerrm = 'READ_ONLY_ROLE' then v := v || '!' || a.nome || ' '; end if;
      when raise_exception then if sqlerrm !~ 'FORBIDDEN' then raise; end if;
    end;
  end loop;
  return trim(v);
end $$;
create or replace function pg_temp.le(p_v uuid, p_conv uuid, p_ap uuid) returns text language sql as $$
  select concat_ws(' ', (select count(*) from public.vehicles where id = p_v), (select count(*) from public.appointments where vehicle_id = p_v),
    (select count(*) from public.service_orders where vehicle_id = p_v), (select count(*) from public.chat_messages where conversation_id = p_conv),
    public.workshop_file_access('chat/' || p_conv || '/a.png', false), public.workshop_file_access('appointment/' || p_ap || '/a.png', false));
$$;
create temp table matriz(pessoa text, faz text, le text);
grant all on matriz to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
select pg_temp.login('01'); insert into matriz values ('01', pg_temp.faz(), pg_temp.le(:'v', :'conversa', :'pedido'));
select pg_temp.login('02'); insert into matriz values ('02', pg_temp.faz(), pg_temp.le(:'v', :'conversa', :'pedido'));
select pg_temp.login('03'); insert into matriz values ('03', pg_temp.faz(), pg_temp.le(:'v', :'conversa', :'pedido'));
select pg_temp.login('04'); insert into matriz values ('04', pg_temp.faz(), pg_temp.le(:'v', :'conversa', :'pedido'));
select pg_temp.login('05'); insert into matriz values ('05', pg_temp.faz(), pg_temp.le(:'v', :'conversa', :'pedido'));
select pg_temp.login('06'); insert into matriz values ('06', pg_temp.faz(), pg_temp.le(:'v', :'conversa', :'pedido'));
select pg_temp.assert((select bool_and(faz = 'cancela aceita abre abreos escreve avalia anexa assina km registra autoriza convida') from matriz where pessoa in ('01','02')), 'titular e administrador: ' || (select string_agg(faz, ' | ') from matriz where pessoa in ('01','02')));
select pg_temp.assert((select faz = 'cancela aceita abre abreos escreve avalia anexa assina km registra autoriza' from matriz where pessoa = '03'), 'gestor: ' || (select faz from matriz where pessoa = '03'));
select pg_temp.assert((select faz = 'cancela aceita abre abreos escreve avalia anexa assina km registra' from matriz where pessoa = '04'), 'motorista sem a regra: ' || (select faz from matriz where pessoa = '04'));
select pg_temp.assert((select faz = '!cancela !aceita !abre !abreos !escreve !avalia' from matriz where pessoa = '05'), 'leitura não faz nada, nem no próprio pedido antigo: ' || (select faz from matriz where pessoa = '05'));
select pg_temp.assert((select faz = '' and le = '0 0 0 0 f f' from matriz where pessoa = '06'), 'estranho: ' || (select faz || le from matriz where pessoa = '06'));
select pg_temp.assert((select count(distinct le) = 1 and min(le) = '1 2 1 1 t t' from matriz where pessoa <> '06'), 'todos os papéis leem o mesmo');

-- Leitura: lista para a tela, conversa existente e o próprio perfil
select pg_temp.login('05');
select pg_temp.assert(public.my_blocked_vehicles(:'org') = array[:'v']::uuid[], 'tela recebe os veículos só de consulta');
select pg_temp.assert(public.open_conversation(null, :'proposto') = :'conversa', 'conversa existente abre');
select pg_temp.assert(public.mark_chat_read(:'conversa', 'customer') = 0 and (select bool_and(read_at is null) from public.chat_messages where conversation_id = :'conversa' and sender_side = 'workshop'), 'leitura abre a conversa e a mensagem continua não lida para a conta');
update public.profiles set full_name = 'Leitura Nova' where id = auth.uid();
select pg_temp.assert((select full_name = 'Leitura Nova' from public.profiles where id = auth.uid()), 'cuida do próprio perfil');
select pg_temp.expect_error(format('select public.blocked_reason(%L)', :'org'), 'permission denied');
-- Mesma pessoa na conta pessoal: nada muda
select pg_temp.assert(public.my_blocked_vehicles((select id from public.organizations where owner_id = auth.uid())) = '{}', 'na própria conta é titular');
reset role;

-- ===== 2. Catálogo por tipo =====
select pg_temp.login('');
create or replace function pg_temp.fora(p_type public.vehicle_type) returns text language sql as $$
  select coalesce(string_agg(code, ' ' order by code collate "C"), '') from public.maintenance_catalog where cardinality(applies_to) > 0 and not p_type = any (applies_to) and not applies_to <@ '{jetski,boat}'; -- os náuticos são conferidos em 1P
$$;
select pg_temp.assert(pg_temp.fora('motorcycle') = 'air_brake_system air_conditioning cabin_filter diesel_water_separator differential_oil power_steering_fluid tachograph', 'moto: ' || pg_temp.fora('motorcycle'));
select pg_temp.assert((select bool_and(pg_temp.fora(t) = 'air_brake_system motorcycle_chain_kit motorcycle_drive_belt tachograph') from unnest('{car,pickup,van}'::public.vehicle_type[]) t), 'carro, picape e van sem mudança');
select pg_temp.assert((select bool_and(pg_temp.fora(t) = 'motorcycle_chain_kit motorcycle_drive_belt') from unnest('{truck,bus}'::public.vehicle_type[]) t), 'caminhão e ônibus sem mudança');
select pg_temp.assert((select count(*) = 75 from public.maintenance_catalog where is_active), 'nenhum item apagado');

select id as ar from public.maintenance_catalog where code = 'air_conditioning' \gset
select id as cabine from public.maintenance_catalog where code = 'cabin_filter' \gset
select id as direcao from public.maintenance_catalog where code = 'power_steering_fluid' \gset
select id as tacografo from public.maintenance_catalog where code = 'tachograph' \gset
select id as diesel from public.maintenance_catalog where code = 'diesel_water_separator' \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'motorcycle', 'Honda', 'Biz', 100, pg_temp.uid('01')) returning id as limpa \gset
-- previsão vazia, que toda moto já tinha, não conta como uso
insert into public.maintenance_schedules(vehicle_id, catalog_id) select v, c from unnest(array[:'v', :'limpa']::uuid[]) v, unnest(array[:'ar', :'cabine', :'direcao']::uuid[]) c;
select pg_temp.assert(not exists (select 1 from public.catalog_in_use(array[:'v', :'limpa']::uuid[])), 'previsão sem dados não é uso');
insert into public.maintenance_intervals(catalog_id, vehicle_id, km_interval, source_type, confidence) values (:'ar', :'v', 10000, 'user_defined', 'low') returning id as intervalo \gset
insert into public.maintenance_records(vehicle_id, org_id, title, performed_at, km, performer_type, created_by) values (:'v', :'org', 'Cabine', public.br_today(), 5000, 'self', pg_temp.uid('01')) returning id as registro \gset
insert into public.maintenance_record_items(record_id, catalog_id) values (:'registro', :'cabine');
set session_replication_role = replica;
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, catalog_ids) values (:'v', :'org', :'ws', pg_temp.uid('01'), now() + interval '5 days', array[:'direcao']::uuid[]);
insert into public.service_order_items(service_order_id, kind, description, quantity, unit_price_cents, catalog_id) values (:'so', 'labor', 'x', 1, 100, :'tacografo');
set session_replication_role = default;
update public.maintenance_schedules set status = 'ok' where vehicle_id = :'limpa' and catalog_id = :'ar';
set role authenticated;
select pg_temp.login('05');
select pg_temp.assert((select array_agg(catalog_id order by catalog_id) = (select array_agg(x order by x) from unnest(array[:'ar', :'cabine', :'direcao', :'tacografo']::uuid[]) x) from public.catalog_in_use(array[:'v']::uuid[])), 'intervalo, registro, agendamento e OS mantêm o item visível');
select pg_temp.assert((select array_agg(catalog_id) = array[:'ar']::uuid[] from public.catalog_in_use(array[:'limpa']::uuid[])), 'previsão calculada mantém, e um veículo não muda o outro');
select pg_temp.login('06');
select pg_temp.assert(not exists (select 1 from public.catalog_in_use(array[:'v', :'limpa']::uuid[])), 'estranho não descobre nada');
reset role;
select pg_temp.login('');
update public.maintenance_intervals set is_active = false where id = :'intervalo';
select pg_temp.assert(not exists (select 1 from public.catalog_in_use(array[:'v']::uuid[]) where catalog_id = :'ar'), 'intervalo retirado deixa de contar');
set role anon;
select pg_temp.expect_error('select public.catalog_in_use(''{}'')', 'permission denied');
reset role;
\echo '  ✓ rodada 7: leitura só consulta, com motivo, e catálogo por tipo sem esconder o que o veículo já usa'
