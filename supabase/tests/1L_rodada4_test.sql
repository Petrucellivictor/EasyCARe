-- Resposta LGPD, contato antes da exclusão e suspensão de oficina (migration 20261231000700).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000fa0' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('01'), 'dono@rodada4.local', '{"full_name":"Dono"}'), (pg_temp.uid('02'), 'oficina@rodada4.local', '{"full_name":"Oficina"}'),
 (pg_temp.uid('03'), 'gestor@rodada4.local', '{"full_name":"Gestor"}'), (pg_temp.uid('04'), 'fora@rodada4.local', '{"full_name":"Fora"}'),
 (pg_temp.uid('05'), 'suporte@rodada4.local', '{"full_name":"Suporte"}'), (pg_temp.uid('06'), 'admin@rodada4.local', '{"full_name":"Admin"}'),
 (pg_temp.uid('07'), 'moderador@rodada4.local', '{"full_name":"Moderador"}'), (pg_temp.uid('08'), 'leitura@rodada4.local', '{"full_name":"Leitura"}'),
 (pg_temp.uid('09'), 'passado@rodada4.local', '{"full_name":"Passado"}'), (pg_temp.uid('10'), 'os@rodada4.local', '{"full_name":"Com OS"}'),
 (pg_temp.uid('11'), 'motorista@rodada4.local', '{"full_name":"Motorista"}');
update public.profiles set platform_role = 'support' where id = pg_temp.uid('05');
update public.profiles set platform_role = 'admin' where id = pg_temp.uid('06');
update public.profiles set platform_role = 'moderator' where id = pg_temp.uid('07');
select id as org from public.organizations where owner_id = pg_temp.uid('01') \gset
select id as org9 from public.organizations where owner_id = pg_temp.uid('09') \gset
select id as org10 from public.organizations where owner_id = pg_temp.uid('10') \gset
select public.change_org_plan(:'org', 'fleet');
insert into public.organization_members(org_id, user_id, role) values (:'org', pg_temp.uid('03'), 'manager'), (:'org', pg_temp.uid('08'), 'viewer'), (:'org', pg_temp.uid('11'), 'driver');

-- ===== 3. Resposta LGPD =====
set role authenticated;
select pg_temp.login('01');
insert into public.data_subject_requests(user_id, kind, contacted_at, contacted_by) values (auth.uid(), 'access', now(), pg_temp.uid('05')) returning id as acc \gset
insert into public.data_subject_requests(user_id, kind, contacted_at, contacted_by) values (auth.uid(), 'deletion', now(), pg_temp.uid('05')) returning id as del \gset
select pg_temp.assert((select bool_and(contacted_at is null and contacted_by is null) from public.data_subject_requests where user_id = auth.uid()), 'titular não forja o contato');
select pg_temp.login('05');
select pg_temp.expect_error(format('update public.data_subject_requests set response = repeat(''a'', 4001) where id = %L', :'acc'), 'DSR_RESPONSE_TOO_LONG');
select pg_temp.expect_error(format('update public.data_subject_requests set contacted_at = now() where id = %L', :'acc'), 'DSR_CONTACT_INVALID');
update public.data_subject_requests set status = 'completed', response = repeat('a', 3999) || 'Z' where id = :'acc';
select pg_temp.expect_error(format('update public.data_subject_requests set response = ''outra'' where id = %L', :'acc'), 'DSR_CLOSED');
select pg_temp.login('01');
select pg_temp.assert((select char_length(response) = 4000 and response like '%Z' from public.data_subject_requests where id = :'acc'), 'titular lê a resposta inteira');
update public.data_subject_requests set response = 'x', contacted_at = now() where user_id = auth.uid();
select pg_temp.assert((select count(*) from public.data_subject_requests where response = 'x' or contacted_at is not null) = 0, 'titular não altera o pedido');
-- nem gestor da mesma conta, nem estranho, nem moderador
select pg_temp.login('03');
select pg_temp.assert((select count(*) from public.data_subject_requests where user_id = pg_temp.uid('01')) = 0, 'gestor da conta não lê');
select pg_temp.login('04');
select pg_temp.assert((select count(*) from public.data_subject_requests) = 0, 'outra pessoa não lê');
select pg_temp.login('07');
select pg_temp.assert((select count(*) from public.data_subject_requests) = 0, 'moderador não lê');
set role anon;
select pg_temp.assert((select count(*) from public.data_subject_requests) = 0, 'visitante não lê');

