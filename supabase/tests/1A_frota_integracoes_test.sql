-- Frota e integrações: recursos por plano, motoristas, API, telemetria, IA, comunicados e relatórios.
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
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1', 'frota.dona@teste.local', '{"full_name":"Fabiana Frota"}'),
 ('00000000-0000-0000-0000-0000000000f2', 'frota.mot1@teste.local', '{"full_name":"Marcos Motorista"}'),
 ('00000000-0000-0000-0000-0000000000f3', 'frota.mot2@teste.local', '{"full_name":"Nina Motorista"}'),
 ('00000000-0000-0000-0000-0000000000f4', 'outra.dona@teste.local', '{"full_name":"Olga Outra"}'),
 ('00000000-0000-0000-0000-0000000000f5', 'equipe.frota@teste.local', '{"full_name":"Equipe Admin"}');
update public.profiles set platform_role = 'admin' where id = '00000000-0000-0000-0000-0000000000f5';
select id as org_f from public.organizations where owner_id = '00000000-0000-0000-0000-0000000000f1' \gset
select id as org_o from public.organizations where owner_id = '00000000-0000-0000-0000-0000000000f4' \gset
select public.change_org_plan(:'org_f', 'fleet_pro'), public.change_org_plan(:'org_o', 'fleet_pro');
insert into public.organization_members(org_id, user_id, role) values
 (:'org_f', '00000000-0000-0000-0000-0000000000f2', 'driver'), (:'org_f', '00000000-0000-0000-0000-0000000000f3', 'driver');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, plate, current_km, current_km_updated_at)
 values (:'org_f', '00000000-0000-0000-0000-0000000000f1', 'truck', 'Volvo', 'FH', 'FRT1A01', 100000, now() - interval '60 days') returning id as v1 \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, plate, current_km, current_km_updated_at)
 values (:'org_f', '00000000-0000-0000-0000-0000000000f1', 'van', 'Fiat', 'Ducato', 'FRT1A02', 50000, now() - interval '2 hours') returning id as v2 \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km)
 values (:'org_o', '00000000-0000-0000-0000-0000000000f4', 'car', 'VW', 'Gol', 1000) returning id as vo \gset

-- 1. Motoristas ---------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select pg_temp.assert(public.org_has_feature(:'org_f', 'drivers') and not public.org_has_feature(:'org_o', 'drivers'), 'recurso só responde para membro');
select public.assign_vehicle_driver(:'v1', '00000000-0000-0000-0000-0000000000f2', true, public.br_today() - 30) as d1 \gset
select pg_temp.expect_error(format('select public.assign_vehicle_driver(%L, %L, true, public.br_today())', :'v1', '00000000-0000-0000-0000-0000000000f3'), 'DRIVER_OVERLAP');
select pg_temp.expect_error(format('select public.assign_vehicle_driver(%L, %L, false, public.br_today())', :'v1', '00000000-0000-0000-0000-0000000000f2'), 'DRIVER_OVERLAP');
select pg_temp.expect_error(format('select public.assign_vehicle_driver(%L, %L, true, public.br_today())', :'v2', '00000000-0000-0000-0000-0000000000f4'), 'DRIVER_NOT_MEMBER');
select pg_temp.expect_error(format('select public.assign_vehicle_driver(%L, %L, true, public.br_today())', :'vo', '00000000-0000-0000-0000-0000000000f2'), 'FORBIDDEN');
-- troca no mesmo dia encerra o anterior e guarda o histórico
select public.assign_vehicle_driver(:'v1', '00000000-0000-0000-0000-0000000000f3', true, public.br_today(), true) as d2 \gset
select pg_temp.assert((select ends_on = public.br_today() from public.vehicle_drivers where id = :'d1'), 'anterior encerrado');
select pg_temp.assert((select count(*) from public.vehicle_drivers where vehicle_id = :'v1') = 2, 'histórico preservado');
select pg_temp.expect_error(format($q$insert into public.vehicle_drivers(org_id, vehicle_id, user_id, starts_on) values (%L, %L, auth.uid(), current_date)$q$, :'org_f', :'v2'), 'permission denied');
select public.set_driver_license(:'org_f', '00000000-0000-0000-0000-0000000000f2', 'D', public.br_today() + 20);
select pg_temp.expect_error(format($q$select public.set_driver_license(%L, %L, 'Z', current_date)$q$, :'org_f', '00000000-0000-0000-0000-0000000000f2'), 'check');

