-- Correções da auditoria (migration 0500). Cada bloco tenta o ataque com o papel real (authenticated/anon).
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
-- aal2 em toda sessão: a exigência de duas etapas é testada em outro arquivo.
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else '00000000-0000-4000-8000-0000000b0' || p_n end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-4000-8000-0000000b0001', 'dono@corr.local',    '{"full_name":"Dono Silva"}'),
 ('00000000-0000-4000-8000-0000000b0002', 'oficina@corr.local', '{"full_name":"Dona Oficina"}'),
 ('00000000-0000-4000-8000-0000000b0003', 'vitima@corr.local',  '{"full_name":"Vítima"}'),
 ('00000000-0000-4000-8000-0000000b0004', 'leitor@corr.local',  '{"full_name":"Só Leitura"}'),
 ('00000000-0000-4000-8000-0000000b0005', 'admin@corr.local',   '{"full_name":"Equipe"}'),
 ('00000000-0000-4000-8000-0000000b0006', 'mecanico@corr.local','{"full_name":"Mecânico"}');
update public.profiles set platform_role = 'admin' where id = '00000000-0000-4000-8000-0000000b0005';
select id as org from public.organizations where owner_id = '00000000-0000-4000-8000-0000000b0001' \gset
select id as org3 from public.organizations where owner_id = '00000000-0000-4000-8000-0000000b0003' \gset
select public.change_org_plan(:'org', 'fleet');
insert into public.organization_members(org_id, user_id, role) values (:'org', '00000000-0000-4000-8000-0000000b0004', 'viewer');
update public.profiles set phone = '11988887777' where id = '00000000-0000-4000-8000-0000000b0001';
set role authenticated;
select pg_temp.login('001');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, plate, current_km, is_demo) values (:'org', auth.uid(), 'car', 'Fiat', 'Uno', 'COR1A11', 10000, true) returning id as v \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km, current_km_updated_at) values (:'org', auth.uid(), 'car', 'Fiat', 'Mobi', 10000, '2090-01-01') returning id as v2 \gset

-- ===== C1: ninguém entra em conta ou oficina sem aceitar =====================
select pg_temp.expect_error(format($q$insert into public.organization_members(org_id, user_id, role) values (%L, '00000000-0000-4000-8000-0000000b0003', 'viewer')$q$, :'org'), 'permission denied');
select pg_temp.expect_error(format($q$update public.organization_members set user_id = '00000000-0000-4000-8000-0000000b0003' where org_id = %L$q$, :'org'), 'permission denied');
update public.organization_members set role = 'driver' where org_id = :'org' and user_id = '00000000-0000-4000-8000-0000000b0004';
select pg_temp.assert((select role from public.organization_members where org_id = :'org' and user_id = '00000000-0000-4000-8000-0000000b0004') = 'driver', 'dono ainda muda o papel');
select pg_temp.expect_error(format($q$update public.organization_members set role = 'owner' where org_id = %L and user_id = '00000000-0000-4000-8000-0000000b0004'$q$, :'org'), 'row-level security');
update public.organization_members set role = 'viewer' where org_id = :'org' and user_id = '00000000-0000-4000-8000-0000000b0004';
select pg_temp.assert((select count(*) from public.profiles where id = '00000000-0000-4000-8000-0000000b0003') = 0, 'nome e telefone de terceiro não aparecem');

