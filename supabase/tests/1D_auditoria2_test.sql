-- Correções da 2ª rodada (migration 0700). Cada bloco repete o ataque que passava.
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
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else '00000000-0000-4000-8000-0000000d0' || p_n end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
create or replace function pg_temp.uid(p_n text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-0000000d0' || p_n)::uuid $$;
create or replace function pg_temp.h(p text) returns text language sql as $$ select encode(sha256(convert_to('aud2' || p, 'UTF8')), 'hex') $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
create temp table before_counts(t text primary key, n bigint);
do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname = 'public' loop execute format('insert into before_counts select %L, count(*) from public.%I', r.tablename, r.tablename); end loop;
end $$;
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('001'), 'zezinho@aud2.local', '{"full_name":"ZEZINHO Silva"}'),
 (pg_temp.uid('002'), 'oficina@aud2.local', '{"full_name":"Dona Oficina"}'),
 (pg_temp.uid('003'), 'outra@aud2.local',   '{"full_name":"Outra Conta"}'),
 (pg_temp.uid('004'), 'leitor@aud2.local',  '{"full_name":"Só Leitura"}'),
 (pg_temp.uid('005'), 'admin@aud2.local',   '{"full_name":"Equipe"}'),
 (pg_temp.uid('006'), 'exmec@aud2.local',   '{"full_name":"Ex Mecânico"}');
update public.profiles set platform_role = 'admin' where id = pg_temp.uid('005');
select id as org from public.organizations where owner_id = pg_temp.uid('001') \gset
select id as org3 from public.organizations where owner_id = pg_temp.uid('003') \gset
select public.change_org_plan(:'org', 'fleet_pro');
select public.change_org_plan(:'org3', 'fleet_pro');
insert into public.organization_members(org_id, user_id, role) values (:'org3', pg_temp.uid('004'), 'viewer'), (:'org3', pg_temp.uid('006'), 'driver'), (:'org3', pg_temp.uid('001'), 'driver');

set role authenticated;
select pg_temp.login('002');
select public.create_workshop('Oficina Aud2', null, null, '1133330000', null, null, null, null, 'Campinas', 'SP', null, null, '{}', '{car}') as ws \gset
reset role;
select pg_temp.login('');
update public.workshops set status = 'approved' where id = :'ws';
insert into public.workshop_employees(workshop_id, user_id, role) values (:'ws', pg_temp.uid('006'), 'mechanic');
set role authenticated;
select pg_temp.login('003');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, plate, current_km) values (:'org3', auth.uid(), 'car', 'Fiat', 'Uno', 'AUD2A34', 10000) returning id as v3 \gset
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v3', :'ws', 'history', auth.uid());

-- ===== A1: preços trocados e descrição mudada, total igual ====================
select pg_temp.login('002');
select public.open_service_order(:'ws', :'v3', null, 10000, 'x') as so \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'labor', 'Troca de óleo', 10000) returning id as a \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents, part_brand) values (:'so', 'part', 'Embreagem', 50000, 'Sachs') returning id as b \gset
select pg_temp.login('003');
select public.service_order_view(:'so') ->> 'quote' as seen \gset
select pg_temp.assert(:'seen' = public.quote_fingerprint(:'so') and :'seen' ~ '^[0-9a-f]{64}$', 'mesma impressão na página e na decisão');
select pg_temp.assert((select jsonb_array_length(x -> 'items') = 2 and x -> 'items' -> 0 ->> 'unit_price_cents' = '10000' and x -> 'discount_cents' = '0' from public.service_order_view(:'so') x), 'itens e impressão na mesma leitura');
select pg_temp.login('002');
select pg_temp.assert(public.quote_fingerprint(:'so') = :'seen', 'a impressão não depende de quem lê');
update public.service_order_items set unit_price_cents = case id when :'a' then 50000 else 10000 end where service_order_id = :'so';
select pg_temp.login('003');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, array[%L]::uuid[], 'approved_partial', %L)$q$, :'so', :'a', :'seen'), 'QUOTE_CHANGED');
select pg_temp.login('002');
update public.service_order_items set unit_price_cents = case id when :'a' then 10000 else 50000 end where service_order_id = :'so';
select pg_temp.assert(public.quote_fingerprint(:'so') = :'seen', 'desfeita a troca, vale o que foi visto');
-- cada campo que a tela mostra
do $$
declare v_so uuid; v_b uuid; v_seen text; s text;
begin
  select service_order_id, id into v_so, v_b from public.service_order_items where description = 'Embreagem' and part_brand = 'Sachs';
  v_seen := public.quote_fingerprint(v_so);
  foreach s in array array['description = ''Embreagem recondicionada''', 'part_brand = ''Genérica''', 'part_reference = ''X1''', 'quantity = 2, unit_price_cents = 25000', 'kind = ''labor'''] loop
    begin
      execute format('update public.service_order_items set %s where id = %L', s, v_b);
      if public.quote_fingerprint(v_so) = v_seen then raise exception 'FALHOU: % não muda a impressão', s; end if;
      raise exception 'desfaz';
    exception when others then if sqlerrm <> 'desfaz' then raise; end if;
    end;
  end loop;
