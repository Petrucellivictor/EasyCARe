-- Km de registro anulado, horário proposto e vínculo do orçamento (migration 20261231000600).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-00000000f' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
create or replace function pg_temp.voided(p_id uuid) returns text language sql as $$ select km || '<' || coalesce(previous_km::text, '-') from public.voided_km(p_id) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('001'), 'dono@rodada3.local', '{"full_name":"Dono"}'), (pg_temp.uid('002'), 'oficina@rodada3.local', '{"full_name":"Oficina"}'),
 (pg_temp.uid('003'), 'motorista@rodada3.local', '{"full_name":"Motorista"}'), (pg_temp.uid('004'), 'fora@rodada3.local', '{"full_name":"Fora"}');
select id as org from public.organizations where owner_id = pg_temp.uid('001') \gset
update public.subscriptions set plan_id = (select id from public.subscription_plans where max_members is null or max_members >= 5 order by sort_order desc limit 1), status = 'active' where org_id = :'org';
insert into public.organization_members(org_id, user_id, role) values (:'org', pg_temp.uid('003'), 'driver');
select id as oil from public.maintenance_catalog where code = 'engine_oil' \gset
select id as pads from public.maintenance_catalog where code = 'brake_pads' \gset
select id as tires from public.maintenance_catalog where code = 'tire_replacement' \gset

-- ===== 1. Km de registro anulado =====
set role authenticated;
select pg_temp.login('001');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km) values (:'org', auth.uid(), 'car', 'Marca', 'Modelo', 30000) returning id as v \gset
select public.record_maintenance(:'v', 'Óleo', public.br_today(), 34000, 'self', '{}') as m1 \gset
select pg_temp.assert(pg_temp.voided(:'m1') is null, 'registro válido não dá sinal');
select pg_temp.login('003');
select pg_temp.expect_error(format('select public.void_maintenance_record(%L, ''errei'')', :'m1'), 'FORBIDDEN');
select pg_temp.expect_error(format('select public.correct_odometer(%L, 30000, ''km errada'')', :'v'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 31000, auth.uid())$q$, :'v'), 'KM_DECREASE');
select pg_temp.login('001');
select public.void_maintenance_record(:'m1', 'digitei errado');
select pg_temp.assert(pg_temp.voided(:'m1') = '34000<30000', 'manutenção anulada: km e a anterior');
select pg_temp.assert((select current_km from public.vehicles where id = :'v') = 34000, 'anular não muda a km sozinho');
-- abastecimento em cima da km errada: a anterior sugerida ignora leituras de registros anulados
insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (:'v', :'org', public.br_today(), 38000, 'gasoline', 40, 24000) returning id as f1 \gset
select pg_temp.assert(pg_temp.voided(:'m1') is null, 'a km atual já veio de outro registro');
update public.fuel_logs set voided_at = now(), void_reason = 'digitei errado' where id = :'f1';
select pg_temp.assert(pg_temp.voided(:'f1') = '38000<30000', 'abastecimento anulado');
select pg_temp.login('004');
select pg_temp.assert(pg_temp.voided(:'f1') is null, 'quem é de fora não vê nada');
set role anon;
select pg_temp.expect_error(format('select * from public.voided_km(%L)', :'f1'), 'permission denied');
set role authenticated;
select pg_temp.login('001');
select count(*) as n from public.vehicle_odometer_readings where vehicle_id = :'v' \gset
select public.correct_odometer(:'v', 30000, 'km digitada errada no abastecimento');
select pg_temp.assert(pg_temp.voided(:'f1') is null, 'depois de corrigir o sinal some');
select pg_temp.assert((select count(*) = :n + 1 and bool_or(km = 38000) from public.vehicle_odometer_readings where vehicle_id = :'v'), 'leitura errada continua no histórico');
-- motorista repetir a km não encerra o aviso; quem pode corrigir, sim
select public.record_maintenance(:'v', 'Filtro', public.br_today(), 30500, 'self', '{}') as m2 \gset
select public.void_maintenance_record(:'m2', 'serviço repetido');
select pg_temp.login('003');
insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (:'v', 30500, auth.uid());
select pg_temp.assert(pg_temp.voided(:'m2') = '30500<30000', 'motorista não encerra o aviso');
select pg_temp.login('001');
insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (:'v', 30500, auth.uid());
select pg_temp.assert(pg_temp.voided(:'m2') is null, 'gestor confirmou a km');
-- outro registro válido com a mesma km: a km não é suspeita. Anulado também, volta a ser
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km) values (:'org', auth.uid(), 'car', 'Marca', 'Dois', 1000) returning id as v2 \gset
select public.record_maintenance(:'v2', 'Óleo', public.br_today(), 1500, 'self', '{}') as m3 \gset
insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (:'v2', :'org', public.br_today(), 1500, 'gasoline', 40, 24000) returning id as f3 \gset
select public.void_maintenance_record(:'m3', 'serviço repetido');
select pg_temp.assert(pg_temp.voided(:'m3') is null, 'abastecimento válido na mesma km');
update public.fuel_logs set voided_at = now(), void_reason = 'também errado' where id = :'f3';
select pg_temp.assert(pg_temp.voided(:'m3') = '1500<1000', 'sem registro válido o aviso volta');