select pg_temp.login('002');
select public.create_workshop('Oficina Correções', 'Correções Ltda', '55444333000122', '1133330000', null, null, null, null, 'Campinas', 'SP', null, null, '{}', '{car}') as ws \gset
select pg_temp.expect_error(format($q$insert into public.workshop_employees(workshop_id, user_id, role) values (%L, '00000000-0000-4000-8000-0000000b0003', 'mechanic')$q$, :'ws'), 'permission denied');
select pg_temp.expect_error(format($q$update public.workshop_employees set user_id = '00000000-0000-4000-8000-0000000b0003' where workshop_id = %L$q$, :'ws'), 'permission denied');
select pg_temp.expect_error(format($q$select public.invite_workshop_employee(%L, 'x@corr.local', 'owner', repeat('a', 64))$q$, :'ws'), 'INVALID_ROLE');
select public.invite_workshop_employee(:'ws', 'Mecanico@Corr.local', 'mechanic', repeat('a', 64));
select pg_temp.expect_error(format($q$select public.invite_workshop_employee(%L, 'mecanico@corr.local', 'mechanic', repeat('b', 64))$q$, :'ws'), 'uq_ws_invite_pending');
select pg_temp.assert((select count(*) from public.workshop_team(:'ws')) = 1, 'convidado não aparece na equipe antes de aceitar');
select pg_temp.expect_error('select token_hash from public.workshop_invitations', 'permission denied');
select pg_temp.expect_error(format($q$insert into public.workshop_invitations(workshop_id, email, role, token_hash, invited_by) values (%L, 'a@b.cc', 'mechanic', repeat('c', 64), auth.uid())$q$, :'ws'), 'permission denied');
select pg_temp.login('003');
select pg_temp.expect_error($q$select public.accept_workshop_invitation(repeat('a', 64))$q$, 'INVITE_EMAIL_MISMATCH');
select pg_temp.expect_error($q$select public.accept_workshop_invitation(repeat('f', 64))$q$, 'INVITE_NOT_FOUND');
select pg_temp.assert((select count(id) from public.workshop_invitations) = 0, 'convites só para o responsável');
select pg_temp.login('006');
select pg_temp.assert(public.accept_workshop_invitation(repeat('a', 64)) = :'ws', 'convite aceito');
select pg_temp.expect_error($q$select public.accept_workshop_invitation(repeat('a', 64))$q$, 'INVITE_USED');
select pg_temp.expect_error(format($q$select public.invite_workshop_employee(%L, 'y@corr.local', 'mechanic', repeat('d', 64))$q$, :'ws'), 'FORBIDDEN');
update public.workshop_employees set role = 'manager' where workshop_id = :'ws' and user_id = auth.uid();
select pg_temp.login('002');
select pg_temp.assert((select role from public.workshop_employees where workshop_id = :'ws' and user_id = '00000000-0000-4000-8000-0000000b0006') = 'mechanic', 'mecânico não se promove');
select pg_temp.expect_error(format($q$select public.invite_workshop_employee(%L, 'mecanico@corr.local', 'manager', repeat('d', 64))$q$, :'ws'), 'ALREADY_MEMBER');
select public.invite_workshop_employee(:'ws', 'vencido@corr.local', 'attendant', repeat('e', 64)) as inv \gset
reset role;
update public.workshop_invitations set expires_at = now() - interval '1 minute' where id = :'inv';
update auth.users set email = 'vencido@corr.local' where id = '00000000-0000-4000-8000-0000000b0003';
set role authenticated;
select pg_temp.login('003');
select pg_temp.expect_error($q$select public.accept_workshop_invitation(repeat('e', 64))$q$, 'INVITE_EXPIRED');
reset role;
update auth.users set email = 'vitima@corr.local' where id = '00000000-0000-4000-8000-0000000b0003';

-- visitante: sem autoria, com o que a página pública usa
select pg_temp.login('');
update public.workshops set status = 'approved' where id = :'ws';
set role anon;
select pg_temp.expect_error('select created_by from public.workshops', 'permission denied');
select pg_temp.expect_error('select cnpj from public.workshops', 'permission denied');
select pg_temp.expect_error('select author_id from public.reviews', 'permission denied');
select pg_temp.assert((select count(id) from public.workshops where id = :'ws' and city = 'Campinas') = 1, 'visitante lê oficina aprovada');
select count(rating) from public.reviews;
select pg_temp.assert((select workshop_name from public.workshop_invitation_preview(repeat('e', 64))) = 'Oficina Correções', 'prévia do convite');
select pg_temp.expect_error($q$select public.accept_workshop_invitation(repeat('e', 64))$q$, 'permission denied');

-- ===== B1: funções internas fechadas =========================================
select pg_temp.expect_error(format('select public.vehicle_org(%L)', :'v'), 'permission denied');
select pg_temp.expect_error(format('select public.org_member_count(%L)', :'org'), 'permission denied');
select pg_temp.expect_error(format('select public.org_current_plan(%L)', :'org'), 'permission denied');
select pg_temp.expect_error(format('select public.org_storage_used_bytes(%L)', :'org'), 'permission denied');
reset role;
select pg_temp.assert(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
  and p.proname <> 'tg_require_mfa' and has_function_privilege('authenticated', p.oid, 'execute')), 'gatilhos não são chamáveis pela API');
