-- Etapa 3: membros/convites, oficina, agenda, OS, orçamento, checklist, avaliação, catálogo técnico.
\set ON_ERROR_STOP 1

create or replace function pg_temp.expect_error(p_sql text, p_pattern text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_pattern then
      raise exception 'Erro inesperado. Esperado /%/, obtido: %', p_pattern, sqlerrm;
    end if;
    return;
  end;
  raise exception 'Era esperado erro /%/ para: %', p_pattern, p_sql;
end $$;
create or replace function pg_temp.assert(p_cond boolean, p_msg text) returns void
language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'FALHOU: %', p_msg; end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1', 'dora@teste.local',  '{"full_name":"Dora Dona"}'),
 ('00000000-0000-0000-0000-0000000000d2', 'edu@teste.local',   '{"full_name":"Edu Filho"}'),
 ('00000000-0000-0000-0000-0000000000d3', 'fabio@teste.local', '{"full_name":"Fábio Oficina"}'),
 ('00000000-0000-0000-0000-0000000000d4', 'gil@teste.local',   '{"full_name":"Gil Admin"}'),
 ('00000000-0000-0000-0000-0000000000d5', 'hugo@teste.local',  '{"full_name":"Hugo Mecânico"}');
update public.profiles set platform_role = 'admin' where id = '00000000-0000-0000-0000-0000000000d4';
select id as org_d from public.organizations where owner_id = '00000000-0000-0000-0000-0000000000d1' \gset
select id as oil from public.maintenance_catalog where code = 'engine_oil' \gset

-- ===== Membros e convites =================================================
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
-- plano gratuito: 1 pessoa por conta
select pg_temp.expect_error(format($q$insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (%L, 'edu@teste.local', 'driver', 'h0', auth.uid())$q$, :'org_d'), 'PLAN_MEMBER_LIMIT');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select public.change_org_plan(:'org_d', 'family');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (:'org_d', ' EDU@teste.local ', 'driver', 'hash-edu', auth.uid());
select pg_temp.assert((select email from public.organization_invitations where token_hash = 'hash-edu') = 'edu@teste.local', 'e-mail do convite normalizado');
select pg_temp.expect_error(format($q$insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (%L, 'x@teste.local', 'owner', 'h1', auth.uid())$q$, :'org_d'), 'check constraint');

-- convite só pode ser aceito pelo e-mail convidado
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select pg_temp.assert((select org_name from public.invitation_preview('hash-edu')) like 'Garagem%', 'prévia do convite');
select pg_temp.expect_error($q$select public.accept_invitation('hash-edu')$q$, 'INVITE_EMAIL_MISMATCH');
select pg_temp.assert((select count(*) from public.organization_invitations) = 0, 'terceiro não vê convites');
select pg_temp.expect_error($q$select public.accept_invitation('nao-existe')$q$, 'INVITE_NOT_FOUND');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select public.accept_invitation('hash-edu');
select pg_temp.expect_error($q$select public.accept_invitation('hash-edu')$q$, 'INVITE_USED');
select pg_temp.assert((select role from public.organization_members where org_id = :'org_d' and user_id = auth.uid()) = 'driver', 'membro entrou como motorista');
select pg_temp.assert((select count(*) from public.org_member_directory(:'org_d')) = 2, 'diretório de membros');
select pg_temp.assert((select email from public.org_member_directory(:'org_d') where role = 'owner') is null, 'motorista não vê e-mail dos outros');
-- motorista não se promove
update public.organization_members set role = 'admin' where org_id = :'org_d' and user_id = auth.uid();
select pg_temp.assert((select role from public.organization_members where org_id = :'org_d' and user_id = auth.uid()) = 'driver', 'motorista não se promove');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.assert((select email from public.org_member_directory(:'org_d') where role = 'driver') = 'edu@teste.local', 'dono vê e-mails');
update public.organization_members set role = 'manager' where org_id = :'org_d' and user_id = '00000000-0000-0000-0000-0000000000d2';
select pg_temp.assert((select role from public.organization_members where org_id = :'org_d' and user_id = '00000000-0000-0000-0000-0000000000d2') = 'manager', 'dono altera papel');

insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, version_name, model_year, manufacture_year, current_km, plate)
values (:'org_d', auth.uid(), 'truck', 'volvo', ' FH ', '540 6x4', 2022, 2022, 150000, 'TRK1A23') returning id as vt \gset
select pg_temp.assert((select model_id from public.vehicles where id = :'vt') is null, 'sem catálogo, sem vínculo');

