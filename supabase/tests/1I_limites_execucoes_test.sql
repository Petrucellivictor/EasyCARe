-- Limites de abuso e registro da tarefa diária (migrations 20261231000200 e 0300).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-00000000d' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
create or replace function pg_temp.ask(p_v uuid, p_ws uuid) returns text language sql as $$
  select format('insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, created_at) values (%L, public.vehicle_org(%L), %L, auth.uid(), now() + interval ''2 days'', ''2020-01-01'')', p_v, p_v, p_ws)
$$;
create or replace function pg_temp.ask_many(p_v uuid, p_ws uuid[]) returns void language plpgsql as $$
declare w uuid; begin foreach w in array p_ws loop execute pg_temp.ask(p_v, w); end loop; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email) values (pg_temp.uid('001'), 'limite1@teste.local'), (pg_temp.uid('002'), 'limite2@teste.local'), (pg_temp.uid('003'), 'limite3@teste.local'), (pg_temp.uid('004'), 'limite4@teste.local');
update public.profiles set platform_role = 'admin' where id = pg_temp.uid('003');

-- ===== Pedidos LGPD ============================================================
set role authenticated;
select pg_temp.login('001');
insert into public.data_subject_requests(user_id, kind, status, details, response, resolved_by, resolved_at, created_at)
  values (auth.uid(), 'access', 'completed', repeat('á', 2000), 'forjada', auth.uid(), now(), '2020-01-01') returning id as d1 \gset
select pg_temp.assert((select status = 'open' and response is null and resolved_by is null and resolved_at is null and created_at > now() - interval '1 minute'
  from public.data_subject_requests where id = :'d1'), 'campos do tratamento e data não são da pessoa');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind) values (auth.uid(), 'access')$q$, 'DSR_ALREADY_OPEN');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind, details) values (auth.uid(), 'correction', repeat('a', 2001))$q$, 'DSR_DETAILS_TOO_LONG');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind) values (auth.uid(), 'correction'), (auth.uid(), 'correction')$q$, 'DSR_ALREADY_OPEN');
insert into public.data_subject_requests(user_id, kind) values (auth.uid(), 'deletion');
-- em nome de outra pessoa: recusa igual, tendo ela pedido aberto ou não
select pg_temp.login('002');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind) values (pg_temp.uid('001'), 'access')$q$, 'row-level security');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind) values (pg_temp.uid('001'), 'portability')$q$, 'row-level security');
insert into public.data_subject_requests(user_id, kind) values (auth.uid(), 'access');
-- em andamento ainda bloqueia; encerrado libera
select pg_temp.login('003');
update public.data_subject_requests set status = 'in_progress' where id = :'d1';
select pg_temp.login('001');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind) values (auth.uid(), 'access')$q$, 'DSR_ALREADY_OPEN');
select pg_temp.login('003');
update public.data_subject_requests set status = 'completed', response = 'Respondido por e-mail' where id = :'d1';
select pg_temp.assert((select resolved_by = pg_temp.uid('003') from public.data_subject_requests where id = :'d1'), 'equipe continua respondendo');
select pg_temp.login('001');
insert into public.data_subject_requests(user_id, kind) values (auth.uid(), 'access');
-- servidor grava como antes
reset role;
select pg_temp.login('');
set role service_role;
insert into public.data_subject_requests(user_id, kind, status, created_at) values (pg_temp.uid('001'), 'access', 'in_progress', '2025-01-01') returning id as d2 \gset
select pg_temp.assert((select status = 'in_progress' and created_at < '2025-02-01' from public.data_subject_requests where id = :'d2'), 'servidor define situação e data');
reset role;

-- ===== Agendamentos ============================================================
select org_id as org from public.organization_members where user_id = pg_temp.uid('001') \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'car', 'Fiat', 'Uno', 1000, pg_temp.uid('001')) returning id as v \gset
select public.change_org_plan(:'org', 'family'); -- aceita mais pessoas e não é frota
insert into public.organization_members(org_id, user_id, role) values (:'org', pg_temp.uid('002'), 'manager');
select array_agg(gen_random_uuid()) as shops from generate_series(1, 12) \gset
insert into public.workshops(id, name, status) select s, 'Oficina limite', 'approved' from unnest(:'shops'::uuid[]) s;
select (:'shops'::uuid[])[1] as w1, (:'shops'::uuid[])[2] as w2 \gset