select pg_temp.assert(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proconfig is null
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')), 'B8: toda função tem search_path fixo');
set role authenticated;
select pg_temp.login('003');
select pg_temp.expect_error(format('select public.org_vehicle_count(%L)', :'org'), 'permission denied');
select pg_temp.expect_error(format('select public.org_plan_internal(%L)', :'org'), 'permission denied');
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', '00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0005'), 'permission denied');
select pg_temp.assert((select code from public.org_current_plan(:'org')) is null, 'plano de outra conta não aparece');
select pg_temp.assert((select code from public.org_current_plan(:'org3')) = 'free', 'plano da própria conta aparece');
select pg_temp.login('001');
select pg_temp.assert((select code from public.org_current_plan(:'org')) = 'fleet', 'dono lê o plano pago');

-- ===== A3: quilometragem =====================================================
select pg_temp.assert((select current_km_updated_at <= now() and not is_demo from public.vehicles where id = :'v2'), 'data futura do cadastro é corrigida');
select pg_temp.assert((select not is_demo from public.vehicles where id = :'v'), 'B7: usuário não marca o veículo como demonstração');
select pg_temp.expect_error(format('insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 9999999, auth.uid())', :'v'), 'KM_TOO_HIGH');
select pg_temp.expect_error(format('insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 900000, auth.uid())', :'v'), 'KM_IMPLAUSIBLE');
select pg_temp.expect_error(format($q$insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by, read_at) values (%L, 10100, auth.uid(), now() + interval '1 day')$q$, :'v'), 'READING_IN_FUTURE');
select pg_temp.expect_error(format($q$update public.vehicles set current_km_updated_at = '2020-01-01' where id = %L$q$, :'v'), 'KM_DIRECT_UPDATE_FORBIDDEN');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'Óleo', public.br_today(), 6000000, 'self', '{}')$q$, :'v'), 'KM_TOO_HIGH');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'Óleo', public.br_today(), 500000, 'self', '{}')$q$, :'v'), 'KM_IMPLAUSIBLE');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'Óleo', public.br_today() + 1, 10000, 'self', '{}')$q$, :'v'), 'FUTURE_DATE');
-- marcar a leitura como correção por conta própria não funciona
insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by, is_correction, previous_km) values (:'v', 10100, auth.uid(), true, 1);
select pg_temp.assert((select not is_correction and previous_km is null from public.vehicle_odometer_readings where vehicle_id = :'v' and km = 10100), 'leitura comum não vira correção');
select pg_temp.expect_error(format($q$select public.correct_odometer(%L, 9000, 'x')$q$, :'v'), 'REASON_REQUIRED');
select pg_temp.expect_error(format($q$select public.correct_odometer(%L, 6000000, 'Digitei errado')$q$, :'v'), 'KM_TOO_HIGH');
select public.correct_odometer(:'v', 9000, 'Digitei um zero a mais');
select pg_temp.assert((select current_km from public.vehicles where id = :'v') = 9000, 'correção para baixo');
select pg_temp.assert((select previous_km = 10100 and note like 'Correção: %' from public.vehicle_odometer_readings where vehicle_id = :'v' and is_correction), 'leitura de correção guarda a anterior');
select pg_temp.login('004');
select pg_temp.expect_error(format($q$select public.correct_odometer(%L, 100, 'Motivo qualquer')$q$, :'v'), 'FORBIDDEN');
reset role;
select pg_temp.assert((select metadata->>'from_km' = '10100' and metadata->>'reason' = 'Digitei um zero a mais' and actor_id = '00000000-0000-4000-8000-0000000b0001'
  from public.audit_logs where action = 'vehicle.km_corrected' and entity_id = :'v'), 'correção auditada com motivo');
set role authenticated;

-- ===== A4/A5/A6/B7 ===========================================================
select pg_temp.login('001');
select pg_temp.expect_error(format($q$update public.organizations set owner_id = '00000000-0000-4000-8000-0000000b0003' where id = %L$q$, :'org'), 'permission denied');
select pg_temp.expect_error(format('update public.organizations set is_demo = true where id = %L', :'org'), 'permission denied');
update public.organizations set name = 'Frota Correções', tax_id = '12345678909' where id = :'org';
select pg_temp.assert((select name from public.organizations where id = :'org') = 'Frota Correções', 'nome e documento ainda editáveis');
select pg_temp.expect_error(format('delete from public.vehicles where id = %L', :'v2'), 'permission denied');
select pg_temp.expect_error('update public.profiles set is_demo = true where id = auth.uid()', 'permission denied');
select pg_temp.expect_error('update public.profiles set deleted_at = now() where id = auth.uid()', 'permission denied');
select pg_temp.expect_error(format('update public.vehicles set is_demo = true where id = %L', :'v'), 'permission denied');
update public.vehicles set color = 'Azul', archived_at = null where id = :'v';
select public.record_maintenance(:'v', 'Troca de óleo', public.br_today() - 3, 8000, 'self', '{}', null, 1000, 2000) as rec \gset
select public.void_maintenance_record(:'rec', 'Lançado no veículo errado');
select pg_temp.assert((select voided_at is not null and void_reason = 'Lançado no veículo errado' and total_cost_cents = 3000 from public.maintenance_records where id = :'rec'), 'anulação funciona e preserva o registro');
select pg_temp.expect_error(format($q$select public.void_maintenance_record(%L, 'de novo')$q$, :'rec'), 'RECORD_ALREADY_VOIDED');
select public.record_maintenance(:'v', 'Filtro', public.br_today() - 2, 8100, 'self', '{}', null, 1000, 2000) as rec2 \gset
reset role;
select pg_temp.expect_error(format('update public.maintenance_records set labor_cost_cents = 1 where id = %L', :'rec2'), 'RECORD_IMMUTABLE');
set role authenticated;