end $$;
update public.service_orders set discount_cents = 500 where id = :'so';
select pg_temp.assert(public.quote_fingerprint(:'so') <> :'seen', 'desconto entra na impressão');
update public.service_orders set discount_cents = 0 where id = :'so';
select pg_temp.login('004');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, null, 'rejected', %L)$q$, :'so', :'seen'), 'APPROVAL_REQUIRES_CUSTOMER');
select pg_temp.login('003');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, null, 'rejected', null)$q$, :'so'), 'QUOTE_CHANGED');
select public.decide_quote(:'so', array[:'a', :'b']::uuid[], 'approved_all', :'seen');
select pg_temp.assert((select items -> 0 ? 'part_brand' and total_cents = 60000 from public.quote_approvals where service_order_id = :'so'), 'a decisão guarda marca e referência');

-- ===== M6: checklist ==========================================================
select pg_temp.login('002');
insert into public.checklists(service_order_id, kind, km) values (:'so', 'check_in', 10000) returning id as ck \gset
insert into public.checklist_items(checklist_id, section, label, status) values (:'ck', 'Lataria', 'Porta', 'ok') returning id as ci \gset
select pg_temp.login('003');
select public.service_order_view(:'so') -> 'checklists' -> 0 ->> 'fingerprint' as seen \gset
select pg_temp.login('002');
update public.checklist_items set status = 'damaged', note = 'amassado já existia' where id = :'ci';
select pg_temp.login('003');
select pg_temp.expect_error(format('select public.confirm_checklist(%L, %L)', :'ck', :'seen'), 'CHECKLIST_CHANGED');
select pg_temp.login('002');
delete from public.checklist_items where id = :'ci';
insert into public.checklist_items(checklist_id, section, label, status) values (:'ck', 'Lataria', 'Porta', 'ok');
select pg_temp.assert(public.checklist_fingerprint(:'ck') = :'seen', 'regravar o mesmo conteúdo não muda a impressão');
select pg_temp.login('004');
select pg_temp.expect_error(format('select public.confirm_checklist(%L, %L)', :'ck', :'seen'), 'FORBIDDEN');
select pg_temp.login('006'); -- motorista da conta pode receber o carro
select public.confirm_checklist(:'ck', :'seen');
select pg_temp.login('002');
select pg_temp.expect_error(format($q$insert into public.checklist_items(checklist_id, section, label, status) values (%L, 'x', 'y', 'ok')$q$, :'ck'), 'CHECKLIST_LOCKED');

-- ===== M5: ex-funcionário =====================================================
update public.service_orders set status = 'completed' where id = :'so';
select public.deliver_service_order(:'so', 10010);
delete from public.workshop_employees where workshop_id = :'ws' and user_id = pg_temp.uid('006');
select pg_temp.login('006');
select pg_temp.expect_error(format('insert into public.reviews(workshop_id, author_id, service_order_id, rating) values (%L, auth.uid(), %L, 5)', :'ws', :'so'), 'REVIEW_OWN_WORKSHOP');
select pg_temp.expect_error('select * from public.workshop_former_employees', 'permission denied');

-- ===== vehicle_org e convites =================================================
select pg_temp.login('002');
select pg_temp.assert(public.vehicle_org(:'v3') is null, 'conta de veículo alheio não aparece');
select pg_temp.expect_error(format('select public.vehicle_org_internal(%L)', :'v3'), 'permission denied');
select pg_temp.expect_error(format($q$insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (%L, 'a@aud2.local', 'viewer', pg_temp.h('1'), auth.uid())$q$, :'org3'), 'FORBIDDEN');
select pg_temp.login('003');
select pg_temp.assert(public.vehicle_org(:'v3') = :'org3', 'quem é da conta continua vendo');
insert into public.organization_invitations(org_id, email, role, token_hash, invited_by, expires_at) values (:'org3', 'a@aud2.local', 'viewer', pg_temp.h('1'), auth.uid(), '2099-01-01');
select pg_temp.assert((select expires_at <= now() + interval '7 days' from public.organization_invitations where email = 'a@aud2.local'), 'convite vale no máximo 7 dias');

