-- Um aviso não lido por item e totais do histórico (migration 20261231000800).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000fb0' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
-- Aviso como a tarefa diária grava
create or replace function pg_temp.avisa(p_n text, p_org uuid, p_schedule uuid, p_deadline uuid, p_key text, p_data jsonb default '{}') returns void language sql as $$
  insert into public.notifications(user_id, org_id, schedule_id, deadline_id, kind, title, body, dedupe_key, data)
  values (pg_temp.uid(p_n), p_org, p_schedule, p_deadline, case when p_schedule is null then 'document_expiring' else 'maintenance_due' end::public.notification_kind, p_key, 'x', p_key, p_data);
$$;
create or replace function pg_temp.nao_lidos(p_n text) returns int language sql as $$
  select count(*)::int from public.notifications where user_id = pg_temp.uid(p_n) and read_at is null and item_key is not null
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('01'), 'dono@rodada5.local', '{"full_name":"Dono"}'), (pg_temp.uid('02'), 'gestor@rodada5.local', '{"full_name":"Gestor"}'),
 (pg_temp.uid('03'), 'fora@rodada5.local', '{"full_name":"Fora"}'), (pg_temp.uid('04'), 'motorista@rodada5.local', '{"full_name":"Motorista"}');
select id as org from public.organizations where owner_id = pg_temp.uid('01') \gset
select public.change_org_plan(:'org', 'fleet');
insert into public.organization_members(org_id, user_id, role) values (:'org', pg_temp.uid('02'), 'manager'), (:'org', pg_temp.uid('04'), 'driver');
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'car', 'Fiat', 'Uno', 50000, pg_temp.uid('01')) returning id as v \gset
select id as oleo from public.maintenance_catalog where is_active order by sort_order limit 1 \gset
select id as outro, system as outro_sys from public.maintenance_catalog c where is_active and system <> (select system from public.maintenance_catalog where id = :'oleo') order by sort_order limit 1 \gset
insert into public.maintenance_schedules(vehicle_id, catalog_id, cycle_key) values (:'v', :'oleo', 'c1') returning id as s1 \gset
insert into public.maintenance_schedules(vehicle_id, catalog_id, cycle_key) values (:'v', :'outro', 'c1') returning id as s2 \gset
select 'maint:' || pg_temp.uid('01') || ':' || :'s1' as k1, 'maint:' || pg_temp.uid('02') || ':' || :'s1' as k2, 'maint:' || pg_temp.uid('01') || ':' || :'s2' as k3 \gset

-- ===== 1. O novo substitui o anterior, por pessoa e por item =====
select pg_temp.avisa('02', :'org', :'s1', null, :'k2' || ':c1:d30');
select pg_temp.avisa('01', :'org', :'s2', null, :'k3' || ':c1:d30');
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':c1:d30');
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':c1:d15');
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':c1:overdue:0');
select pg_temp.assert(pg_temp.nao_lidos('01') = 2 and pg_temp.nao_lidos('02') = 1, 'um não lido por item, sem mexer no aviso do gestor');
select pg_temp.assert((select count(*) from public.notifications where item_key = :'k1') = 3, 'histórico de avisos preservado');
select pg_temp.assert((select dedupe_key from public.notifications where item_key = :'k1' and read_at is null) = :'k1' || ':c1:overdue:0', 'fica o mais novo');
-- repetir um gatilho antigo falha como antes (sem novo e-mail) e não marca o atual como lido
select pg_temp.expect_error(format('select pg_temp.avisa(''01'', %L, %L, null, %L)', :'org', :'s1', :'k1' || ':c1:d30'), 'uq_notifications_dedupe');
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'repetição desfeita por inteiro');
-- avisos sem item (conversa, agendamento, comunicado) continuam se somando
insert into public.notifications(user_id, kind, title, body, dedupe_key) values
 (pg_temp.uid('01'), 'chat', 'a', 'x', null), (pg_temp.uid('01'), 'chat', 'b', 'x', null),
 (pg_temp.uid('01'), 'appointment', 'c', 'x', 'appt-reminder:a:b:1'), (pg_temp.uid('01'), 'appointment', 'd', 'x', 'appt-reminder:a:b:2');
select pg_temp.assert((select count(*) from public.notifications where user_id = pg_temp.uid('01') and read_at is null and item_key is null) = 4, 'outros avisos intactos');