-- ===== B3/B4 =================================================================
insert into public.consents(user_id, kind, version, granted, created_at) values (auth.uid(), 'marketing', 'v1', true, '2090-01-01');
select pg_temp.assert((select max(created_at) <= now() from public.consents where user_id = auth.uid()), 'consentimento com a data do banco');
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v2', :'ws', 'basic', auth.uid()) returning id as g \gset
select pg_temp.expect_error(format('delete from public.vehicle_access_grants where id = %L', :'g'), 'permission denied');
select pg_temp.expect_error(format($q$update public.vehicle_access_grants set scope = 'documents' where id = %L$q$, :'g'), 'permission denied');
update public.vehicle_access_grants set revoked_at = '2090-01-01' where id = :'g';
select pg_temp.assert((select revoked_at <= now() from public.vehicle_access_grants where id = :'g'), 'revogação com a data do banco');
select pg_temp.expect_error(format('update public.vehicle_access_grants set revoked_at = null where id = %L', :'g'), 'GRANT_IMMUTABLE');

-- ===== M1/M10: agendamento ===================================================
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, contact_name, contact_phone) values (:'v', :'org', :'ws', auth.uid(), now() + interval '2 days', 'Dono Silva', '11988887777') returning id as ap \gset
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v', :'ws', 'basic', auth.uid());
select pg_temp.login('004');
select pg_temp.expect_error(format($q$update public.appointments set status = 'canceled' where id = %L$q$, :'ap'), 'APPOINTMENT_INVALID_TRANSITION');
select pg_temp.login('002');
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed', confirmed_start = now() + interval '9 days' where id = %L$q$, :'ap'), 'APPOINTMENT_TIME_CHANGED');
update public.appointments set status = 'confirmed' where id = :'ap';
select pg_temp.assert((select confirmed_start = requested_start from public.appointments where id = :'ap'), 'confirma exatamente o horário pedido');

-- ===== M5: OS só pela função, com campos congelados ==========================
select pg_temp.expect_error(format('insert into public.service_orders(workshop_id, vehicle_id, number) values (%L, %L, 0)', :'ws', :'v'), 'permission denied');
select pg_temp.expect_error(format($q$select public.open_service_order(%L, %L, %L, 800000, 'x')$q$, :'ws', :'v', :'ap'), 'KM_IMPLAUSIBLE_WORKSHOP');
select public.open_service_order(:'ws', :'v', :'ap', 9000, 'Revisão') as so \gset
select pg_temp.expect_error(format('update public.service_orders set entry_km = 1 where id = %L', :'so'), 'SO_IMMUTABLE');
select pg_temp.expect_error(format('update public.service_orders set customer_id = null where id = %L', :'so'), 'SO_IMMUTABLE');
select pg_temp.expect_error(format($q$update public.service_orders set created_at = '2020-01-01' where id = %L$q$, :'so'), 'SO_IMMUTABLE');

-- ===== A1/B5: decisão sobre o valor visto ====================================
insert into public.service_order_items(service_order_id, kind, description, quantity, unit_price_cents) values (:'so', 'part', 'Pastilha', 2, 10000) returning id as i1 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'labor', 'Mão de obra', 5000) returning id as i2 \gset
update public.service_orders set status = 'awaiting_approval', discount_cents = 1000 where id = :'so';
-- o cliente viu 24.000; a oficina muda o preço antes do clique
select public.quote_fingerprint(:'so') as seen \gset
update public.service_order_items set unit_price_cents = 90000 where id = :'i1';
select pg_temp.login('001');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, array[%L, %L]::uuid[], 'approved_all', %L)$q$, :'so', :'i1', :'i2', :'seen'), 'QUOTE_CHANGED');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, array[%L, %L]::uuid[], 'approved_all', null)$q$, :'so', :'i1', :'i2'), 'QUOTE_CHANGED');
select pg_temp.assert((select count(*) from public.service_order_items where service_order_id = :'so' and approval_status = 'pending') = 2, 'nada foi aprovado');
select public.decide_quote(:'so', array[:'i1']::uuid[], 'approved_partial', public.quote_fingerprint(:'so'), 'Só as pastilhas');
select public.quote_fingerprint(:'so') as seen \gset
select pg_temp.assert((select decision = 'approved_partial' and total_cents = 184000 and discount_cents = 1000 and jsonb_array_length(items) = 2
   and (items->0->>'unit_price_cents')::int = 90000 and (items->0->>'approved')::boolean and not (items->1->>'approved')::boolean
   from public.quote_approvals where service_order_id = :'so'), 'decisão guarda itens, preços e desconto');