-- ===== Garantia: nota só da própria oficina ===================================
select pg_temp.expect_error(format($q$insert into public.warranties(vehicle_id, part_name, installed_at, invoice_path, created_by) values (%L, 'x', current_date, 'gallery/%s/a.png', auth.uid())$q$, :'v3', :'ws'), 'FILE_PATH_INVALID');
select pg_temp.login('002');
select pg_temp.expect_error(format($q$insert into public.warranties(vehicle_id, workshop_id, service_order_id, part_name, installed_at, invoice_path, created_by) values (%L, %L, %L, 'x', current_date, 'gallery/%s/a.png', auth.uid())$q$, :'v3', :'ws', :'so', :'org3'), 'FILE_PATH_INVALID');
insert into public.warranties(vehicle_id, workshop_id, service_order_id, part_name, installed_at, invoice_path, created_by) values (:'v3', :'ws', :'so', 'Embreagem', current_date, 'gallery/' || :'ws' || '/a.png', auth.uid());

-- ===== Correção de km no histórico compartilhado e na viagem ==================
select pg_temp.login('003');
insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at) values (:'v3', :'org3', pg_temp.h('d'), now() + interval '2 days');
select pg_temp.assert(public.shared_vehicle_report(pg_temp.h('d')) -> 'km_corrections' = '[]', 'sem correção');
select public.correct_odometer(:'v3', 9000, 'motivo particular');
select pg_temp.assert((select r -> 'km_corrections' -> 0 ->> 'from_km' = '10010' and r -> 'km_corrections' -> 0 ->> 'to_km' = '9000' and r::text !~ 'motivo particular'
  from (select public.shared_vehicle_report(pg_temp.h('d')) as r) x), 'o histórico conta que a km foi corrigida, sem o motivo');
select public.enable_phone_gps(:'v3', '1');
select pg_temp.assert((public.record_phone_trip(:'v3', 'aud2-trip-1', 100, now() - interval '30 hours', now() - interval '25 hours') ->> 'km')::int = 9000, 'viagem anterior à correção não soma');
select pg_temp.assert((public.record_phone_trip(:'v3', 'aud2-trip-2', 7, now() - interval '1 hour', now() + interval '1 second') ->> 'km')::int = 9007, 'viagem posterior soma');

-- ===== M1/M4: arquivos ========================================================
\set dir :org3 '/' :v3 '/'
select public.record_maintenance(:'v3', 'Freios', public.br_today(), 9007, 'self', '{}') as rec \gset
insert into public.maintenance_attachments(record_id, vehicle_id, org_id, doc_type, file_name, storage_path, mime_type, size_bytes, uploaded_by, created_at)
 values (:'rec', :'v3', :'org3', 'invoice', 'nota.pdf', :'dir' || 'nota.pdf', 'application/pdf', 100, auth.uid(), '2099-01-01');
select pg_temp.assert((select created_at <= now() from public.maintenance_attachments where record_id = :'rec'), 'a hora do registro é do banco');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name, metadata) values ('vehicle-files', %L, '{"contentLength": 9437184}')$q$, :'dir' || 'nota.pdf'), 'row-level security');
select set_config('storage.operation', 'storage.object.sign_upload_url', false);
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('vehicle-files', %L)$q$, :'dir' || 'nota.pdf'), 'row-level security');
select set_config('storage.operation', 'storage.object.upload', false);
insert into storage.objects(bucket_id, name, metadata) values ('vehicle-files', :'dir' || 'nota.pdf', '{"contentLength": 364}');
delete from storage.objects where name = :'dir' || 'nota.pdf';
select pg_temp.assert(exists (select 1 from storage.objects where name = :'dir' || 'nota.pdf'), 'anexo citado não se apaga');
insert into public.vehicle_documents(vehicle_id, org_id, doc_type, title, storage_path, mime_type, size_bytes, uploaded_by) values (:'v3', :'org3', 'other', 'x', :'dir' || 'd.pdf', 'application/pdf', 1, auth.uid()) returning id as d3 \gset
reset role; -- o que já está guardado conta pelo tamanho real
update storage.objects set metadata = '{"size": 999999999999}' where name = :'dir' || 'nota.pdf';
set role authenticated;
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('vehicle-files', %L)$q$, :'dir' || 'd.pdf'), 'row-level security');
reset role;
update storage.objects set metadata = '{"size": 100}' where name = :'dir' || 'nota.pdf';
set role authenticated;
insert into storage.objects(bucket_id, name) values ('vehicle-files', :'dir' || 'd.pdf');
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state) values (:'v3', :'org3', auth.uid(), 'Uno bom', 100, 'Campinas', 'SP') returning id as l3 \gset
insert into storage.objects(bucket_id, name) values ('listing-photos', :'l3' || '/1.jpg');
insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (:'l3', :'l3' || '/1.jpg', 'image/jpeg', 10), (:'l3', :'l3' || '/2.jpg', 'image/jpeg', 10);
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('listing-photos', %L)$q$, :'l3' || '/2.jpg'), 'row-level security');
delete from storage.objects where name = :'l3' || '/1.jpg';
select pg_temp.assert(exists (select 1 from storage.objects where name = :'l3' || '/1.jpg'), 'foto citada não se apaga');
delete from public.listing_photos where storage_path = :'l3' || '/1.jpg';
delete from storage.objects where name = :'l3' || '/1.jpg';
select pg_temp.assert(not exists (select 1 from storage.objects where name = :'l3' || '/1.jpg'), 'sem registro, a foto sai');