-- regra opcional: padrão mantém o comportamento; ligada, só veículos atribuídos
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
select pg_temp.assert(public.can_log_vehicle(:'v1') and public.can_log_vehicle(:'v2'), 'padrão: motorista registra em todos');
select pg_temp.assert((select count(*) from public.driver_licenses) = 0, 'motorista não vê a CNH de outro');
select pg_temp.expect_error(format('select public.set_drivers_only_assigned(%L, true)', :'org_f'), 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.set_drivers_only_assigned(:'org_f', true);
select pg_temp.assert(public.can_log_vehicle(:'v2'), 'gestor não é afetado');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
select pg_temp.assert(public.can_log_vehicle(:'v1') and not public.can_log_vehicle(:'v2'), 'regra ligada: só atribuídos');
select pg_temp.expect_error(format($q$insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 50010, auth.uid())$q$, :'v2'), 'row-level security');

-- 2. Painel, exportação, indicadores e auditoria por plano -----------------------
select pg_temp.expect_error(format('select public.fleet_export(%L)', :'org_f'), 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.record_maintenance(:'v1', 'Troca de óleo', public.br_today() - 1, 101000, 'self', '{}', null, 10000, 40000);
select pg_temp.assert((select jsonb_array_length(public.fleet_dashboard(:'org_f') -> 'vehicles')) = 2, 'painel traz os veículos');
select pg_temp.assert((select jsonb_array_length(public.fleet_dashboard(:'org_f') -> 'months')) = 12, 'doze meses');
select pg_temp.assert((select (e->>'cost_per_km_cents')::numeric = 50 and e->>'driver_name' = 'Nina Motorista' from jsonb_array_elements(public.fleet_dashboard(:'org_f') -> 'vehicles') e where e->>'id' = :'v1'), 'custo por km = 500,00 / 1000 km');
select pg_temp.assert((select e->>'cost_per_km_cents' is null from jsonb_array_elements(public.fleet_dashboard(:'org_f') -> 'vehicles') e where e->>'id' = :'v2'), 'sem base não há custo por km');
select pg_temp.assert((select (k->>'services')::int = 1 and (k->>'cycles')::int = 0 from (select public.fleet_kpis(:'org_f') k) x), 'indicadores com amostra');
select pg_temp.assert((select count(*) > 3 and bool_or(subject = 'Marcos Motorista' and vehicle_label like 'Volvo FH%') from public.org_audit_feed(:'org_f')), 'auditoria legível');
select pg_temp.expect_error(format('select public.fleet_dashboard(%L)', :'org_o'), 'FORBIDDEN');
select pg_temp.expect_error(format('select count(*) from public.fleet_rows(%L)', :'org_o'), 'permission denied');

-- 3. API: chaves ----------------------------------------------------------------
select public.create_api_key(:'org_f', 'ERP', array['read'], 90, 'ec_live_abcd1234', repeat('a', 64)) as k1 \gset
select public.create_api_key(:'org_f', 'Escrita', array['read','write:odometer'], 90, 'ec_live_abcd1235', repeat('b', 64)) as k2 \gset
select pg_temp.expect_error(format($q$select public.create_api_key(%L, 'Ruim', array['admin'], 90, 'ec_live_abcd1236', repeat('c', 64))$q$, :'org_f'), 'check');
select pg_temp.expect_error('select key_hash from public.org_api_keys', 'permission denied');
select pg_temp.expect_error($q$select public.api_authenticate(repeat('a', 64), 'read')$q$, 'permission denied');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f4', false);
select pg_temp.assert((select count(id) from public.org_api_keys) = 0, 'outra conta não vê as chaves');
select pg_temp.expect_error(format('select public.revoke_api_key(%L)', :'k1'), 'FORBIDDEN');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.assert((public.api_authenticate(repeat('a', 64), 'read') ->> 'org_id') = :'org_f', 'chave válida');
select pg_temp.assert((public.api_authenticate(repeat('a', 64), 'write:odometer') ->> 'code') = 'insufficient_scope', 'escopo');
select pg_temp.assert((public.api_authenticate(repeat('9', 64), 'read') ->> 'code') = 'invalid_key', 'chave desconhecida');
select pg_temp.assert((public.api_add_odometer(:'k2', :'vo', 5000) ->> 'code') = 'not_found', 'chave não alcança outra conta');
select pg_temp.assert((public.api_add_odometer(:'k1', :'v2', 50100) ->> 'code') = 'invalid_key', 'sem escopo não grava');
select pg_temp.assert((public.api_add_odometer(:'k2', :'v2', 10) ->> 'code') = 'km_decrease', 'km não diminui');
select pg_temp.assert((public.api_add_odometer(:'k2', :'v2', 50100) ->> 'ok')::boolean, 'grava leitura');
select pg_temp.assert((public.api_add_odometer(:'k2', :'v2', 90000) ->> 'code') = 'implausible', 'salto impossível é recusado');
select pg_temp.assert((select current_km from public.vehicles where id = :'v2') = 50100, 'km atualizada');
update public.org_api_keys set rate_limit = 1 where id = :'k1';
select pg_temp.assert((public.api_authenticate(repeat('a', 64), 'read') ->> 'code') = 'rate_limited', 'limite por minuto');
select public.change_org_plan(:'org_f', 'fleet');
select pg_temp.assert((public.api_authenticate(repeat('b', 64), 'read') ->> 'code') = 'plan_required', 'plano sem API');

-- plano Frota: painel e motoristas sim; indicadores, auditoria e API não
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.fleet_dashboard(:'org_f');
select pg_temp.expect_error(format('select public.fleet_kpis(%L)', :'org_f'), 'PLAN_FEATURE_REQUIRED: kpis');
select pg_temp.expect_error(format('select count(*) from public.org_audit_feed(%L)', :'org_f'), 'PLAN_FEATURE_REQUIRED: audit');
select pg_temp.expect_error(format($q$select public.create_api_key(%L, 'Nova', array['read'], 90, 'ec_live_abcd1237', repeat('d', 64))$q$, :'org_f'), 'PLAN_FEATURE_REQUIRED: api');
select public.revoke_api_key(:'k2');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.assert((public.api_authenticate(repeat('b', 64), 'read') ->> 'code') = 'invalid_key', 'chave revogada');

-- 4. Telemetria -------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select pg_temp.expect_error(format($q$insert into public.telemetry_sources(vehicle_id, org_id, kind, enabled) values (%L, %L, 'obd2', true)$q$, :'v2', :'org_f'), 'permission denied');
select pg_temp.expect_error(format($q$select public.create_telemetry_source(%L, 'tracker', 'X1', 'ec_tel_x', repeat('e', 64), '')$q$, :'v2'), 'CONSENT_REQUIRED');
select public.create_telemetry_source(:'v2', 'tracker', 'Rastreador', 'ec_tel_abcd1234', repeat('e', 64), 'v1') as t1 \gset
select pg_temp.assert((select granted from public.consents where user_id = auth.uid() and kind = 'location_tracking' order by created_at desc limit 1), 'consentimento gravado');
select pg_temp.expect_error('select token_hash from public.telemetry_sources', 'permission denied');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0001', 50120.7, null) ->> 'km')::int = 50120, 'odômetro absoluto');
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0001', 50120.7, null) ->> 'replayed')::boolean, 'repetição devolve o mesmo resultado');
select pg_temp.assert((select count(*) from public.vehicle_odometer_readings where vehicle_id = :'v2' and source = 'tracker') = 1, 'sem leitura duplicada');
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0001', 50130, null) ->> 'code') = 'idempotency_conflict', 'mesma chave, dados diferentes');
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0002', 50000, null) ->> 'code') = 'km_decrease', 'km menor recusada');
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0003', 90000, null) ->> 'code') = 'implausible', 'salto recusado');
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0004', null, 0.6) ->> 'added_km')::int = 0, 'fração fica guardada');
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0005', null, 0.6) ->> 'added_km')::int = 1, 'frações somam');
select pg_temp.assert((public.ingest_telemetry(repeat('9', 64), 'evento-0006', null, 1) ->> 'code') = 'invalid_token', 'token inválido');

-- viagem pelo celular: exige aceite da própria pessoa e acesso ao veículo
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
select pg_temp.expect_error(format($q$select public.enable_phone_gps(%L, 'v1')$q$, :'v2'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.record_phone_trip(%L, 'viagem-0001', 10, now() - interval '1 hour', now())$q$, :'v1'), 'CONSENT_REQUIRED');
select public.enable_phone_gps(:'v1', 'v1') as g1 \gset
select pg_temp.assert((public.record_phone_trip(:'v1', 'viagem-0001', 42.4, now() - interval '1 hour', now()) ->> 'added_km')::int = 42, 'viagem soma a distância');
select pg_temp.assert((public.record_phone_trip(:'v1', 'viagem-0002', 500, now() - interval '1 hour', now()) ->> 'code') = 'implausible', 'velocidade impossível recusada');
select public.set_telemetry_source(:'g1', false);
select pg_temp.assert(not (select granted from public.consents where user_id = auth.uid() and kind = 'location_tracking' order by created_at desc, id limit 1)
  or exists (select 1 from public.consents where user_id = auth.uid() and kind = 'location_tracking' and not granted), 'desligar registra revogação');
select pg_temp.expect_error(format($q$select public.record_phone_trip(%L, 'viagem-0003', 1, now() - interval '1 hour', now())$q$, :'v1'), 'CONSENT_REQUIRED');
-- a gestora desliga o rastreador; a outra conta não vê nada
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.set_telemetry_source(:'t1', false);
select pg_temp.expect_error(format('select public.set_telemetry_source(%L, true)', :'t1'), 'CONSENT_REQUIRED');
select pg_temp.expect_error(format($q$select public.set_telemetry_source(%L, true, 'v1')$q$, :'g1'), 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f4', false);
select pg_temp.assert((select count(id) from public.telemetry_sources) = 0 and (select count(*) from public.telemetry_events) = 0, 'RLS da telemetria');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.assert((public.ingest_telemetry(repeat('e', 64), 'evento-0007', null, 1) ->> 'code') = 'source_disabled', 'fonte desligada não recebe');
-- trajeto do celular não conta de novo o que o painel já registrou
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.enable_phone_gps(:'v1', 'v1');
select current_km as km_antes from public.vehicles where id = :'v1' \gset
reset role;
insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source) values (:'v1', :km_antes + 30, now(), 'manual');
set role authenticated;
select public.record_phone_trip(:'v1', 'viagem-0010', 30, now() - interval '30 minutes', now());
select pg_temp.assert((select current_km from public.vehicles where id = :'v1') < :km_antes + 60, 'trecho não contado duas vezes');

-- 5. Assistente: aceite e limite diário -------------------------------------------
select pg_temp.expect_error(format('select public.ai_reserve(%L)', :'v1'), 'CONSENT_REQUIRED');
insert into public.consents(user_id, kind, version, granted) values (auth.uid(), 'ai_assistant', 'v1', true);
select pg_temp.assert(public.ai_reserve(:'v1') = 9, 'primeira consulta do dia');
select count(public.ai_reserve(:'v1')) from generate_series(1, 9);
select pg_temp.expect_error(format('select public.ai_reserve(%L)', :'v1'), 'AI_DAILY_LIMIT');
select pg_temp.expect_error(format('select public.ai_refund(%L)', :'org_f'), 'permission denied');
select pg_temp.expect_error(format($q$insert into public.ai_consultations(org_id, vehicle_id, symptom, answer, model) values (%L, %L, 'barulho ao frear', '{}', 'x')$q$, :'org_f', :'v1'), 'permission denied');
reset role;
insert into public.ai_consultations(org_id, vehicle_id, user_id, symptom, answer, model) values (:'org_f', :'v1', '00000000-0000-0000-0000-0000000000f1', 'barulho ao frear', '{}', 'x') returning id as ai1 \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f4', false);
select pg_temp.assert((select count(*) from public.ai_consultations) = 0, 'consulta é privada da conta');
delete from public.ai_consultations where id = :'ai1';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select pg_temp.assert((select count(*) from public.ai_consultations) = 1, 'outra conta não apaga');
delete from public.ai_consultations where id = :'ai1';
select pg_temp.assert((select count(*) from public.ai_consultations) = 0, 'autora apaga');

-- 6. Comunicados e relatórios: só equipe -------------------------------------------
select pg_temp.expect_error($q$select public.admin_announcement_audience('all')$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select * from public.admin_growth_report()$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.admin_revenue_snapshot()$q$, 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f5', false);
select public.admin_announcement_audience('plan', 'fleet') as aud \gset
select pg_temp.assert(:aud = 3, 'segmento por plano: dona e dois motoristas');
select pg_temp.assert(public.admin_send_announcement('00000000-0000-4000-8000-0000000000aa', 'Manutenção programada', 'O sistema ficará fora do ar.', null, 'plan', 'fleet') = :aud, 'enviado');
select pg_temp.expect_error($q$select public.admin_send_announcement('00000000-0000-4000-8000-0000000000aa', 'Manutenção programada', 'O sistema ficará fora do ar.', null, 'plan', 'fleet')$q$, 'ALREADY_SENT');
select pg_temp.expect_error($q$select public.admin_send_announcement(gen_random_uuid(), 'Título', 'Mensagem teste', 'https://golpe.example', 'all')$q$, 'check');
select pg_temp.assert((select recipients = :aud from public.platform_announcements), 'histórico');
select pg_temp.assert((select count(*) from public.admin_growth_report(6)) = 6 and (select sum(users) from public.admin_growth_report(6)) > 0, 'crescimento');
select pg_temp.assert((select count(*) from public.admin_finance_report(6)) = 6, 'financeiro');
select pg_temp.assert(public.admin_revenue_snapshot() ? 'mrr_cents' and public.admin_delivery_stats(30) ? 'channels', 'situação');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
select pg_temp.assert((select count(*) from public.notifications where kind = 'system' and title = 'Manutenção programada') = 1, 'motorista recebeu o comunicado');

-- 7. Quem sai da conta deixa os veículos ---------------------------------------------
reset role;
select set_config('request.jwt.claim.sub', '', false);
delete from public.organization_members where org_id = :'org_f' and user_id in ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f3');
select pg_temp.assert(not exists (select 1 from public.vehicle_drivers where org_id = :'org_f' and (ends_on is null or ends_on > public.br_today())), 'períodos encerrados');
select pg_temp.assert(not exists (select 1 from public.driver_licenses where org_id = :'org_f'), 'CNH apagada');
\echo '  ✓ frota: planos, motoristas, painel, auditoria, API, telemetria, IA, comunicados e relatórios'