select pg_temp.login('002');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'labor', 'Alinhamento', 7000) returning id as i3 \gset
select pg_temp.login('001');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, null, 'rejected', %L)$q$, :'so', :'seen'), 'QUOTE_CHANGED');
select public.decide_quote(:'so', array[:'i3']::uuid[], 'rejected', public.quote_fingerprint(:'so'));
select pg_temp.assert((select decision = 'rejected' and item_ids = '{}' from public.quote_approvals where service_order_id = :'so' order by decided_at desc limit 1), 'recusa com lista continua recusa');
select pg_temp.assert((select approval_status from public.service_order_items where id = :'i3') = 'rejected', 'item recusado');

-- ===== A2: checklist confirmado ==============================================
select pg_temp.login('002');
insert into public.checklists(service_order_id, kind) values (:'so', 'check_in') returning id as c1 \gset
insert into public.checklists(service_order_id, kind) values (:'so', 'check_out') returning id as c2 \gset
insert into public.checklist_items(checklist_id, section, label, status, photo_path) values (:'c1', 'Externo', 'Teto', 'ok', 'checklist/' || :'so' || '/a.jpg') returning id as ci1 \gset
insert into public.checklist_items(checklist_id, section, label, status) values (:'c2', 'Externo', 'Teto', 'damaged') returning id as ci2 \gset
select pg_temp.login('001');
select public.confirm_checklist(:'c1', public.checklist_fingerprint(:'c1'));
select pg_temp.login('002');
select pg_temp.expect_error(format('update public.checklist_items set checklist_id = %L where id = %L', :'c2', :'ci1'), 'CHECKLIST_LOCKED');
select pg_temp.expect_error(format('update public.checklist_items set checklist_id = %L where id = %L', :'c1', :'ci2'), 'CHECKLIST_LOCKED');
select pg_temp.expect_error(format('delete from public.checklist_items where id = %L', :'ci1'), 'CHECKLIST_LOCKED');
select pg_temp.expect_error(format($q$insert into public.checklist_items(checklist_id, section, label, status) values (%L, 'x', 'y', 'ok')$q$, :'c1'), 'CHECKLIST_LOCKED');
update public.checklist_items set status = 'ok' where id = :'ci2';

-- ===== A3 na entrega, M6 na avaliação =========================================
update public.service_orders set status = 'in_service' where id = :'so';
update public.service_orders set status = 'completed' where id = :'so';
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 700000)', :'so'), 'KM_IMPLAUSIBLE_WORKSHOP');
select pg_temp.expect_error(format('select public.deliver_service_order(%L, 5000001)', :'so'), 'KM_TOO_HIGH');
select public.deliver_service_order(:'so', 9050) as mrec \gset
reset role;
select pg_temp.assert((select performed_at = public.br_today() and km = 9050 from public.maintenance_records where id = :'mrec'), 'B6: data de Brasília na entrega');
select pg_temp.assert(not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~* '\mcurrent_date\M'), 'B6: nenhuma função usa current_date');
insert into public.organization_members(org_id, user_id, role) values (:'org', '00000000-0000-4000-8000-0000000b0006', 'manager');
set role authenticated;
select pg_temp.login('006');
select pg_temp.expect_error(format('insert into public.reviews(workshop_id, author_id, service_order_id, rating) values (%L, auth.uid(), %L, 5)', :'ws', :'so'), 'REVIEW_OWN_WORKSHOP');
select pg_temp.login('001');
insert into public.reviews(workshop_id, author_id, service_order_id, rating) values (:'ws', auth.uid(), :'so', 4);

-- ===== M9: oficina aprovada muda de identidade ================================
select pg_temp.login('002');
update public.workshops set phone = '1144440000' where id = :'ws';
select pg_temp.assert((select status from public.workshops where id = :'ws') = 'approved', 'telefone não pede nova análise');
update public.workshops set cnpj = '99888777000166' where id = :'ws';
select pg_temp.assert((select status from public.workshops where id = :'ws') = 'pending', 'CNPJ novo volta para análise');
select pg_temp.expect_error(format('update public.workshops set is_demo = true where id = %L', :'ws'), 'permission denied');
select pg_temp.expect_error($q$insert into public.workshops(name, created_by) values ('Direta', auth.uid())$q$, 'permission denied');
select pg_temp.login('005');
update public.workshops set status = 'approved' where id = :'ws';
select pg_temp.assert((select status from public.workshops where id = :'ws') = 'approved', 'equipe aprova de novo');