-- ===== 3. Horário proposto =====
select pg_temp.login('002');
select public.create_workshop('Oficina Rodada 3', null, null, null, null, null, null, null, 'Recife', 'PE', null, null, '{}', '{car}') as ws \gset
insert into public.workshop_services(workshop_id, name, duration_minutes, catalog_id) values (:'ws', 'Freios', 60, :'pads') returning id as svc \gset
reset role;
select pg_temp.login('');
update public.workshops set status = 'approved', bays = 1, opening_hours = '{"mon":[["08:00","18:00"]],"tue":[["08:00","18:00"]],"wed":[["08:00","18:00"]],"thu":[["08:00","18:00"]],"fri":[["08:00","18:00"]],"sat":[["08:00","18:00"]],"sun":[["08:00","18:00"]]}' where id = :'ws';
select ((public.br_today() + 3) + time '09:00') at time zone 'America/Sao_Paulo' as h9, ((public.br_today() + 3) + time '11:00') at time zone 'America/Sao_Paulo' as h11,
       ((public.br_today() + 3) + time '14:00') at time zone 'America/Sao_Paulo' as h14, ((public.br_today() + 3) + time '22:00') at time zone 'America/Sao_Paulo' as h22 \gset
set role authenticated;
select pg_temp.login('001');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (:'v', :'org', :'ws', auth.uid(), :'h9', array[:'svc']::uuid[]) returning id as ap \gset
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (:'v', :'org', :'ws', auth.uid(), :'h14', array[:'svc']::uuid[]) returning id as ap2 \gset
select public.open_conversation(null, :'ap') as conv \gset
select pg_temp.login('002');
update public.appointments set status = 'confirmed' where id = :'ap2';
update public.appointments set status = 'reschedule_proposed', confirmed_start = :'h11', response_note = 'Elevador ocupado' where id = :'ap';
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', public.br_today() + 3, 1, array[:'svc']::uuid[]) where starts_at = :'h11') = 0, 'proposta segura a vaga');
-- conflito e data passada continuam barrados
select pg_temp.expect_error(format($q$update public.appointments set status = 'reschedule_proposed', confirmed_start = %L where id = %L$q$, :'h14', :'ap'), 'SLOT_FULL');
select pg_temp.expect_error(format($q$update public.appointments set confirmed_start = now() - interval '1 day' where id = %L$q$, :'ap'), 'APPOINTMENT_PROPOSAL_REQUIRED');
select pg_temp.expect_error(format($q$update public.appointments set confirmed_start = null where id = %L$q$, :'ap'), 'APPOINTMENT_PROPOSAL_REQUIRED');
-- cliente e motorista não trocam a proposta; quem é de fora não alcança a linha
select pg_temp.login('001');
select pg_temp.expect_error(format($q$update public.appointments set confirmed_start = %L where id = %L$q$, :'h9', :'ap'), 'APPOINTMENT_INVALID_TRANSITION');
select pg_temp.login('004');
update public.appointments set confirmed_start = :'h9' where id = :'ap';
select pg_temp.login('002');
select pg_temp.assert((select confirmed_start = :'h11' from public.appointments where id = :'ap'), 'proposta intacta');
-- a oficina não aceita no lugar do cliente
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed' where id = %L$q$, :'ap'), 'APPOINTMENT_INVALID_TRANSITION');
-- fora do expediente é permitido (a tela só avisa) e libera a vaga antiga
update public.appointments set status = 'reschedule_proposed', confirmed_start = :'h22', response_note = 'Errei o horário' where id = :'ap';
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', public.br_today() + 3, 1, array[:'svc']::uuid[]) where starts_at = :'h11') = 1, 'vaga antiga liberada');
select pg_temp.expect_error(format($q$update public.appointments set status = 'canceled' where id = %L$q$, :'ap'), 'REASON_REQUIRED');
select pg_temp.expect_error(format($q$update public.appointments set status = 'canceled', response_note = 'x' where id = %L$q$, :'ap'), 'REASON_REQUIRED');
update public.appointments set status = 'canceled', response_note = 'Mecânico afastado' where id = :'ap';
select pg_temp.assert((select array_agg(to_status || ':' || coalesce(note, '-') order by id) = array['requested:-', 'reschedule_proposed:Elevador ocupado', 'reschedule_proposed:Errei o horário', 'canceled:Mecânico afastado']
                         and array_agg(proposed_start order by id) = array[null, :'h11', :'h22', :'h22']::timestamptz[] from public.appointment_events where appointment_id = :'ap'), 'histórico guarda cada proposta e motivo');
