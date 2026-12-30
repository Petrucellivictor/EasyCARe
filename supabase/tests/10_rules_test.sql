-- Testes de regras de negócio e segurança (RLS) do EasyCARe.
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

-- Usuários de teste
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'ana@teste.local',   '{"full_name":"Ana Teste","terms_version":"2026-12"}'),
 ('00000000-0000-0000-0000-00000000000b', 'bruno@teste.local', '{"full_name":"Bruno Teste"}'),
 ('00000000-0000-0000-0000-00000000000c', 'oficina@teste.local', '{"full_name":"Carla Mecânica"}');

-- 1. Cadastro cria perfil, organização pessoal, plano gratuito e preferências
select pg_temp.assert((select count(*) from public.profiles) = 3, 'perfis criados');
select pg_temp.assert((select count(*) from public.organizations where kind='personal') = 3, 'org pessoal criada');
select pg_temp.assert((select count(*) from public.subscriptions s join public.subscription_plans p on p.id=s.plan_id where p.code='free') = 3, 'plano gratuito');
select pg_temp.assert((select count(*) from public.notification_preferences) = 3, 'preferências');
select pg_temp.assert((select count(*) from public.consents where user_id='00000000-0000-0000-0000-00000000000a') = 2, 'consentimentos registrados');

select id as org_a from public.organizations where owner_id='00000000-0000-0000-0000-00000000000a' \gset
select id as org_b from public.organizations where owner_id='00000000-0000-0000-0000-00000000000b' \gset
select id as oil from public.maintenance_catalog where code='engine_oil' \gset
select id as oilf from public.maintenance_catalog where code='oil_filter' \gset

-- ===== Como Ana ==========================================================
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, model_year, manufacture_year, current_km, weekly_km_avg, plate)
values (:'org_a', auth.uid(), 'car', 'Chevrolet', 'Onix', 2021, 2020, 30000, 400, 'ABC1D23') returning id as v1 \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km)
values (:'org_a', auth.uid(), 'motorcycle', 'Honda', 'CG 160', 12000) returning id as v2 \gset

-- 2. Limite do plano gratuito (2 veículos) validado no banco
select pg_temp.expect_error(format($q$insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name) values (%L, auth.uid(), 'truck', 'Volvo', 'FH 540')$q$, :'org_a'), 'PLAN_VEHICLE_LIMIT');
-- arquivar libera vaga, desarquivar acima do limite é bloqueado
update public.vehicles set archived_at = now() where id = :'v2';
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name) values (:'org_a', auth.uid(), 'bus', 'Mercedes-Benz', 'O 500') returning id as v3 \gset
select pg_temp.expect_error(format('update public.vehicles set archived_at = null where id = %L', :'v2'), 'PLAN_VEHICLE_LIMIT');

-- Usuário não pode trocar o próprio plano
select pg_temp.expect_error(format($q$select public.change_org_plan(%L, 'family')$q$, :'org_a'), 'FORBIDDEN');

-- 5. Quilometragem só por leituras registradas
select pg_temp.expect_error(format('update public.vehicles set current_km = 99999 where id = %L', :'v1'), 'KM_DIRECT_UPDATE_FORBIDDEN');
select pg_temp.expect_error(format($q$insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 1000, auth.uid())$q$, :'v1'), 'KM_DECREASE');
insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (:'v1', 31000, auth.uid());
select pg_temp.assert((select current_km from public.vehicles where id = :'v1') = 31000, 'km atualizado pela leitura');
select pg_temp.expect_error(format($q$insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by, source) values (%L, 40000, auth.uid(), 'obd2')$q$, :'v1'), 'row-level security');

-- 6. Registro de manutenção atômico
select public.record_maintenance(:'v1', 'Troca de óleo e filtro', current_date - 10, 30500, 'self',
  array[:'oil', :'oilf']::uuid[], null, 0, 15000, 'Óleo 5W30', null,
  '[{"name":"Filtro de óleo","brand":"Tecfil","reference":"PSL55","warranty_months":3}]') as rec1 \gset