-- ===== M7/B9: arquivos ========================================================
select pg_temp.login('001');
\set dir :org '/' :v '/'
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('vehicle-files', %L)$q$, :'dir' || 'solto.pdf'), 'row-level security');
select pg_temp.expect_error(format($q$insert into public.vehicle_documents(vehicle_id, org_id, doc_type, title, storage_path, mime_type, size_bytes, uploaded_by) values (%L, %L, 'other', 'x', %L, 'application/pdf', 10, auth.uid())$q$, :'v', :'org', :'dir' || '../' || :'v2' || '/a.pdf'), 'FILE_PATH_INVALID');
select pg_temp.expect_error(format($q$insert into public.vehicle_documents(vehicle_id, org_id, doc_type, title, storage_path, mime_type, size_bytes, uploaded_by) values (%L, %L, 'other', 'x', 'outra/conta/a.pdf', 'application/pdf', 10, auth.uid())$q$, :'v', :'org'), 'FILE_PATH_INVALID');
select pg_temp.expect_error(format('update public.vehicles set photo_path = %L where id = %L', :'dir' || '../x.jpg', :'v'), 'FILE_PATH_INVALID');
insert into public.vehicle_documents(vehicle_id, org_id, doc_type, title, storage_path, mime_type, size_bytes, uploaded_by) values (:'v', :'org', 'registration', 'CRLV', :'dir' || 'a.pdf', 'application/pdf', 10, auth.uid()) returning id as doc \gset
insert into storage.objects(bucket_id, name) values ('vehicle-files', :'dir' || 'a.pdf');
update public.vehicles set photo_path = :'dir' || 'a.pdf' where id = :'v';
select pg_temp.assert(public.org_storage_used_bytes(:'org') = 10, 'cota somada para o dono');
select pg_temp.login('003');
select pg_temp.assert(public.org_storage_used_bytes(:'org') = 0, 'uso de outra conta não aparece');

-- ===== M8: limites por pessoa =================================================
select public.create_organization('Conta ' || g, 'company') from generate_series(1, 3) g;
select pg_temp.expect_error($q$select public.create_organization('Conta 4', 'family')$q$, 'ORG_LIMIT');
select public.create_workshop('Oficina ' || g, null, null, null, null, null, null, null, null, null, null, null, '{}', '{car}') from generate_series(1, 3) g;
select pg_temp.expect_error($q$select public.create_workshop('Oficina 4', null, null, null, null, null, null, null, null, null, null, null, '{}', '{car}')$q$, 'WORKSHOP_LIMIT');
select id as o1 from public.organizations where name = 'Conta 1' \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km) values (:'org3', auth.uid(), 'car', 'A', 'B', 1) returning id as va \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km) values (:'o1', auth.uid(), 'car', 'A', 'C', 1) returning id as vb \gset
insert into public.consents(user_id, kind, version, granted) values (auth.uid(), 'ai_assistant', 'v1', true);
reset role; -- aqui importa o teto diário da pessoa; o mensal do plano é testado no 1H
update public.subscription_plans set ai_monthly_limit = 100 where code = 'free';
set role authenticated;
select count(public.ai_reserve(:'va')) from generate_series(1, 6);
select pg_temp.assert(public.ai_reserve(:'vb') = 3, 'a pessoa já gastou 7, somando as contas');
select count(public.ai_reserve(:'vb')) from generate_series(1, 3);
select pg_temp.expect_error(format('select public.ai_reserve(%L)', :'vb'), 'AI_USER_DAILY_LIMIT');
reset role;
select public.ai_refund(:'o1', '00000000-0000-4000-8000-0000000b0003');
set role authenticated;
select pg_temp.assert(public.ai_reserve(:'vb') = 0, 'consulta que falhou é devolvida à pessoa');
reset role;
update public.subscription_plans set ai_monthly_limit = 3 where code = 'free';
set role authenticated;