select pg_temp.assert((select count(*) from public.chat_messages where conversation_id = :'conv' and kind = 'system' and body like 'A oficina mudou o horário proposto%') = 1, 'a conversa avisa a troca');
select pg_temp.expect_error(format($q$update public.appointments set status = 'reschedule_proposed', confirmed_start = %L where id = %L$q$, :'h11', :'ap'), 'APPOINTMENT_INVALID_TRANSITION');
-- cliente aceita a proposta trocada, e depois disso a oficina não propõe mais
select pg_temp.login('001');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (:'v', :'org', :'ws', auth.uid(), :'h9', array[:'svc']::uuid[]) returning id as ap3 \gset
select pg_temp.login('002');
update public.appointments set status = 'reschedule_proposed', confirmed_start = :'h22' where id = :'ap3';
update public.appointments set confirmed_start = :'h11' where id = :'ap3';
select pg_temp.login('001');
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed', confirmed_start = %L where id = %L$q$, :'h22', :'ap3'), 'APPOINTMENT_PROPOSAL_CHANGED');
update public.appointments set status = 'confirmed', confirmed_start = :'h11' where id = :'ap3';
select pg_temp.assert((select confirmed_start = :'h11' from public.appointments where id = :'ap3'), 'aceite vale o último horário');
select pg_temp.login('002');
select pg_temp.expect_error(format($q$update public.appointments set status = 'reschedule_proposed', confirmed_start = %L where id = %L$q$, :'h22', :'ap3'), 'APPOINTMENT_INVALID_TRANSITION');

-- confirmado: a oficina só cancela com motivo; o cliente cancela sem
select pg_temp.expect_error(format($q$update public.appointments set status = 'canceled' where id = %L$q$, :'ap2'), 'REASON_REQUIRED');
update public.appointments set status = 'canceled', response_note = 'Elevador quebrou' where id = :'ap2';
select pg_temp.login('001');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (:'v', :'org', :'ws', auth.uid(), :'h14', array[:'svc']::uuid[]) returning id as ap4 \gset
select pg_temp.login('002');
update public.appointments set status = 'confirmed' where id = :'ap4';
select pg_temp.login('001');
update public.appointments set status = 'canceled' where id = :'ap4';
select pg_temp.login('002');