select pg_temp.assert((select count(*) from public.maintenance_record_items where record_id = :'rec1') = 2, 'itens do registro');
select pg_temp.assert((select warranty_until from public.maintenance_record_parts where record_id = :'rec1') = (current_date - 10 + interval '3 months')::date, 'garantia calculada');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'x', current_date + 5, 1, 'self', '{}')$q$, :'v1'), 'FUTURE_DATE');
-- imutabilidade e preservação do histórico
update public.maintenance_records set km = 1 where id = :'rec1';
select pg_temp.assert((select km from public.maintenance_records where id = :'rec1') = 30500, 'usuário não altera registro');
reset role;
select pg_temp.expect_error(format($q$update public.maintenance_records set km = 1 where id = %L$q$, :'rec1'), 'RECORD_IMMUTABLE');
set role authenticated;
delete from public.maintenance_records where id = :'rec1';
select pg_temp.assert((select count(*) from public.maintenance_records where id = :'rec1') = 1, 'registro não pode ser apagado');
select pg_temp.expect_error(format($q$select public.void_maintenance_record(%L, '')$q$, :'rec1'), 'REASON_REQUIRED');

-- 11. Autoelevação de papel bloqueada
select pg_temp.expect_error($q$update public.profiles set platform_role = 'admin' where id = auth.uid()$q$, 'permission denied');

-- ===== Como Bruno (outro proprietário) ===============================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
-- 4. Isolamento entre proprietários
select pg_temp.assert((select count(*) from public.vehicles) = 0, 'Bruno não vê veículos da Ana');
select pg_temp.assert((select count(*) from public.maintenance_records) = 0, 'Bruno não vê registros da Ana');
select pg_temp.assert((select count(*) from public.vehicle_odometer_readings) = 0, 'Bruno não vê leituras da Ana');
select pg_temp.assert((select count(*) from public.organizations) = 1, 'Bruno só vê a própria organização');
select pg_temp.expect_error(format($q$insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name) values (%L, auth.uid(), 'car', 'X', 'Y')$q$, :'org_a'), 'row-level security');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'invasão', current_date, 1, 'self', '{}')$q$, :'v1'), 'FORBIDDEN');
update public.vehicles set notes = 'hack' where id = :'v1';
reset role;
select pg_temp.assert((select notes from public.vehicles where id = :'v1') is null, 'Bruno não altera veículo da Ana');
set role authenticated;
select pg_temp.expect_error(format($q$insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 99999, auth.uid())$q$, :'v1'), 'row-level security');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('vehicle-files', %L)$q$, :'org_a' || '/' || :'v1' || '/x.pdf'), 'row-level security');

-- ===== Oficina ============================================================
reset role;
insert into public.workshops(id, name, cnpj, status, created_by) values
 ('00000000-0000-0000-0000-0000000000f1', 'Oficina Teste', '12345678000199', 'approved', '00000000-0000-0000-0000-00000000000c');