set role authenticated;
select pg_temp.login('001');
select pg_temp.ask_many(:'v', array[:'w1', :'w1']::uuid[]);
select pg_temp.assert((select bool_and(created_at > now() - interval '1 minute') from public.appointments where vehicle_id = :'v'), 'data do pedido não é do cliente');
-- o limite do par vale para a conta, não só para a pessoa
select pg_temp.login('002');
select pg_temp.ask_many(:'v', array[:'w1']::uuid[]);
select pg_temp.expect_error(pg_temp.ask(:'v', :'w1'), 'APPOINTMENT_PENDING_LIMIT');
select pg_temp.login('001');
select pg_temp.expect_error(pg_temp.ask(:'v', :'w1'), 'APPOINTMENT_PENDING_LIMIT');
-- quem não é da conta não descobre que o limite foi atingido
select pg_temp.login('004');
select pg_temp.expect_error(pg_temp.ask(:'v', :'w1'), 'row-level security');
-- cancelar libera a vaga do par, mas segue contando no dia
select pg_temp.login('001');
update public.appointments set status = 'canceled', created_at = '2020-01-01' where vehicle_id = :'v' and requested_by = auth.uid();
select pg_temp.assert((select count(*) = 2 from public.appointments where requested_by = auth.uid() and created_at > now() - interval '1 hour'), 'alterar a data do pedido não funciona');
select pg_temp.ask_many(:'v', (:'shops'::uuid[])[2:9]);
select pg_temp.expect_error(pg_temp.ask(:'v', (:'shops'::uuid[])[10]), 'APPOINTMENT_DAILY_LIMIT');
-- outra pessoa da conta tem a própria contagem
select pg_temp.login('002');
select pg_temp.ask_many(:'v', array[:'w2']::uuid[]);
-- conta de frota: 30
reset role;
select pg_temp.login('');
select public.change_org_plan(:'org', 'fleet');
set role authenticated;
select pg_temp.login('001');
select pg_temp.ask_many(:'v', (:'shops'::uuid[])[3:12] || (:'shops'::uuid[])[3:12]);
select pg_temp.expect_error(pg_temp.ask(:'v', :'w2'), 'APPOINTMENT_DAILY_LIMIT');
-- passadas 24 horas, volta
reset role;
select pg_temp.login('');
update public.appointments set created_at = now() - interval '25 hours' where requested_by = pg_temp.uid('001');
set role authenticated;
select pg_temp.login('001');
select pg_temp.ask_many(:'v', array[:'w2']::uuid[]);
-- servidor não tem limite
reset role;
select pg_temp.login('');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) select :'v', :'org', :'w1', pg_temp.uid('001'), now() + interval '2 days' from generate_series(1, 5);

-- texto longo é recusado também fora do app
select pg_temp.expect_error($q$update public.appointments set description = repeat('x', 2001)$q$, 'APPOINTMENT_DESCRIPTION_TOO_LONG');

-- ===== Pedido LGPD: quem atende não reescreve ==================================
insert into public.data_subject_requests(user_id, kind, details) values (pg_temp.uid('002'), 'deletion', 'original') returning id as dsr \gset
update public.profiles set platform_role = 'support' where id = pg_temp.uid('003');
set role authenticated;
select pg_temp.login('003');
select pg_temp.expect_error(format('update public.data_subject_requests set created_at = %L where id = %L', '2020-01-01', :'dsr'), 'DSR_IMMUTABLE');
select pg_temp.expect_error(format('update public.data_subject_requests set details = %L where id = %L', 'outro', :'dsr'), 'DSR_IMMUTABLE');
update public.data_subject_requests set status = 'completed', response = 'feito' where id = :'dsr';
reset role;
select pg_temp.login('');
select pg_temp.assert((select status = 'completed' and response = 'feito' and details = 'original' from public.data_subject_requests where id = :'dsr'), 'suporte responde sem mudar o pedido');
update public.profiles set platform_role = 'user' where id = pg_temp.uid('003');

-- ===== Execuções da tarefa diária ==============================================
set role service_role;
insert into public.job_runs default values returning id as run \gset
update public.job_runs set finished_at = now(), ok = true, tasks = '{"maintenance":{"ok":true,"errors":0,"counts":{"vehicles":2}}}' where id = :run;
select pg_temp.assert((select ok from public.job_runs where id = :run), 'servidor grava e lê');
select pg_temp.expect_error($q$insert into public.job_runs(ok) values (true)$q$, 'check constraint');
delete from public.job_runs where id = :run;
reset role;
select pg_temp.assert((select relrowsecurity from pg_class where oid = 'public.job_runs'::regclass) and not exists (select 1 from pg_policies where tablename = 'job_runs' and permissive = 'PERMISSIVE'), 'RLS ligada e nenhuma política libera acesso');
set role authenticated;
select pg_temp.login('003');
select pg_temp.expect_error('select * from public.job_runs', 'permission denied');
select pg_temp.expect_error('insert into public.job_runs default values', 'permission denied');
select pg_temp.expect_error('delete from public.job_runs', 'permission denied');
set role anon;
select pg_temp.expect_error('select * from public.job_runs', 'permission denied');
reset role;
select pg_temp.login('');
\echo '  ✓ limites de pedidos LGPD e de agendamentos, registro da tarefa diária'