-- ===== A2: documento de prazo concluído =======================================
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on, document_id) values (:'v3', :'org3', 'insurance', 'Seguro', current_date + 1, :'d3') returning id as dl3 \gset
select public.complete_deadline(:'dl3', null);
select pg_temp.expect_error(format('update public.vehicle_deadlines set document_id = null where id = %L', :'dl3'), 'DEADLINE_CLOSED');
delete from public.vehicle_documents where id = :'d3';
select pg_temp.assert((select document_id is null and completed_at is not null from public.vehicle_deadlines where id = :'dl3'), 'o dono exclui o documento e o prazo continua concluído');

-- ===== A2: a exceção da exclusão não vale para o papel da API =================
select set_config('easycare.anonymize', 'on', false);
select pg_temp.assert(not public.anonymizing(), 'papel authenticated nunca liga a exceção');
select pg_temp.expect_error(format($q$update public.vehicle_share_links set label = 'x' where token_hash = %L$q$, pg_temp.h('d')), 'SHARE_IMMUTABLE');
select pg_temp.expect_error(format($q$update public.vehicle_deadlines set title = 'outro' where id = %L$q$, :'dl3'), 'DEADLINE_CLOSED');
select pg_temp.expect_error(format($q$update public.vehicle_listings set status = 'published' where id = %L$q$, :'l3'), 'LISTING_CONTACT_REQUIRED|VERIFICATION_REQUIRED');
select set_config('easycare.anonymize', '', false);
select pg_temp.expect_error(format('select public.anonymize_user(%L, %L)', pg_temp.uid('001'), pg_temp.uid('005')), 'permission denied');