-- contato antes da exclusão: banco carimba quem e quando, e só uma vez
reset role;
select pg_temp.login('');
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L, %L, ''feito'')', pg_temp.uid('01'), pg_temp.uid('06'), :'del'), 'DSR_CONTACT_REQUIRED');
select pg_temp.assert((select email = 'dono@rodada4.local' from auth.users where id = pg_temp.uid('01')), 'recusa não apaga o e-mail');
set role authenticated;
select pg_temp.login('05');
select pg_temp.expect_error(format('update public.data_subject_requests set status = ''completed'' where id = %L', :'del'), 'DSR_DELETION_ONLY_BY_SYSTEM');
update public.data_subject_requests set contacted_at = '2020-01-01', contacted_by = pg_temp.uid('06') where id = :'del';
select pg_temp.assert((select contacted_at > now() - interval '1 minute' and contacted_by = auth.uid() from public.data_subject_requests where id = :'del'), 'carimbo do banco');
select pg_temp.expect_error(format('update public.data_subject_requests set contacted_at = null where id = %L', :'del'), 'DSR_CONTACT_INVALID');

-- ===== 4. Suspender oficina =====
select pg_temp.login('02');
select public.create_workshop('Oficina Rodada 4', null, null, null, null, null, null, null, 'Recife', 'PE', null, null, '{}', '{car}') as ws \gset
select pg_temp.expect_error(format('select public.set_workshop_status(%L, ''approved'')', :'ws'), 'FORBIDDEN');
select pg_temp.login('07');
select pg_temp.expect_error(format('select public.set_workshop_status(%L, ''suspended'', ''motivo longo'')', :'ws'), 'FORBIDDEN');
set role anon;
select pg_temp.expect_error(format('select public.set_workshop_status(%L, ''approved'')', :'ws'), 'permission denied');
set role authenticated;
select pg_temp.login('05');
select public.set_workshop_status(:'ws', 'approved');
select pg_temp.assert((select status = 'approved' from public.workshops where id = :'ws'), 'suporte aprova');
reset role;
select pg_temp.login('');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km) values
 (:'org', pg_temp.uid('01'), 'car', 'Marca', 'Um', 1000), (:'org9', pg_temp.uid('09'), 'car', 'Marca', 'Nove', 1000), (:'org10', pg_temp.uid('10'), 'car', 'Marca', 'Dez', 1000);
select id as v from public.vehicles where org_id = :'org' \gset
select id as v9 from public.vehicles where org_id = :'org9' \gset
select id as v10 from public.vehicles where org_id = :'org10' \gset
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (:'v', :'org', :'ws', pg_temp.uid('11'), now() + interval '3 days') returning id as ap \gset
update public.appointments set status = 'confirmed', confirmed_start = requested_start where id = :'ap';
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (:'v9', :'org9', :'ws', pg_temp.uid('09'), now() + interval '3 days') returning id as ap9 \gset
update public.appointments set status = 'canceled' where id = :'ap9';
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v10', :'ws', 'basic', pg_temp.uid('10'));
set role authenticated;
select pg_temp.login('02');
select public.open_service_order(:'ws', :'v10', null, 1000, 'Revisão') as so \gset