-- ===== M4: selo do anúncio ====================================================
select pg_temp.login('001');
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, contact_phone, contact_name, description)
values (:'v', :'org', auth.uid(), 'Uno 2015', 2000000, 'Campinas', 'SP', '11988887777', 'Dono Silva', 'Falar com Dono') returning id as l \gset
insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (:'l', :'l' || '/1.jpg', 'image/jpeg', 10);
select pg_temp.expect_error(format($q$insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (%L, %L, 'image/jpeg', 10)$q$, :'l', :'l' || '/../x.jpg'), 'LISTING_PHOTO_PATH');
select public.submit_listing_verification(:'l', 'v1.r.a.b', 'v1.c.a.b', :'l' || '/00000000-0000-0000-0000-000000000009.pdf') as ver \gset
select pg_temp.login('005');
select public.review_listing_verification(:'ver', true);
select pg_temp.login('001');
select pg_temp.expect_error(format($q$select public.correct_odometer(%L, 100, 'Baixar para vender')$q$, :'v'), 'LISTING_KM_LOCKED');
select pg_temp.expect_error(format($q$update public.vehicles set engine = '2.0' where id = %L$q$, :'v'), 'LISTING_VEHICLE_LOCKED');
select pg_temp.expect_error(format($q$update public.vehicles set fuel = 'diesel' where id = %L$q$, :'v'), 'LISTING_VEHICLE_LOCKED');
select pg_temp.expect_error(format($q$update public.vehicles set transmission = 'automatic' where id = %L$q$, :'v'), 'LISTING_VEHICLE_LOCKED');
update public.vehicle_listings set price_cents = 1900000 where id = :'l';
select pg_temp.assert((select status = 'published' and is_verified from public.vehicle_listings where id = :'l'), 'preço mantém o selo');
update public.vehicle_listings set title = 'Ferrari 2024' where id = :'l';
select pg_temp.assert((select status = 'pending_verification' and not is_verified and verified_at is null from public.vehicle_listings where id = :'l'), 'título novo perde o selo e volta à fila');
select pg_temp.expect_error(format($q$update public.vehicle_listings set status = 'published' where id = %L$q$, :'l'), 'VERIFICATION_REQUIRED');
select pg_temp.login('005');
select public.review_listing_verification(:'ver', true);
select pg_temp.login('001');
insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (:'l', :'l' || '/2.jpg', 'image/jpeg', 10);
select pg_temp.assert((select status = 'pending_verification' and not is_verified from public.vehicle_listings where id = :'l'), 'foto nova perde o selo e volta à fila');
select pg_temp.login('005');
select public.review_listing_verification(:'ver', false, 'Fotos de outro carro');

-- ===== M2: retenção e fila de arquivos ========================================
reset role;
select pg_temp.login('');
select pg_temp.assert(not exists (select 1 from public.verifications_to_purge() where id = :'ver'), 'recusada recente fica');
update public.listing_verifications set reviewed_at = now() - interval '91 days' where id = :'ver';
select pg_temp.assert(exists (select 1 from public.verifications_to_purge() where id = :'ver'), 'recusada há mais de 90 dias é apagada');
set role authenticated;
select pg_temp.login('001');
delete from public.vehicle_documents where id = :'doc';
select pg_temp.expect_error('select * from public.storage_deletions', 'permission denied');
reset role;
select pg_temp.login('');
select pg_temp.assert((select count(*) from public.storage_deletions where bucket = 'vehicle-files' and path = :'dir' || 'a.pdf') = 1, 'arquivo entra na fila ao excluir a linha');
select pg_temp.assert(not exists (select 1 from public.storage_deletions_due() where path = :'dir' || 'a.pdf'), 'espera uma hora');
insert into public.storage_deletions(bucket, path) values ('workshop-files', 'checklist/' || :'so' || '/a.jpg');
update public.storage_deletions set created_at = now() - interval '2 hours';
select pg_temp.assert((select array_agg(path) @> array[:'dir' || 'a.pdf'] and not array_agg(path) @> array['checklist/' || :'so' || '/a.jpg'] from public.storage_deletions_due(1000)), 'foto ainda em uso não é apagada');

-- ===== M11: telemetria sem início do trajeto ==================================
insert into public.telemetry_sources(vehicle_id, org_id, kind, name, enabled, token_hash, created_by) values (:'v2', :'org', 'tracker', 'Rastreador', true, repeat('8', 64), '00000000-0000-4000-8000-0000000b0001') returning id as src \gset
select pg_temp.assert((public.telemetry_apply(:'src', 'corr-0001', null, 150, null, null, null)->>'added_km')::int = 150, 'primeiro trajeto conta');
select pg_temp.assert(public.telemetry_apply(:'src', 'corr-0002', null, 150, null, null, null)->>'code' = 'implausible', 'repetir a distância não acumula sem limite');
select pg_temp.assert((select current_km from public.vehicles where id = :'v2') = 10150, 'km não passa do plausível');
-- o painel já registrou o trecho: o envio seguinte não soma de novo
insert into public.vehicle_odometer_readings(vehicle_id, km, source) values (:'v2', 10180, 'manual');
select pg_temp.assert((public.telemetry_apply(:'src', 'corr-0003', null, 30, null, null, null)->>'km')::int = 10180, 'trecho já lido no painel não conta duas vezes');