-- ===== Catálogo técnico (admin) ===========================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', false);
insert into public.vehicle_makes(name, vehicle_types) values ('Volvo', '{truck,bus}') returning id as mk \gset
insert into public.vehicle_models(make_id, name, vehicle_type) values (:'mk', 'FH', 'truck') returning id as md \gset
insert into public.vehicle_versions(model_id, name, year_from, year_to) values (:'md', '540 6x4', 2020, null) returning id as vv \gset
select pg_temp.assert((select count(*) from public.relink_vehicles_catalog()) = 1, 'relink vincula veículo existente');
reset role;
select pg_temp.assert((select model_id = :'md' and version_id = :'vv' from public.vehicles where id = :'vt'), 'veículo vinculado ao modelo e versão');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.expect_error($q$select public.relink_vehicles_catalog()$q$, 'FORBIDDEN');
select pg_temp.expect_error(format($q$insert into public.maintenance_intervals(catalog_id, model_id, km_interval, source_type, source_reference, confidence) values (%L, %L, 100000, 'manufacturer_manual', 'Manual', 'high')$q$, :'oil', :'md'), 'row-level security');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', false);
insert into public.maintenance_intervals(catalog_id, model_id, km_interval, source_type, source_reference, confidence)
values (:'oil', :'md', 100000, 'manufacturer_manual', 'Manual do operador, seção 5', 'high');
-- novo veículo com o mesmo modelo é vinculado na criação
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km)
values (:'org_d', auth.uid(), 'truck', 'VOLVO', 'fh', 5000) returning id as vt2 \gset
select pg_temp.assert((select model_id from public.vehicles where id = :'vt2') = :'md', 'vínculo automático no cadastro');

-- ===== Oficina ============================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select public.create_workshop('Auto Fábio', null, '11222333000144', '1199999', 'contato@fabio.local', 'Rua A', '10', 'Centro', 'Campinas', 'sp', '13000-000', 'Diesel', '{diesel}', '{truck,bus}') as ws \gset
select pg_temp.assert((select status from public.workshops where id = :'ws') = 'pending', 'oficina nasce pendente');
select pg_temp.assert((select state from public.workshops where id = :'ws') = 'SP', 'UF normalizada');
select pg_temp.expect_error(format($q$update public.workshops set status = 'approved' where id = %L$q$, :'ws'), 'FORBIDDEN_STATUS_CHANGE');
select public.invite_workshop_employee(:'ws', 'hugo@teste.local', 'mechanic', repeat('5', 64));
select pg_temp.assert((select count(*) from public.workshop_team(:'ws')) = 1, 'convite não coloca ninguém na equipe');
select public.invite_workshop_employee(:'ws', 'ninguem@teste.local', 'mechanic', repeat('6', 64)); -- mesma resposta com ou sem conta
select pg_temp.expect_error(format($q$update public.workshop_employees set role = 'mechanic' where workshop_id = %L and user_id = auth.uid()$q$, :'ws'), 'WORKSHOP_OWNER_LOCKED');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d5', false);
select public.accept_workshop_invitation(repeat('5', 64));
select pg_temp.assert((select count(*) from public.workshop_team(:'ws')) = 2, 'equipe da oficina');
select pg_temp.expect_error(format($q$select public.invite_workshop_employee(%L, 'edu@teste.local', 'mechanic', repeat('7', 64))$q$, :'ws'), 'FORBIDDEN');

-- oficina pendente não recebe agendamento
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.expect_error(format($q$insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (%L, %L, %L, auth.uid(), now() + interval '2 days')$q$, :'vt', :'org_d', :'ws'), 'WORKSHOP_NOT_AVAILABLE');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', false);
update public.workshops set status = 'approved' where id = :'ws';