-- a pessoa marca como lido e nada mais; estranho não alcança
set role authenticated;
select pg_temp.login('01');
select pg_temp.expect_error('update public.notifications set title = ''x''', 'permission denied');
select pg_temp.expect_error('update public.notifications set dedupe_key = ''maint:outra''', 'permission denied');
select pg_temp.expect_error('update public.notifications set item_key = null', 'permission denied');
select pg_temp.login('03');
with u as (update public.notifications set read_at = now() returning 1) select pg_temp.assert((select count(*) from u) = 0, 'estranho não marca');
reset role;

-- ===== Serviço registrado e anulado =====
set role authenticated;
select pg_temp.login('01');
select public.record_maintenance(:'v', 'Óleo', public.br_today(), 50000, 'self', array[:'oleo']::uuid[]) as rec \gset
reset role;
select pg_temp.assert(pg_temp.nao_lidos('01') = 1 and pg_temp.nao_lidos('02') = 0, 'registro resolve o item para a conta toda, e só ele');
update public.maintenance_schedules set cycle_key = 'c2' where id = :'s1';
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':c2:d30');
-- serviço mais antigo não muda o plano
set role authenticated;
select public.record_maintenance(:'v', 'Óleo antigo', public.br_today() - 400, 40000, 'self', array[:'oleo']::uuid[]);
reset role;
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'serviço antigo não resolve o aviso atual');
-- segundo registro igual ao que já vale (mesma data e km) também não resolve
set role authenticated;
select public.record_maintenance(:'v', 'Óleo repetido', public.br_today(), 50000, 'self', array[:'oleo']::uuid[]) as rep \gset
reset role;
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'registro repetido não resolve o aviso atual');
update public.maintenance_records set voided_at = now(), void_reason = 'repetido' where id = :'rep';
-- aviso do ciclo anterior, gravado pela tarefa diária depois do registro, não entra
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':c1:overdue:1');
select pg_temp.assert(not exists (select 1 from public.notifications where dedupe_key = :'k1' || ':c1:overdue:1') and pg_temp.nao_lidos('01') = 2, 'ciclo antigo recusado sem mexer no atual');
-- recalcular sem mudar o ciclo não mexe nos avisos
update public.maintenance_schedules set computed_at = now(), cycle_key = 'c2' where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'recalcular não resolve');
set role authenticated;
select public.void_maintenance_record(:'rec', 'registro errado');
reset role;
update public.maintenance_schedules set cycle_key = 'c1', status = 'overdue', remaining_days = -3 where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 2 and pg_temp.nao_lidos('02') = 1, 'anular reabre um aviso por pessoa');
select pg_temp.assert((select dedupe_key from public.notifications where item_key = :'k1' and read_at is null) = :'k1' || ':c1:overdue:0', 'volta o último aviso do ciclo restaurado');
select pg_temp.assert((select count(*) from public.notifications where item_key = :'k1') = 4, 'nenhum aviso novo');
select pg_temp.expect_error(format('select pg_temp.avisa(''01'', %L, %L, null, %L)', :'org', :'s1', :'k1' || ':c1:overdue:0'), 'uq_notifications_dedupe');
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'a tarefa diária não reenvia nem perde o aviso reaberto');
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':c1:overdue:1');
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'o próximo substitui o reaberto');
update public.maintenance_schedules set is_enabled = false where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'item desligado do plano');
update public.maintenance_schedules set is_enabled = true where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'item religado');
-- aviso que deixou de valer não volta (vencido que não está mais vencido); por km vale o que falta
update public.maintenance_schedules set cycle_key = 'c2', status = 'ok', remaining_days = 300 where id = :'s1';
update public.maintenance_schedules set cycle_key = 'c1', status = 'soon', remaining_days = 12 where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'vencido não volta com o item no prazo');
update public.maintenance_schedules set cycle_key = 'k1', remaining_km = 400, remaining_days = null where id = :'s1';
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':k1:km500');
update public.maintenance_schedules set cycle_key = 'k2' where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'ciclo novo por km');
update public.maintenance_schedules set cycle_key = 'k1', remaining_km = 700 where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'faltando mais que a faixa, não volta');
update public.maintenance_schedules set cycle_key = 'k2' where id = :'s1';
update public.maintenance_schedules set cycle_key = 'k1', remaining_km = 300 where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'dentro da faixa de km, volta');
-- registrar e anular sem a previsão ser recalculada no meio
update public.maintenance_schedules set baseline_date = public.br_today() - 400, baseline_km = 40000 where id = :'s1';
set role authenticated;
select public.record_maintenance(:'v', 'Engano', public.br_today(), 50000, 'self', array[:'oleo']::uuid[]) as eng \gset
reset role;
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'engano resolveu');
select pg_temp.avisa('01', :'org', :'s1', null, :'k1' || ':k1:km200');
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'com serviço mais novo que a previsão, o aviso não entra');
set role authenticated;
select public.void_maintenance_record(:'eng', 'engano');
reset role;
select pg_temp.assert(pg_temp.nao_lidos('01') = 2, 'anular devolve o aviso sem depender do recálculo');
-- quem saiu da conta não recebe de volta
select pg_temp.avisa('02', :'org', :'s1', null, :'k2' || ':k1:km500');
update public.maintenance_schedules set cycle_key = 'k2' where id = :'s1';
update public.organization_members set role = 'viewer' where user_id = pg_temp.uid('02') and org_id = :'org';
update public.maintenance_schedules set cycle_key = 'k1' where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 2 and pg_temp.nao_lidos('02') = 0, 'só volta para quem ainda cuida do veículo');
update public.organization_members set role = 'manager' where user_id = pg_temp.uid('02') and org_id = :'org';
update public.maintenance_schedules set is_enabled = false where id = :'s1';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'fim do item');