-- ===== Exclusão de quem tem um registro em cada tabela ========================
-- O nome, o telefone, a placa e os documentos do titular aparecem em todo texto livre.
reset role;
select pg_temp.login('001');
\set T 'texto do ZEZINHO 11987654321'
update public.profiles set phone = '11987654321' where id = auth.uid();
update public.organizations set name = 'Garagem do ZEZINHO', tax_id = '12345678909' where id = :'org';
select public.create_workshop('Oficina do ZEZINHO', 'ZEZINHO Silva ME', '11222333000181', '11987654321', 'zezinho@aud2.local', 'Rua do ZEZINHO', '10', 'Bairro ZEZINHO', 'Campinas', 'SP', '13000000', :'T', '{}', '{car}') as wz \gset
update public.workshops set latitude = -22, longitude = -47, certifications = array[:'T'] where id = :'wz';
update public.workshops set name = 'Oficina ZEZINHO 2' where id = :'wz';
insert into public.workshop_services(workshop_id, name, description) values (:'wz', 'Revisão', :'T');
insert into public.workshop_photos(workshop_id, path, caption, created_by) values (:'wz', 'gallery/' || :'wz' || '/a.jpg', :'T', auth.uid());
select public.invite_workshop_employee(:'wz', 'amigo.zezinho@aud2.local', 'mechanic', pg_temp.h('2'));
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, plate, current_km, notes) values (:'org', auth.uid(), 'car', 'Fiat', 'Uno', 'ZEZ1A23', 10000, :'T') returning id as v \gset
update public.vehicles set notes = :'T' || ' de novo' where id = :'v';
\set dir :org '/' :v '/'
insert into public.vehicle_documents(vehicle_id, org_id, doc_type, title, storage_path, mime_type, size_bytes, uploaded_by) values (:'v', :'org', 'other', :'T', :'dir' || 'cnh.pdf', 'application/pdf', 10, auth.uid()) returning id as doc \gset
insert into storage.objects(bucket_id, name) values ('vehicle-files', :'dir' || 'orfao.jpg');
update public.vehicles set photo_path = :'dir' || 'orfao.jpg' where id = :'v';
-- prazos: concluído com documento, cancelado e aberto
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on, notes, document_id) values (:'v', :'org', 'insurance', :'T', current_date + 9, :'T', :'doc') returning id as dl \gset
select public.complete_deadline(:'dl', current_date + 400);
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on, document_id) values (:'v', :'org', 'other', :'T', current_date + 9, :'doc') returning id as dl2 \gset
update public.vehicle_deadlines set canceled_at = now(), cancel_reason = :'T' where id = :'dl2';
-- links: vencido não, ativo com rótulo e revogado com rótulo
insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, label, expires_at) values (:'v', :'org', pg_temp.h('3'), :'T', now() + interval '2 days'), (:'v', :'org', pg_temp.h('5'), :'T', now() + interval '2 days');
update public.vehicle_share_links set revoked_at = now() where token_hash = pg_temp.h('5');
-- manutenção, abastecimento, checklist e km
select id as oil from public.maintenance_catalog where code = 'engine_oil' \gset
select public.record_maintenance(:'v', :'T', public.br_today(), 10010, 'third_party', array[:'oil']::uuid[], :'T', 100, 200, :'T', :'T', '[{"name":"Filtro"}]') as r1 \gset
select public.record_maintenance(:'v', :'T', public.br_today(), 10010, 'self', '{}') as r2 \gset
update public.maintenance_records set voided_at = now(), voided_by = auth.uid(), void_reason = :'T' where id = :'r2';
insert into public.maintenance_attachments(record_id, vehicle_id, org_id, doc_type, file_name, storage_path, mime_type, size_bytes, uploaded_by) values (:'r1', :'v', :'org', 'invoice', :'T', :'dir' || 'nota.pdf', 'application/pdf', 10, auth.uid());
insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents, station, notes) values (:'v', :'org', public.br_today(), 10020, 'gasoline', 10, 100, :'T', :'T'), (:'v', :'org', public.br_today(), 10030, 'gasoline', 10, 100, :'T', :'T');
update public.fuel_logs set voided_at = now(), void_reason = :'T' where org_id = :'org' and km = 10030;
insert into public.vehicle_checklists(vehicle_id, org_id, notes, items) values (:'v', :'org', :'T', jsonb_build_array(jsonb_build_object('key', 'oleo', 'label', 'Óleo', 'status', 'ok', 'note', :'T')));
insert into public.vehicle_odometer_readings(vehicle_id, km, source, recorded_by, note) values (:'v', 10040, 'manual', auth.uid(), :'T');
select public.correct_odometer(:'v', 10050, :'T');
insert into public.vehicle_specifications(vehicle_id, oil_spec, source_type, source_reference) values (:'v', :'T', 'user_defined', :'T');
insert into public.maintenance_intervals(catalog_id, vehicle_id, km_interval, technical_notes, usage_conditions, source_type, source_reference, confidence, created_by) values (:'oil', :'v', 5000, :'T', :'T', 'user_defined', :'T', 'low', auth.uid());
insert into public.maintenance_schedules(vehicle_id, catalog_id) values (:'v', :'oil') on conflict do nothing;
insert into public.warranties(vehicle_id, part_name, installed_at, conditions, created_by) values (:'v', 'Bateria', current_date, :'T', auth.uid());
-- telemetria, chave, motorista, assistente, avisos
select public.enable_phone_gps(:'v', '1');
select public.record_phone_trip(:'v', 'aud2-zez-1', 5, now() - interval '1 hour', now() + interval '1 second');
select public.create_telemetry_source(:'v', 'tracker', 'Rastreador ZEZINHO', 'ec_tel_ABCDEFGH', pg_temp.h('6'), '1');
select public.create_api_key(:'org', 'Chave ZEZINHO', array['read'], 5, 'ec_live_ABCDEFGH', pg_temp.h('7'));
select pg_temp.login('003');
select public.set_driver_license(:'org3', pg_temp.uid('001'), 'B', current_date + 90);
insert into public.vehicle_drivers(org_id, vehicle_id, user_id, starts_on, created_by) values (:'org3', :'v3', pg_temp.uid('001'), current_date, auth.uid());
select public.set_drivers_only_assigned(:'org3', true);
select pg_temp.login('001');
insert into public.ai_consultations(org_id, vehicle_id, user_id, symptom, alerts, answer, model) values (:'org', :'v', auth.uid(), :'T', '{}', '{}', 'x');
insert into public.consents(user_id, kind, version, granted, ip_address, user_agent) values (auth.uid(), 'ai_assistant', 'v1', true, '10.0.0.1', 'ZEZINHO browser');
select public.ai_reserve(:'v');
insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://fcm.googleapis.com/zezinho', 'x', 'y');
insert into public.notifications(user_id, org_id, kind, title, body) values (auth.uid(), :'org', 'system', :'T', :'T') returning id as nt \gset
insert into public.notification_deliveries(notification_id, channel, status) values (:'nt', 'in_app', 'sent');
insert into public.organization_invitations(org_id, email, role, token_hash, invited_by) values (:'org', 'irmao.zezinho@aud2.local', 'viewer', pg_temp.h('8'), auth.uid());
-- oficina: agendamento, OS entregue, chat, orçamento, checklist assinado e avaliação
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, contact_name, contact_phone, description) values (:'v', :'org', :'ws', auth.uid(), now() + interval '3 days', 'ZEZINHO', '11987654321', :'T') returning id as ap \gset
insert into public.appointment_photos(appointment_id, path, created_by) values (:'ap', 'appointment/' || :'ap' || '/a.jpg', auth.uid());
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (:'v', :'ws', 'history', auth.uid());
select pg_temp.login('002');
update public.appointments set status = 'confirmed' where id = :'ap';
select public.open_service_order(:'ws', :'v', :'ap', 10060, :'T') as soz \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'soz', 'labor', 'Revisão', 10000) returning id as iz \gset
select public.open_conversation(:'soz') as conv \gset
insert into public.checklists(service_order_id, kind, km) values (:'soz', 'check_in', 10060) returning id as ckz \gset
insert into public.checklist_items(checklist_id, section, label, status) values (:'ckz', 'Lataria', 'Porta', 'ok');
insert into public.checklist_photos(checklist_id, path, created_by) values (:'ckz', 'checklist/' || :'soz' || '/b.jpg', auth.uid());
select pg_temp.login('001');
insert into public.chat_messages(conversation_id, sender_id, kind, body) values (:'conv', auth.uid(), 'text', :'T');
insert into public.chat_messages(conversation_id, sender_id, kind, attachment_path, attachment_name, attachment_mime) values (:'conv', auth.uid(), 'document', 'chat/' || :'conv' || '/cnh.pdf', 'cnh ZEZINHO.pdf', 'application/pdf');
insert into storage.objects(bucket_id, name) values ('workshop-files', 'signature/' || :'soz' || '/s.png');
select public.decide_quote(:'soz', array[:'iz']::uuid[], 'approved_all', public.quote_fingerprint(:'soz'), :'T');
select public.confirm_checklist(:'ckz', public.checklist_fingerprint(:'ckz'), 'signature/' || :'soz' || '/s.png');
insert into public.notifications(user_id, kind, title, body, link) values (pg_temp.uid('002'), 'appointment', 'Novo pedido', 'ZEZINHO pediu horário', '/app/oficina/agenda'), (pg_temp.uid('002'), 'service_order', 'Orçamento aprovado', :'T', '/app/oficina/os/' || :'soz'),
 (pg_temp.uid('002'), 'chat', 'Nova mensagem de cliente', 'recado', '/app/oficina/conversas/' || :'conv'), (pg_temp.uid('002'), 'system', 'Aviso da plataforma', 'Continua', null);