select pg_temp.login('06');
select pg_temp.expect_error(format('select public.set_workshop_status(%L, ''suspended'')', :'ws'), 'REASON_REQUIRED');
select pg_temp.expect_error(format('select public.set_workshop_status(%L, ''suspended'', ''  abc   '')', :'ws'), 'REASON_REQUIRED');
-- por fora da função também não passa, nem para a equipe nem para a chave de serviço
select pg_temp.expect_error(format('update public.workshops set status = ''suspended'' where id = %L', :'ws'), 'REASON_REQUIRED');
select public.admin_log_action('workshop.suspended', 'workshops', :'ws', '{"reason":"motivo avulso"}');
select pg_temp.expect_error(format('update public.workshops set status = ''suspended'' where id = %L', :'ws'), 'REASON_REQUIRED');
reset role;
select pg_temp.login('');
set role service_role;
select pg_temp.expect_error(format('update public.workshops set status = ''suspended'' where id = %L', :'ws'), 'REASON_REQUIRED');
reset role;
delete from public.notifications;
set role authenticated;
select pg_temp.login('06');
select pg_temp.assert(public.set_workshop_status(:'ws', 'suspended', 'Documento XPTO vencido') = 4, 'avisa dono, gestor e motorista que pediu, mais o dono da OS');
select pg_temp.assert(public.set_workshop_status(:'ws', 'suspended', 'Documento XPTO vencido') is null, 'repetir não muda nada');
select pg_temp.assert(exists (select 1 from public.audit_logs where action = 'workshop.suspended' and entity_id = :'ws' and actor_id = auth.uid() and metadata ->> 'reason' = 'Documento XPTO vencido' and metadata ->> 'customers_notified' = '4'), 'auditoria com motivo');
reset role;
select pg_temp.assert((select array_agg(right(user_id::text, 2) order by user_id) = array['01','02','03','10','11'] from public.notifications), 'quem recebe: só atendimento em aberto e a oficina, uma vez cada');
select pg_temp.assert(not exists (select 1 from public.notifications where title || body like '%XPTO%'), 'motivo interno não vai nos avisos');
select pg_temp.assert((select status = 'confirmed' from public.appointments where id = :'ap') and (select status <> 'canceled' from public.service_orders where id = :'so'), 'nada é cancelado');
-- o cliente continua vendo a oficina e a situação; quem não é cliente não vê
set role authenticated;
select pg_temp.login('01');
select pg_temp.assert((select status = 'suspended' and to_jsonb(w)::text not like '%XPTO%' from public.workshops w where id = :'ws'), 'cliente com agendamento');
select pg_temp.assert((select count(*) from public.audit_logs where action = 'workshop.suspended') = 0, 'cliente não lê o motivo');
select pg_temp.expect_error(format('insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (%L, %L, %L, auth.uid(), now() + interval ''4 days'')', :'v', :'org', :'ws'), 'WORKSHOP_NOT_AVAILABLE');
select pg_temp.login('10');
select pg_temp.assert((select status = 'suspended' from public.workshops where id = :'ws'), 'cliente com OS');
select pg_temp.login('02');
select pg_temp.assert((select count(*) from public.audit_logs where action = 'workshop.suspended') = 0, 'oficina não lê o motivo');
select pg_temp.expect_error(format('update public.workshops set status = ''approved'' where id = %L', :'ws'), 'FORBIDDEN_STATUS_CHANGE');
select pg_temp.login('04');
select pg_temp.assert((select count(*) from public.workshops where id = :'ws') = 0, 'estranho não vê');
set role anon;
select pg_temp.assert((select count(*) from public.workshops where id = :'ws') = 0, 'visitante não vê');
-- reativar avisa a oficina, e só ela
reset role;
delete from public.notifications;
set role authenticated;
select pg_temp.login('05');
select public.set_workshop_status(:'ws', 'approved');
reset role;
select pg_temp.assert((select count(*) = 1 and bool_and(user_id = pg_temp.uid('02') and title = 'Oficina reativada') from public.notifications), 'reativação');
select pg_temp.assert(exists (select 1 from public.audit_logs where action = 'workshop.unsuspended' and entity_id = :'ws'), 'reativação auditada');

-- exclusão depois do contato: sai o e-mail e a resposta dos outros pedidos; fica a prova
select pg_temp.login('');
delete from public.organization_members where org_id = :'org' and role <> 'owner';
select public.anonymize_user(pg_temp.uid('01'), pg_temp.uid('06'), :'del', 'Conta excluída como pedido.');
select pg_temp.assert((select response = 'Conta excluída como pedido.' and contacted_by = pg_temp.uid('05') and status = 'completed' from public.data_subject_requests where id = :'del'), 'prova do atendimento');
select pg_temp.assert((select response not like '%aaa%' from public.data_subject_requests where id = :'acc'), 'resposta anterior sai');
select pg_temp.assert(not exists (select 1 from auth.users where email = 'dono@rodada4.local'), 'e-mail sai do banco');
\echo '  ✓ rodada 4: resposta LGPD só do titular, contato antes da exclusão e suspensão de oficina com motivo e avisos'