-- ===== 5. Vínculo gravado no item do orçamento =====
select pg_temp.login('001');
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v', :'ws', 'basic', auth.uid());
select pg_temp.login('002');
select public.open_service_order(:'ws', :'v', :'ap3', 30500, null) as so \gset
-- valor forjado não entra, nem na criação nem na alteração
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'labor', 'Lavagem', 5000) returning id as ok \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id, requested_catalog_id) values (:'so', 'labor', 'Freios', 20000, :'svc', :'tires') returning id as no \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_catalog_id) values (:'so', 'part', 'Pneu', 90000, :'tires') returning id as fake \gset
update public.service_order_items set requested_catalog_id = :'oil' where id = :'no';
select pg_temp.assert((select requested_catalog_id = :'pads' from public.service_order_items where id = :'no'), 'vale o item do serviço no vínculo');
select pg_temp.assert((select requested_catalog_id is null from public.service_order_items where id = :'fake'), 'sem serviço pedido não há item');
-- soltar o vínculo limpa; ligar de novo grava outra vez
update public.service_order_items set requested_service_id = null where id = :'no';
select pg_temp.assert((select requested_catalog_id is null from public.service_order_items where id = :'no'), 'vínculo solto');
update public.service_order_items set requested_service_id = :'svc' where id = :'no';
delete from public.service_order_items where id = :'fake';
update public.service_orders set status = 'awaiting_approval' where id = :'so';
select pg_temp.login('001');
select public.decide_quote(:'so', array[:'ok']::uuid[], 'approved_partial', public.quote_fingerprint(:'so'));
select pg_temp.login('002');
update public.service_orders set status = 'in_service' where id = :'so';
update public.service_orders set status = 'completed' where id = :'so';
-- mudar ou apagar o cadastro depois da recusa não contorna a trava
update public.workshop_services set catalog_id = :'tires' where id = :'svc';
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30600, array[%L]::uuid[])', :'so', :'pads'), 'PLAN_ITEM_NOT_APPROVED');
select pg_temp.expect_error(format('update public.service_order_items set requested_catalog_id = null where id = %L', :'no'), 'row-level security|ITEM_LOCKED');
select pg_temp.assert((select requested_catalog_id = :'pads' from public.service_order_items where id = :'no'), 'item decidido não perde o vínculo');
update public.workshop_services set catalog_id = null where id = :'svc';
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30600, array[%L]::uuid[])', :'so', :'pads'), 'PLAN_ITEM_NOT_APPROVED');
select public.deliver_service_order(:'so', 30600, array[:'oil']::uuid[]) as rec \gset
select pg_temp.assert(pg_temp.voided(:'rec') is null, 'entrega válida');
select pg_temp.login('001');
select pg_temp.assert((select array_agg(catalog_id) from public.maintenance_record_items where record_id = :'rec') = array[:'oil']::uuid[], 'só o marcado e permitido reinicia');
-- serviço registrado pela oficina também dá o sinal quando o dono anula
select public.void_maintenance_record(:'rec', 'km de saída errada');
select pg_temp.assert(pg_temp.voided(:'rec') = '30600<30500', 'km de saída da oficina');
-- outro serviço que passou a contar como pastilhas, religado pela API e aprovado como lavagem, não libera a recusa
select pg_temp.login('002');
update public.workshop_services set catalog_id = :'pads' where id = :'svc';
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'ws', 'Lavagem', 60) returning id as wash \gset
select pg_temp.login('001');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (:'v', :'org', :'ws', auth.uid(), :'h14', array[:'svc', :'wash']::uuid[]) returning id as ap5 \gset
select pg_temp.login('002');
update public.appointments set status = 'confirmed' where id = :'ap5';
select public.open_service_order(:'ws', :'v', :'ap5', 30600, null) as so2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id) values (:'so2', 'labor', 'Pastilhas', 20000, :'svc');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, requested_service_id) values (:'so2', 'labor', 'Lavagem', 5000, :'wash') returning id as w1 \gset
update public.service_orders set status = 'awaiting_approval' where id = :'so2';
update public.workshop_services set catalog_id = :'pads' where id = :'wash';
update public.service_order_items set requested_service_id = null where id = :'w1';
update public.service_order_items set requested_service_id = :'wash' where id = :'w1';
select pg_temp.assert((select requested_catalog_id = :'pads' from public.service_order_items where id = :'w1'), 'religado pega o cadastro novo');
select pg_temp.login('001');
select public.decide_quote(:'so2', array[:'w1']::uuid[], 'approved_partial', public.quote_fingerprint(:'so2'));
select pg_temp.login('002');
update public.service_orders set status = 'in_service' where id = :'so2';
update public.service_orders set status = 'completed' where id = :'so2';
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 30700, array[%L]::uuid[], array[%L, %L])', :'so2', :'pads', 's:' || :'svc', 's:' || :'wash'), 'PLAN_ITEM_NOT_APPROVED');
reset role;
select pg_temp.login('');
\echo '  ✓ rodada 3: km de registro anulado, horário proposto trocado ou cancelado e vínculo gravado no orçamento'