select pg_temp.login('002');
insert into public.warranties(vehicle_id, workshop_id, service_order_id, part_name, installed_at, created_by) values (:'v', :'ws', :'soz', 'Vela', current_date, auth.uid()) returning id as wa \gset
insert into public.service_order_files(service_order_id, kind, path, name, mime_type, note, created_by) values (:'soz', 'after', 'order/' || :'soz' || '/c.jpg', :'T', 'image/jpeg', :'T', auth.uid());
insert into public.warranty_files(warranty_id, kind, path, created_by) values (:'wa', 'invoice', 'warranty/' || :'wa' || '/n.pdf', auth.uid());
update public.service_orders set status = 'completed' where id = :'soz';
select public.deliver_service_order(:'soz', 10070) as rz \gset
select public.add_order_payment(:'soz', 1000, 'pix', current_date - 1, gen_random_uuid());
insert into public.workshop_parts(workshop_id, name) values (:'ws', 'Vela') returning id as pz \gset
select public.move_part(:'pz', 'in', 1, gen_random_uuid());
select pg_temp.login('001');
insert into public.reviews(workshop_id, author_id, service_order_id, rating, comment) values (:'ws', auth.uid(), :'soz', 4, :'T');
-- anúncios: vendido (encerrado) e o de outra pessoa, com favorito, mensagem, contato e denúncia
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, description, price_cents, city, state, contact_name, contact_phone) values (:'v', :'org', auth.uid(), 'Carro do ZEZINHO', :'T', 100, 'Campinas', 'SP', 'ZEZINHO', '11987654321') returning id as lz \gset
insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (:'lz', :'lz' || '/1.jpg', 'image/jpeg', 10);
select public.submit_listing_verification(:'lz', 'v1.r.a.b', 'v1.c.a.b', :'lz' || '/00000000-0000-0000-0000-000000000009.pdf') as ver \gset
select pg_temp.login('005');
select public.review_listing_verification(:'ver', true);
select pg_temp.login('001');
update public.vehicle_listings set status = 'sold' where id = :'lz';
insert into public.listing_favorites(user_id, listing_id) values (auth.uid(), :'l3');
insert into public.listing_contact_reveals(user_id, listing_id) values (auth.uid(), :'l3');
insert into public.listing_messages(listing_id, sender_id, sender_name, reply_contact, body) values (:'l3', auth.uid(), 'ZEZINHO', '11987654321', :'T');
insert into public.listing_reports(listing_id, reporter_id, reason) values (:'l3', auth.uid(), :'T') returning id as rep \gset
select pg_temp.login('005');
update public.listing_reports set status = 'dismissed' where id = :'rep';
select pg_temp.login('');
insert into public.service_order_links(service_order_id, token_hash, expires_at) values (:'soz', repeat('d', 64), now() + interval '1 day');
insert into public.walk_in_claims(customer_id, workshop_id, user_id) select customer_id, workshop_id, pg_temp.uid('001') from public.service_orders where id = :'soz';
insert into public.payments(org_id, amount_cents, status, gateway, gateway_payment_id) values (:'org', 1000, 'received', 'asaas', 'pay_aud2');
insert into public.payment_refunds(payment_id, org_id, gateway_payment_id, amount_cents, method, reason, error, state) select id, org_id, gateway_payment_id, amount_cents, 'pix', :'T', :'T', 'failed' from public.payments where gateway_payment_id = 'pay_aud2';
insert into public.data_subject_requests(user_id, kind, details, status, response) values (pg_temp.uid('001'), 'access', :'T', 'completed', :'T');
insert into public.upload_tickets(user_id, mime_type, size_bytes) values (pg_temp.uid('001'), 'application/pdf', 10) returning id as up \gset
insert into storage.objects(bucket_id, name) values ('upload-inbox', pg_temp.uid('001') || '/' || :'up');
insert into public.data_subject_requests(user_id, kind, details) values (pg_temp.uid('001'), 'deletion', :'T') returning id as dsr \gset