insert into public.workshop_employees(workshop_id, user_id, role) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000c', 'owner');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
-- 8. Sem autorização a oficina não vê o veículo
select pg_temp.assert((select count(*) from public.vehicles) = 0, 'oficina sem vínculo não vê veículo');
select pg_temp.expect_error(format($q$insert into public.service_orders(workshop_id, number, vehicle_id) values ('00000000-0000-0000-0000-0000000000f1', 0, %L)$q$, :'v1'), 'permission denied');
select pg_temp.expect_error(format($q$select public.open_service_order('00000000-0000-0000-0000-0000000000f1', %L, null, 31000, null)$q$, :'v1'), 'NO_VEHICLE_GRANT');
select pg_temp.expect_error($q$update public.workshops set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000f1'$q$, 'FORBIDDEN_STATUS_CHANGE');

-- Ana concede acesso básico
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v1', '00000000-0000-0000-0000-0000000000f1', 'basic', auth.uid());

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.assert((select count(*) from public.vehicles) = 1, 'oficina autorizada vê o veículo');
select pg_temp.assert((select count(*) from public.maintenance_records) = 0, 'escopo básico não inclui histórico');
select public.open_service_order('00000000-0000-0000-0000-0000000000f1', :'v1', null, 31000, null) as so1 \gset
select number as so_number from public.service_orders where id = :'so1' \gset
select pg_temp.assert(:so_number = 1, 'número sequencial da OS');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so1', 'part', 'Pastilhas', 20000) returning id as item1 \gset
-- 9. Oficina não pode aprovar o orçamento em nome do cliente
select pg_temp.expect_error(format($q$update public.service_order_items set approval_status = 'approved' where id = %L$q$, :'item1'), 'APPROVAL_REQUIRES_CUSTOMER|row-level security');
select pg_temp.expect_error(format($q$insert into public.service_order_items(service_order_id, kind, description, approval_status, approved_at, approved_by) values (%L, 'labor', 'Extra', 'approved', now(), auth.uid())$q$, :'so1'), 'row-level security');
select pg_temp.assert((select count(*) from public.service_order_status_history where service_order_id = :'so1') = 1, 'histórico de status da OS');

-- ===== Classificados ======================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, contact_email)
values (:'v1', :'org_a', auth.uid(), 'Onix 2021', 7000000, 'Campinas', 'SP', 'ana@teste.local') returning id as l1 \gset
-- 10. Selo de verificado só com verificação aprovada (detalhes em 18_classificados_test.sql)
select pg_temp.expect_error(format('update public.vehicle_listings set is_verified = true where id = %L', :'l1'), 'VERIFICATION_REQUIRED');
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''published'' where id = %L', :'l1'), 'VERIFICATION_REQUIRED');
select public.submit_listing_verification(:'l1', 'v1.aa.bb.cc', 'v1.aa.bb.dd', :'l1' || '/00000000-0000-0000-0000-000000000001.pdf') as verif1 \gset
select pg_temp.expect_error(format('update public.listing_verifications set status = ''approved'' where listing_id = %L', :'l1'), 'permission denied');
select pg_temp.assert((select status from public.listing_verifications where listing_id = :'l1') = 'pending', 'vendedor não aprova a própria verificação');
-- um moderador aprova
reset role;
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000a9', 'moderacao@teste.local', '{"full_name":"Moderação"}');
select set_config('request.jwt.claim.sub', '', false);
update public.profiles set platform_role = 'moderator' where id = '00000000-0000-0000-0000-0000000000a9';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select public.review_listing_verification(:'verif1', true, null);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.assert((select count(*) from public.search_listings()) = 1, 'anúncio publicado é público');
select pg_temp.assert((select count(*) from public.vehicle_listings) = 0, 'a tabela de anúncios não é lida por terceiros');
select pg_temp.assert((select count(id) from public.listing_verifications) = 0, 'RENAVAM/chassi não visíveis a terceiros');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.assert((select count(*) from public.search_listings()) = 1, 'visitante vê anúncio publicado');
select pg_temp.expect_error('select count(*) from public.listing_verifications', 'permission denied');
select pg_temp.assert((select count(*) from public.vehicles) = 0, 'visitante não vê veículos');

-- ===== Plano via backend (service role) ==================================
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error(format($q$select public.change_org_plan(%L, 'nope')$q$, :'org_a'), 'PLAN_NOT_FOUND');
select public.change_org_plan(:'org_a', 'family');
update public.vehicles set archived_at = null where id = :'v2';
select pg_temp.assert(public.org_vehicle_count(:'org_a') = 3, 'upgrade sem perda de dados');
select pg_temp.expect_error(format($q$select public.change_org_plan(%L, 'free')$q$, :'org_a'), 'PLAN_DOWNGRADE_BLOCKED');
select pg_temp.assert((select count(*) from public.subscription_events where org_id = :'org_a' and event = 'upgraded') = 1, 'evento de upgrade');
select pg_temp.assert((select count(*) from public.subscriptions where org_id = :'org_a' and status = 'active') = 1, 'uma assinatura vigente');

-- 7. Notificação duplicada é bloqueada pela chave de deduplicação
insert into public.notifications(user_id, kind, title, body, dedupe_key) values ('00000000-0000-0000-0000-00000000000a', 'maintenance_due', 't', 'b', 'k1');
select pg_temp.expect_error($q$insert into public.notifications(user_id, kind, title, body, dedupe_key) values ('00000000-0000-0000-0000-00000000000a', 'maintenance_due', 't', 'b', 'k1')$q$, 'duplicate key');

-- 12. Auditoria registrada
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'vehicles') >= 3, 'auditoria de veículos');
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'subscriptions' and action = 'update') >= 1, 'auditoria de assinatura');

-- Intervalo de fonte oficial exige referência
select pg_temp.expect_error(format($q$insert into public.maintenance_intervals(catalog_id, vehicle_id, km_interval, source_type, confidence) values (%L, %L, 10000, 'manufacturer_manual', 'high')$q$, :'oil', :'v1'), 'check constraint');

\echo '  ✓ regras de negócio e RLS'