-- ===== Agendamento ========================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.expect_error(format($q$insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (%L, %L, %L, auth.uid(), now() - interval '1 day')$q$, :'vt', :'org_d', :'ws'), 'APPOINTMENT_IN_PAST');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, contact_name, status)
values (:'vt', :'org_d', :'ws', auth.uid(), now() + interval '2 days', 'Dora', 'confirmed') returning id as ap \gset
select pg_temp.assert((select status from public.appointments where id = :'ap') = 'requested', 'cliente não confirma o próprio agendamento');
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, appointment_id, granted_by) values (:'vt', :'ws', 'history', :'ap', auth.uid());
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed' where id = %L$q$, :'ap'), 'APPOINTMENT_INVALID_TRANSITION');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select pg_temp.expect_error(format($q$update public.appointments set status = 'reschedule_proposed' where id = %L$q$, :'ap'), 'APPOINTMENT_PROPOSAL_REQUIRED');
update public.appointments set status = 'reschedule_proposed', confirmed_start = now() + interval '3 days' where id = :'ap';
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed' where id = %L$q$, :'ap'), 'APPOINTMENT_INVALID_TRANSITION');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed', confirmed_start = now() + interval '9 days' where id = %L$q$, :'ap'), 'APPOINTMENT_PROPOSAL_CHANGED');
update public.appointments set status = 'confirmed' where id = :'ap';
select pg_temp.assert((select confirmed_start::date from public.appointments where id = :'ap') = (now() + interval '3 days')::date, 'cliente aceita exatamente o horário proposto');
select pg_temp.assert((select count(*) from public.appointment_events where appointment_id = :'ap') = 3, 'eventos do agendamento');

-- ===== Ordem de serviço ===================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d5', false);
select public.open_service_order(:'ws', :'vt', :'ap', 150500, 'Revisão') as so \gset
select pg_temp.assert((select status from public.appointments where id = :'ap') = 'completed', 'agendamento concluído ao abrir OS');
select pg_temp.assert((select name from public.workshop_customers c join public.service_orders s on s.customer_id = c.id where s.id = :'so') = 'Dora', 'cliente no CRM');
select pg_temp.assert((select count(*) from public.maintenance_records where vehicle_id = :'vt') = 0, 'histórico visível só com escopo (vazio aqui)');
insert into public.service_order_items(service_order_id, kind, description, catalog_id, unit_price_cents) values (:'so', 'labor', 'Troca de óleo', :'oil', 30000) returning id as i1 \gset
insert into public.service_order_items(service_order_id, kind, description, part_brand, quantity, unit_price_cents) values (:'so', 'part', 'Óleo 15W40', 'Marca X', 40, 5000) returning id as i2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'labor', 'Lavagem do motor', 10000) returning id as i3 \gset
select pg_temp.expect_error(format($q$update public.service_orders set status = 'in_service' where id = %L$q$, :'so'), 'SO_PENDING_APPROVAL');
update public.service_orders set status = 'awaiting_approval', diagnosis = 'Óleo vencido' where id = :'so';
select pg_temp.expect_error(format($q$select public.decide_quote(%L, array[%L]::uuid[], 'approved_partial', 'x')$q$, :'so', :'i1'), 'APPROVAL_REQUIRES_CUSTOMER');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false); -- gerente da conta
select pg_temp.expect_error(format($q$select public.decide_quote(%L, null, 'clarification_requested', null, '')$q$, :'so'), 'NOTE_REQUIRED');
select public.decide_quote(:'so', null, 'clarification_requested', null, 'A lavagem é necessária?');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select public.decide_quote(:'so', array[:'i1', :'i2']::uuid[], 'approved_partial', public.quote_fingerprint(:'so'));
select pg_temp.assert((select decision from public.quote_approvals where service_order_id = :'so' order by decided_at desc, decision limit 1) = 'approved_partial', 'decisão parcial');
select pg_temp.assert((select approval_status from public.service_order_items where id = :'i3') = 'rejected', 'item não aprovado fica rejeitado');
select pg_temp.assert((select approved_by from public.service_order_items where id = :'i1') = '00000000-0000-0000-0000-0000000000d1', 'quem aprovou');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d5', false);
select pg_temp.expect_error(format($q$update public.service_order_items set unit_price_cents = 99999 where id = %L$q$, :'i1'), 'ITEM_LOCKED');
-- desconto: depois da aprovação só pode aumentar
update public.service_orders set discount_cents = discount_cents + 100 where id = :'so';
select pg_temp.expect_error(format($q$update public.service_orders set discount_cents = discount_cents - 1 where id = %L$q$, :'so'), 'DISCOUNT_LOCKED');
update public.service_orders set requested_services = requested_services where id = :'so';
select pg_temp.expect_error(format($q$delete from public.service_order_items where id = %L$q$, :'i2'), 'ITEM_LOCKED');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'part', 'Filtro extra', 8000) returning id as i4 \gset
select pg_temp.assert((select is_additional from public.service_order_items where id = :'i4'), 'item posterior marcado como adicional');
select pg_temp.expect_error(format($q$update public.service_orders set status = 'in_service' where id = %L$q$, :'so'), 'SO_PENDING_APPROVAL');
delete from public.service_order_items where id = :'i4';
update public.service_orders set status = 'in_service', discount_cents = 5000 where id = :'so';