-- nenhuma tabela ficou de fora do ensaio
do $$ declare r record; v_n bigint; begin
  for r in select b.t, b.n from before_counts b where b.t not in ('maintenance_catalog','vehicle_makes','vehicle_models','vehicle_versions','subscription_plans','platform_announcements','payment_webhook_events','rate_counters','storage_deletions','job_runs')
             and b.t not like 'gateway\_%' loop
    execute format('select count(*) from public.%I', r.t) into v_n;
    if v_n <= r.n then raise exception 'FALHOU: a tabela % não tem registro no ensaio de exclusão', r.t; end if;
  end loop;
end $$;
select count(*) as recs, sum(total_cost_cents) as cost from public.maintenance_records where vehicle_id = :'v' \gset
-- contratação enviada ao gateway e ainda sem resposta segura a exclusão (tabela da migration 0800, quando existir)
select set_config('aud2.org', :'org', false);
do $$ begin
  if to_regclass('public.gateway_checkout_intents') is null then return; end if;
  execute 'insert into public.gateway_checkout_intents(org_id, plan_id, billing_cycle, amount_cents, gateway_customer_id) select $1, id, ''monthly'', 100, ''cus_aud2'' from public.subscription_plans where code = ''family''' using current_setting('aud2.org')::uuid;
  perform pg_temp.expect_error($q$select public.anonymize_user(pg_temp.uid('001'), pg_temp.uid('005'))$q$, 'SUBSCRIPTION_ACTIVE');
  execute 'update public.gateway_checkout_intents set state = ''failed'', resolved_at = now() where org_id = $1' using current_setting('aud2.org')::uuid;
end $$;
update public.data_subject_requests set contacted_at = now(), contacted_by = pg_temp.uid('005') where id = :'dsr';
select public.anonymize_user(pg_temp.uid('001'), pg_temp.uid('005'), :'dsr', 'Seus dados foram excluídos.');