-- ===== Prazos: concluir, renovar, corrigir a data, cancelar =====
set role authenticated;
select pg_temp.login('01');
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (:'v', :'org', 'ipva', 'IPVA', public.br_today() + 5) returning id as d1 \gset
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (:'v', :'org', 'insurance', 'Seguro', public.br_today() + 5) returning id as d2 \gset
reset role;
select pg_temp.avisa(p, :'org', null, d::uuid, 'deadline:' || pg_temp.uid(p) || ':' || d || ':' || (public.br_today() + 5) || ':' || c)
  from (values ('01'), ('02')) a(p), (values (:'d1'), (:'d2')) b(d), (values ('d30'), ('d7')) e(c);
select pg_temp.assert(pg_temp.nao_lidos('01') = 3 and pg_temp.nao_lidos('02') = 2, 'um por prazo e por pessoa');
set role authenticated;
select public.complete_deadline(:'d1', public.br_today() + 370);
reset role;
select pg_temp.assert(pg_temp.nao_lidos('01') = 2 and pg_temp.nao_lidos('02') = 1, 'concluir e renovar resolve para todos');
update public.vehicle_deadlines set notes = 'apólice' where id = :'d2';
select pg_temp.assert(pg_temp.nao_lidos('02') = 1, 'anotar não resolve');
update public.vehicle_deadlines set due_on = due_on + 60 where id = :'d2';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1 and pg_temp.nao_lidos('02') = 0, 'corrigir a data resolve o aviso da data errada');
select pg_temp.avisa('01', :'org', null, :'d2', 'deadline:' || pg_temp.uid('01') || ':' || :'d2' || ':' || (public.br_today() + 5) || ':d1');
select pg_temp.assert(pg_temp.nao_lidos('01') = 1, 'aviso da data antiga não entra');
update public.vehicle_deadlines set due_on = due_on - 60 where id = :'d2';
select pg_temp.assert(pg_temp.nao_lidos('01') = 2 and pg_temp.nao_lidos('02') = 1, 'data de volta: o aviso volta para cada pessoa');
update public.vehicle_deadlines set completed_at = now() where id = :'d2';
select pg_temp.assert(pg_temp.nao_lidos('01') = 1 and pg_temp.nao_lidos('02') = 0, 'prazo concluído não reabre');

-- ===== CNH =====
insert into public.driver_licenses(org_id, user_id, category, expires_on) values (:'org', pg_temp.uid('04'), 'B', public.br_today() + 5);
select pg_temp.avisa(p, :'org', null, null, 'cnh:' || pg_temp.uid(p) || ':' || :'org' || ':' || pg_temp.uid('04') || ':' || (public.br_today() + 5) || ':' || c, jsonb_build_object('driver_id', pg_temp.uid('04')))
  from (values ('02'), ('04')) a(p), (values ('d30'), ('d7')) e(c);