-- ===== M3: exclusão de conta ==================================================
insert into public.data_subject_requests(user_id, kind, details) values ('00000000-0000-4000-8000-0000000b0001', 'deletion', 'Meu CPF é 123') returning id as dsr \gset
select public.change_org_plan(:'org3', 'fleet');
insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (:'org3', 'dono@corr.local', 'viewer', repeat('4', 64), '00000000-0000-4000-8000-0000000b0003');
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', '00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0003'), 'FORBIDDEN');
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', '00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0005'), 'ACCOUNT_HAS_MEMBERS');
select pg_temp.assert((select full_name from public.profiles where id = '00000000-0000-4000-8000-0000000b0001') = 'Dono Silva', 'falha não deixa nada pela metade');
delete from public.organization_members where org_id = :'org' and role <> 'owner';
update public.subscriptions set gateway_subscription_id = 'sub_corr' where org_id = :'org';
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', '00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0005'), 'SUBSCRIPTION_ACTIVE');
update public.subscriptions set gateway_subscription_id = null where org_id = :'org';
select count(*) as records from public.maintenance_records where org_id = :'org' \gset
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L, %L)', '00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0005', :'dsr'), 'DSR_CONTACT_REQUIRED');
update public.data_subject_requests set contacted_at = now(), contacted_by = '00000000-0000-4000-8000-0000000b0005' where id = :'dsr';
select public.anonymize_user('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0005', :'dsr', 'Seus dados foram excluídos.');
select pg_temp.assert((select full_name = 'Conta excluída' and phone is null and deleted_at is not null from public.profiles where id = '00000000-0000-4000-8000-0000000b0001'), 'perfil sem identificação');
select pg_temp.assert((select email like '%.invalid' and raw_user_meta_data = '{}' and banned_until > now() and encrypted_password = '' from auth.users where id = '00000000-0000-4000-8000-0000000b0001'), 'login sem e-mail e bloqueado');
select pg_temp.assert((select count(*) from public.maintenance_records where org_id = :'org') = :records and :records > 0, 'histórico preservado');
select pg_temp.assert((select total_cents from public.quote_approvals where service_order_id = :'so' order by decided_at limit 1) = 184000, 'decisão financeira preservada');
select pg_temp.assert((select bool_and(plate is null and photo_path is null and archived_at is not null) from public.vehicles where org_id = :'org'), 'veículos sem placa e arquivados');
select pg_temp.assert((select name = 'Conta excluída' and phone is null and email is null from public.workshop_customers where user_id = '00000000-0000-4000-8000-0000000b0001'), 'cadastro na oficina sem contato');
select pg_temp.assert((select contact_name is null and contact_phone is null from public.appointments where id = :'ap'), 'agendamento sem contato');
select pg_temp.assert((select status = 'removed' and contact_phone is null and description is null from public.vehicle_listings where id = :'l'), 'anúncio encerrado e sem contato');
select pg_temp.assert((select renavam_cipher = '' and document_path is null from public.listing_verifications where id = :'ver'), 'RENAVAM e documento apagados');
select pg_temp.assert((select tax_id is null and name = 'Conta encerrada' from public.organizations where id = :'org'), 'conta sem CPF');
select pg_temp.assert((select status = 'completed' and resolved_by = '00000000-0000-4000-8000-0000000b0005' and details is null from public.data_subject_requests where id = :'dsr'), 'pedido concluído');
select pg_temp.assert(not exists (select 1 from public.organization_invitations where email = 'dono@corr.local'), 'convites com o e-mail saem');
select pg_temp.assert(not exists (select 1 from public.audit_logs where metadata::text ~ 'COR1A11|12345678909|11988887777|dono@corr'), 'auditoria sem dados pessoais');
select pg_temp.assert(exists (select 1 from public.audit_logs where action = 'user.anonymized' and actor_id = '00000000-0000-4000-8000-0000000b0005'), 'exclusão auditada');
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', '00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000b0005'), 'ACCOUNT_ALREADY_DELETED');
-- oficina com equipe: precisa de gerente para assumir
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', '00000000-0000-4000-8000-0000000b0002', '00000000-0000-4000-8000-0000000b0005'), 'WORKSHOP_HAS_TEAM');
update public.workshop_employees set role = 'manager' where workshop_id = :'ws' and user_id = '00000000-0000-4000-8000-0000000b0006';
select public.anonymize_user('00000000-0000-4000-8000-0000000b0002', '00000000-0000-4000-8000-0000000b0005');
select pg_temp.assert((select user_id from public.workshop_employees where workshop_id = :'ws' and role = 'owner') = '00000000-0000-4000-8000-0000000b0006', 'gerente assume a oficina');

-- ===== M12 ====================================================================
select pg_temp.assert((select count(*) from pg_indexes where schemaname = 'public' and indexname in ('idx_so_items_so','idx_so_vehicle','idx_so_appointment','idx_so_customer',
  'idx_so_history_so','idx_quotes_so','idx_checklist_items','idx_appt_events','idx_ws_services_ws','idx_grants_ws','idx_reviews_ws','idx_records_so','idx_appointments_org')) = 13, 'índices criados');
\echo '  ✓ correções da auditoria: vínculos, orçamento, km, OS, anúncios, arquivos, limites, telemetria e exclusão de conta'