-- checklist de entrada: cliente confirma e trava
insert into public.checklists(service_order_id, kind, performed_by, km, fuel_level) values (:'so', 'check_in', auth.uid(), 150500, 50) returning id as ck \gset
insert into public.checklist_items(checklist_id, section, label, status) values (:'ck', 'Externo', 'Para-choque', 'damaged');
select pg_temp.expect_error(format($q$update public.checklists set customer_confirmed_at = now() where id = %L$q$, :'ck'), 'CHECKLIST_CONFIRM_VIA_FUNCTION');
select pg_temp.expect_error(format($q$select public.confirm_checklist(%L, 'x')$q$, :'ck'), 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select public.confirm_checklist(:'ck', public.checklist_fingerprint(:'ck'));
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d5', false);
select pg_temp.expect_error(format($q$update public.checklists set notes = 'x' where id = %L$q$, :'ck'), 'CHECKLIST_LOCKED');
select pg_temp.expect_error(format($q$insert into public.checklist_items(checklist_id, section, label, status) values (%L, 'Externo', 'Porta', 'ok')$q$, :'ck'), 'CHECKLIST_LOCKED');

-- entrega gera histórico imutável e atualiza km
select pg_temp.expect_error(format($q$update public.service_orders set status = 'delivered' where id = %L$q$, :'so'), 'SO_DELIVER_VIA_FUNCTION');
select pg_temp.expect_error(format($q$select public.deliver_service_order(%L, 150600)$q$, :'so'), 'SO_NOT_FINISHED');
update public.service_orders set status = 'completed' where id = :'so';
select pg_temp.expect_error(format($q$select public.deliver_service_order(%L, 100)$q$, :'so'), 'KM_DECREASE');
select public.deliver_service_order(:'so', 150600) as rec \gset
select pg_temp.assert((select status from public.service_orders where id = :'so') = 'delivered', 'OS entregue');
select pg_temp.expect_error(format($q$update public.service_orders set diagnosis = 'mudou' where id = %L$q$, :'so'), 'SO_CLOSED');
reset role;
select pg_temp.assert((select labor_cost_cents = 25000 and parts_cost_cents = 200000 and performer_type = 'workshop' and workshop_id = :'ws'
                        from public.maintenance_records where id = :'rec'), 'valores do registro com desconto');
select pg_temp.assert((select count(*) from public.maintenance_record_items where record_id = :'rec' and catalog_id = :'oil') = 1, 'item do catálogo no histórico');
select pg_temp.assert((select current_km from public.vehicles where id = :'vt') = 150600, 'km atualizado pela saída da oficina');
set role authenticated;

-- ===== Avaliação ==========================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select pg_temp.expect_error(format($q$insert into public.reviews(workshop_id, author_id, service_order_id, rating) values (%L, auth.uid(), %L, 5)$q$, :'ws', :'so'), 'REVIEW_NOT_ALLOWED');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.expect_error(format($q$insert into public.reviews(workshop_id, author_id, rating) values (%L, auth.uid(), 5)$q$, :'ws'), 'REVIEW_NOT_ALLOWED');
insert into public.reviews(workshop_id, author_id, service_order_id, rating, comment) values (:'ws', auth.uid(), :'so', 4, 'Bom atendimento');
select pg_temp.assert((select avg_rating from public.workshop_ratings() where workshop_id = :'ws') = 4.0, 'nota média');
reset role;

\echo '  ✓ etapa 3: membros, oficina, agenda, OS, orçamento, checklist, avaliação e catálogo técnico'