select pg_temp.assert(pg_temp.nao_lidos('02') = 1 and pg_temp.nao_lidos('04') = 1, 'um aviso de CNH por pessoa');
update public.driver_licenses set category = 'AB' where user_id = pg_temp.uid('04');
select pg_temp.assert(pg_temp.nao_lidos('04') = 1, 'mudar a categoria não resolve');
update public.driver_licenses set expires_on = public.br_today() + 1800 where user_id = pg_temp.uid('04');
select pg_temp.assert(pg_temp.nao_lidos('02') = 0 and pg_temp.nao_lidos('04') = 0, 'renovar a CNH resolve');
update public.driver_licenses set expires_on = public.br_today() + 5 where user_id = pg_temp.uid('04');
select pg_temp.assert(pg_temp.nao_lidos('02') = 1 and pg_temp.nao_lidos('04') = 1, 'data da CNH de volta');
delete from public.driver_licenses where user_id = pg_temp.uid('04');
select pg_temp.assert(pg_temp.nao_lidos('02') = 0 and pg_temp.nao_lidos('04') = 0, 'CNH retirada');
-- funções internas fora do alcance da API
set role authenticated;
select pg_temp.expect_error('select public.reopen_alerts(''maint'', ''x'', null, ''c'', 0, 0, true)', 'permission denied');
select pg_temp.expect_error('select public.reopen_schedule_alerts(null)', 'permission denied');
reset role;

-- ===== 3. Totais com 1.080 registros =====
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'car', 'VW', 'Gol', 90000, pg_temp.uid('01')) returning id as v2 \gset
insert into public.maintenance_records(vehicle_id, org_id, title, performed_at, km, performer_type, labor_cost_cents, parts_cost_cents)
select :'v2', :'org', 'Serviço ' || g, date '2025-01-01' + g % 365, 1000 + g, 'self', g, 1 from generate_series(1, 1080) g;
insert into public.maintenance_record_items(record_id, catalog_id) select id, case when km % 2 = 0 then :'outro'::uuid else :'oleo'::uuid end from public.maintenance_records where vehicle_id = :'v2';
insert into public.maintenance_record_items(record_id, catalog_id) select id, :'outro' from public.maintenance_records where vehicle_id = :'v2' and km = 1001;
update public.maintenance_records set voided_at = now(), void_reason = 'teste' where vehicle_id = :'v2' and km = 2080;
set role authenticated;
select pg_temp.login('02');
select pg_temp.assert((select records = 1080 and voided = 1 and total_cents = 1080 * 1081 / 2 + 1080 - 1081 from public.history_totals(:'org', :'v2')), 'total de 1.080 registros, sem o anulado');
select pg_temp.assert((select records = 541 and voided = 1 from public.history_totals(:'org', :'v2', p_system => :'outro_sys')), 'filtro por sistema usa qualquer item do serviço');
select pg_temp.assert((select records = 1 from public.history_totals(:'org', :'v2', '2025-01-02', '2025-01-02', null, 'serviço 731')), 'período e busca');
select pg_temp.login('03');
select pg_temp.assert((select records = 0 and total_cents = 0 from public.history_totals(:'org')), 'estranho não soma nada');
select pg_temp.assert(not (:'org'::uuid = any (public.my_org_ids())) and (select count(*) from public.maintenance_records where org_id = :'org') = 0
  and (select count(*) from public.maintenance_record_items i where i.catalog_id = :'outro') = 0, 'estranho não lê registros nem itens');
-- a segunda etapa continua valendo na lista de contas
reset role;
insert into auth.mfa_factors(user_id, status) values (pg_temp.uid('02'), 'verified');
set role authenticated;
select pg_temp.login('02');
select set_config('request.jwt.claim.aal', 'aal1', false);
select pg_temp.assert(public.my_org_ids() = '{}' and (select records = 0 from public.history_totals(:'org')), 'sem a segunda etapa não lê');
select pg_temp.login('02');
select pg_temp.assert((select records > 1080 from public.history_totals(:'org')), 'com a segunda etapa lê');
reset role;
set role anon;
select pg_temp.expect_error(format('select * from public.history_totals(%L)', :'org'), 'permission denied');
reset role;
\echo '  ✓ rodada 5: um aviso não lido por item, resolvido com o serviço, o prazo ou a CNH, e totais de 1.080 registros'