-- varredura: nenhum texto do titular em nenhuma coluna
do $$ declare r record; v_found text; v_all text := ''; begin
  for r in select tablename as t from pg_tables where schemaname = 'public' loop
    execute format($q$select string_agg(distinct k.key, ',') from public.%I x, jsonb_each(to_jsonb(x)) k where k.value::text ~* 'zezinho|11987654321|ZEZ1A23|12345678909|11222333000181'$q$, r.t) into v_found;
    if v_found is not null then v_all := v_all || r.t || '(' || v_found || ') '; end if;
  end loop;
  if v_all <> '' then raise exception 'FALHOU: sobrou dado pessoal em %', v_all; end if;
end $$;
select pg_temp.assert((select count(*) = :recs and sum(total_cost_cents) = :cost from public.maintenance_records where vehicle_id = :'v'), 'histórico técnico e custos preservados');
select pg_temp.assert((select title = (select name from public.maintenance_catalog where id = :'oil') and km = 10010 from public.maintenance_records where id = :'r1'), 'título vira o item do catálogo');
select pg_temp.assert((select count(*) = 2 and bool_and(total_cents = 100) from public.fuel_logs where vehicle_id = :'v'), 'abastecimentos preservados');
select pg_temp.assert((select items -> 0 ->> 'status' = 'ok' and not (items -> 0 ? 'note') from public.vehicle_checklists where vehicle_id = :'v'), 'resultado do checklist preservado');
select pg_temp.assert((select rating = 4 and comment is null from public.reviews where service_order_id = :'soz'), 'nota fica, comentário sai');
select pg_temp.assert((select count(*) from public.chat_messages where conversation_id = :'conv' and sender_id = pg_temp.uid('001') and body like 'Mensagem removida%' and attachment_path is null) = 2, 'chat sem o texto e o anexo');
select pg_temp.assert((select total_cents = 10000 and note is null and decision = 'approved_all' from public.quote_approvals where service_order_id = :'soz'), 'decisão e valor preservados');
select pg_temp.assert((select count(*) from public.payments where org_id = :'org') = 1, 'pagamentos preservados');
select pg_temp.assert((select array_agg(title) from public.notifications where user_id = pg_temp.uid('002') and kind = 'system') = array['Aviso da plataforma'], 'só saem os avisos sobre o titular');
select pg_temp.assert((select status = 'suspended' and name = 'Oficina encerrada' and cnpj is null and street is null and latitude is null from public.workshops where id = :'wz'), 'oficina de uma pessoa só sem identificação');
select pg_temp.assert((select count(*) from public.storage_deletions where path in (:'dir' || 'cnh.pdf', :'dir' || 'nota.pdf', :'dir' || 'orfao.jpg', 'chat/' || :'conv' || '/cnh.pdf', 'signature/' || :'soz' || '/s.png', 'appointment/' || :'ap' || '/a.jpg', :'lz' || '/1.jpg')) = 7, 'todos os arquivos na fila');
select pg_temp.assert((select count(*) from public.storage_deletions where bucket = 'upload-inbox' and path = pg_temp.uid('001') || '/' || :'up') = 1 and not public.storage_path_in_use('upload-inbox', 'x') and not exists (select 1 from public.upload_tickets where user_id = pg_temp.uid('001')), 'envio em passagem também sai');

-- ===== M3: token emitido antes da exclusão ====================================
set role authenticated;
select pg_temp.login('001');
update public.profiles set full_name = 'voltei' where id = auth.uid();
update public.vehicles set plate = 'ZEZ1A23', archived_at = null where id = :'v';
select pg_temp.assert(not public.is_org_member(:'org') and not public.is_workshop_member(:'wz') and not public.is_platform_staff(), 'sem vínculo com a sessão antiga');
select pg_temp.assert((select count(*) from public.organizations) = 0 and (select count(*) from public.chat_messages) = 0, 'não lê mais nada');
select pg_temp.expect_error($q$select public.create_organization('De novo', 'family')$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select public.create_workshop('De novo', null, null, null, null, null, null, null, null, null, null, null, '{}', '{car}')$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$insert into public.data_subject_requests(user_id, kind, status) values (auth.uid(), 'access', 'open')$q$, 'row-level security');
reset role;
select pg_temp.assert((select full_name from public.profiles where id = pg_temp.uid('001')) = 'Conta excluída' and (select plate is null from public.vehicles where id = :'v'), 'nada foi regravado');
select pg_temp.login('');
\echo '  ✓ 2ª auditoria: impressão do orçamento e do checklist, exclusão completa, arquivos citados, cota real, vínculos e sessão antiga'
