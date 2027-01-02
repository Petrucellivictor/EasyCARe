-- Cliente sem o app, link da OS e arquivos (migration 20270102000300).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000f10' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
  (pg_temp.uid('01'), 'oficina@balcao.local', '{"full_name":"Oficina A"}'), (pg_temp.uid('02'), 'outra@balcao.local', '{"full_name":"Oficina B"}'),
  (pg_temp.uid('03'), 'dono@balcao.local', '{"full_name":"Dono do app"}'), (pg_temp.uid('04'), 'mecanico@balcao.local', '{"full_name":"Mecânico"}');
insert into public.workshops(name, status, created_by) values ('Balcão A', 'approved', pg_temp.uid('01')) returning id as wa \gset
insert into public.workshops(name, status, created_by) values ('Balcão B', 'approved', pg_temp.uid('02')) returning id as wb \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'wa', pg_temp.uid('01'), 'owner'), (:'wb', pg_temp.uid('02'), 'owner'), (:'wa', pg_temp.uid('04'), 'mechanic') on conflict do nothing;
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'wa', 'Revisão', 60) returning id as svc \gset
select id as orgdono from public.organizations where owner_id = pg_temp.uid('03') \gset

-- ===== 1. Cadastro =====
select pg_temp.login('01'); set role authenticated;
select public.register_walk_in(:'wa', null, 'Maria Balcão', '(11) 90000-0000', 'Maria@Exemplo.local', '{"vehicle_type":"car","make_name":"Fiat","model_name":"Uno","plate":"bal-1a23","current_km":"50000"}') as carro \gset
select id as cliente from public.workshop_customers where workshop_id = :'wa' \gset
select pg_temp.assert((select plate = 'BAL1A23' and current_km = 50000 from public.vehicles where id = :'carro'), 'a oficina lê o veículo cadastrado');
select public.register_walk_in(:'wa', :'cliente', null, null, null, '{"vehicle_type":"boat","make_name":"Focker","model_name":"242","hull_registration":"bal-9"}') as lancha \gset
select pg_temp.assert((select count(*) = 1 from public.workshop_customers where workshop_id = :'wa'), 'segundo veículo fica no mesmo cliente');
select pg_temp.expect_error(format($q$select public.register_walk_in(%L, null, 'João', null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol","plate":"BAL1A23"}')$q$, :'wa'), 'WALK_IN_VEHICLE_EXISTS');
select pg_temp.expect_error(format($q$select public.register_walk_in(%L, null, 'J', null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol"}')$q$, :'wa'), 'NAME_REQUIRED');
select pg_temp.expect_error(format($q$select public.register_walk_in(%L, null, 'João', null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol"}')$q$, :'wb'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$update public.workshop_customers set org_id = %L where id = %L$q$, :'orgdono', :'cliente'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$insert into public.workshop_customers(workshop_id, name, org_id) values (%L, 'X', %L)$q$, :'wa', :'orgdono'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$delete from public.workshop_customers where id = %L$q$, :'cliente'), 'CUSTOMER_IN_USE');
select public.update_walk_in(:'cliente', 'Maria Souza', '11', null, :'carro', '{"vehicle_type":"car","make_name":"Fiat","model_name":"Uno Mille","plate":"BAL1A24"}');
select pg_temp.assert((select model_name = 'Uno Mille' and current_km = 50000 from public.vehicles where id = :'carro'), 'correção não mexe na leitura');
-- outra oficina não vê nada
reset role; select pg_temp.login('02'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.vehicles where id = :'carro') and not exists (select 1 from public.workshop_customers where id = :'cliente'), 'outra oficina não vê o cliente');
select pg_temp.expect_error(format($q$select public.update_walk_in(%L, 'Invasor', null, null)$q$, :'cliente'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.book_walk_in(%L, %L, now() + interval '2 days')$q$, :'wb', :'carro'), 'CUSTOMER_USES_APP');
-- dono do app não vira conta de balcão
reset role; select pg_temp.login('03'); set role authenticated;
select pg_temp.expect_error(format($q$update public.organizations set walk_in_workshop_id = %L where id = %L$q$, :'wa', :'orgdono'), 'permission denied');
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'orgdono', 'car', 'GM', 'Onix', 10, auth.uid()) returning id as doapp \gset
insert into public.vehicle_access_grants(vehicle_id, workshop_id, granted_by) values (:'doapp', :'wa', auth.uid());

-- ===== 2. Agendamento =====
reset role; select pg_temp.login('04'); set role authenticated;
select public.book_walk_in(:'wa', :'carro', now() + interval '2 days', array[:'svc']::uuid[], 'Barulho') as ag \gset
select pg_temp.assert((select status = 'confirmed' and booked_by_workshop and contact_name = 'Maria Souza' and confirmed_start = requested_start from public.appointments where id = :'ag'), 'agendamento nasce confirmado');
select pg_temp.expect_error(format($q$select public.book_walk_in(%L, %L, now() - interval '1 day')$q$, :'wa', :'carro'), 'APPOINTMENT_IN_PAST');
select pg_temp.expect_error(format($q$select public.book_walk_in(%L, %L, now() + interval '1 day')$q$, :'wa', :'doapp'), 'CUSTOMER_USES_APP');
select public.open_service_order(:'wa', :'carro', :'ag', 50100, 'Barulho') as os \gset
select pg_temp.assert((select customer_id = :'cliente' from public.service_orders where id = :'os'), 'OS fica no cliente do balcão, não em quem digitou');
select public.open_service_order(:'wa', :'doapp', null, 10, null) as osapp \gset
select pg_temp.assert((select c.user_id = pg_temp.uid('03') and c.org_id is null from public.service_orders s join public.workshop_customers c on c.id = s.customer_id where s.id = :'osapp'), 'cliente do app segue como antes');

select pg_temp.expect_error(format($q$select public.open_conversation(%L, null)$q$, :'os'), 'CHAT_CLOSED');
-- ===== 3. Link e resposta =====
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os', 'labor', 'Troca de coxim', 10000) returning id as i1 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os', 'part', 'Coxim', 20000) returning id as i2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'osapp', 'labor', 'Óleo', 5000) returning id as i3 \gset
select repeat('a', 64) as tk \gset
select public.create_order_link(:'os', :'tk');
select pg_temp.expect_error(format($q$select public.create_order_link(%L, repeat('b', 64))$q$, :'osapp'), 'CUSTOMER_USES_APP');
select pg_temp.expect_error($q$select token_hash from public.service_order_links$q$, 'permission denied');
select pg_temp.expect_error(format($q$update public.service_order_items set approval_status = 'approved' where id = %L$q$, :'i1'), 'APPROVAL_REQUIRES_CUSTOMER|row-level');
select pg_temp.expect_error(format($q$select public.decide_quote(%L, null, 'rejected', '')$q$, :'os'), 'APPROVAL_REQUIRES_CUSTOMER');
select public.quote_fingerprint(:'os') as fp \gset
select public.quote_fingerprint(:'osapp') as fpapp \gset
select pg_temp.expect_error(format($q$select public.apply_quote_decision(%L, null, 'rejected', %L, null, 'app', null)$q$, :'os', :'fp'), 'permission denied');
select pg_temp.expect_error(format($q$select public.answer_by_link(%L, array[%L]::uuid[], 'approved_partial', %L, null, 'Maria')$q$, :'tk', :'i1', :'fp'), 'LINK_IS_FOR_CUSTOMER');
select pg_temp.expect_error(format($q$select public.record_quote_answer(%L, array[%L]::uuid[], 'approved_partial', %L, 'Aprovou por telefone')$q$, :'osapp', :'i3', :'fpapp'), 'APPROVAL_REQUIRES_CUSTOMER');
select pg_temp.expect_error(format($q$select public.record_quote_answer(%L, array[%L]::uuid[], 'approved_partial', %L, '')$q$, :'os', :'i1', :'fp'), 'ANSWER_NOTE_REQUIRED');

insert into public.service_order_files(service_order_id, kind, path, name, mime_type) values (:'os', 'before', 'order/' || :'os' || '/a.jpg', 'antes.jpg', 'image/jpeg') returning id as f1 \gset
insert into public.service_order_files(service_order_id, kind, path, name, mime_type, visible_to_customer) values (:'os', 'report', 'order/' || :'os' || '/b.pdf', 'interno.pdf', 'application/pdf', false) returning id as f2 \gset
insert into public.service_order_files(service_order_id, kind, path, name, mime_type, visible_to_customer) values (:'osapp', 'report', 'order/' || :'osapp' || '/c.pdf', 'interno.pdf', 'application/pdf', false);
insert into public.service_order_files(service_order_id, kind, path, name, mime_type) values (:'osapp', 'invoice', 'order/' || :'osapp' || '/d.pdf', 'nota.pdf', 'application/pdf');
select pg_temp.expect_error(format($q$insert into public.service_order_files(service_order_id, kind, path, name, mime_type) values (%L, 'before', 'order/%s/z.jpg', 'z', 'image/jpeg')$q$, :'os', :'osapp'), 'FILE_PATH_INVALID');

reset role; select pg_temp.login(''); set role anon;
select public.order_by_link(:'tk') as visto \gset
select pg_temp.assert((:'visto'::jsonb ->> 'status') = 'ok' and jsonb_array_length(:'visto'::jsonb -> 'files') = 1 and (:'visto'::jsonb -> 'vehicle' ->> 'plate') = 'BAL-•••4', 'link mostra só o que é do cliente');
select pg_temp.assert((:'visto'::jsonb -> 'vehicle' ->> 'electric') = 'false' and (:'visto'::jsonb -> 'items' -> 0) ? 'system', 'link informa se o veículo é elétrico e o sistema de cada item');
select pg_temp.assert(:'visto' not like '%Maria%' and :'visto' not like '%order/%', 'link não traz contato nem caminho de arquivo');
select pg_temp.assert(public.order_link_file(:'tk', :'f1') is not null and public.order_link_file(:'tk', :'f2') is null, 'arquivo interno não abre pelo link');
select pg_temp.assert(public.order_by_link(repeat('c', 64)) ->> 'status' = 'not_found', 'link inexistente');
select pg_temp.expect_error($q$select * from public.service_order_files$q$, 'permission denied');
select pg_temp.expect_error(format($q$select public.answer_by_link(%L, array[%L]::uuid[], 'approved_partial', 'outra', null, 'Maria')$q$, :'tk', :'i1'), 'QUOTE_CHANGED');
select pg_temp.expect_error(format($q$select public.answer_by_link(%L, array[%L]::uuid[], 'approved_partial', %L, null, '')$q$, :'tk', :'i1', :'fp'), 'SIGNER_REQUIRED');
-- item de outra OS é ignorado, não aprovado
select public.answer_by_link(:'tk', array[:'i1', :'i3']::uuid[], 'approved_partial', :'fp', null, 'Maria Souza');
reset role;
select pg_temp.assert((select approval_status = 'approved' and approved_by is null from public.service_order_items where id = :'i1') and (select approval_status = 'rejected' from public.service_order_items where id = :'i2')
  and (select approval_status = 'pending' from public.service_order_items where id = :'i3'), 'só os itens marcados desta OS');
select pg_temp.assert((select channel = 'link' and signer_name = 'Maria Souza' and decided_by is null and decision = 'approved_partial' from public.quote_approvals where service_order_id = :'os'), 'resposta pelo link identificada');

-- item adicional, aprovado no balcão
select pg_temp.login('01'); set role authenticated;
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os', 'part', 'Parafuso', 500) returning id as i4 \gset
select public.record_quote_answer(:'os', array[:'i4']::uuid[], 'approved_partial', public.quote_fingerprint(:'os'), 'Aprovou por telefone às 10h');
select pg_temp.assert((select channel = 'workshop' and decided_by = auth.uid() and signer_name = 'Maria Souza' from public.quote_approvals where service_order_id = :'os' and channel <> 'link'), 'balcão fica no nome de quem registrou');
select pg_temp.assert(public.revoke_order_links(:'os') = 1, 'encerra os links');
reset role; select pg_temp.login(''); set role anon;
select pg_temp.assert(public.order_by_link(:'tk') ->> 'status' = 'revoked' and public.order_link_file(:'tk', :'f1') is null, 'link encerrado não abre nada');
select pg_temp.expect_error(format($q$select public.answer_by_link(%L, null, 'rejected', '', null, 'Maria')$q$, :'tk'), 'LINK_CLOSED');

-- ===== 4. Arquivos =====
reset role; select pg_temp.login('03'); set role authenticated;
select pg_temp.assert((select count(*) = 1 from public.service_order_files), 'dono do app vê só o arquivo liberado');
select pg_temp.assert(public.workshop_file_access('order/' || :'osapp' || '/d.pdf', false) and not public.workshop_file_access('order/' || :'osapp' || '/c.pdf', false)
  and not public.workshop_file_access('order/' || :'osapp' || '/x.pdf', true) and not public.workshop_file_access('order/' || :'os' || '/a.jpg', false), 'acesso ao arquivo segue a mesma regra');
reset role; select pg_temp.login('02'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.service_order_files) and not public.workshop_file_access('order/' || :'os' || '/a.jpg', false), 'outra oficina não lê arquivo');

-- ===== 5. Entrega e remoção dos dados =====
reset role; select pg_temp.login('01'); set role authenticated;
update public.service_orders set status = 'in_service' where id = :'os';
update public.service_orders set status = 'completed' where id = :'os';
insert into public.checklists(service_order_id, kind, km, notes) values (:'os', 'check_in', 50000, 'Carro da Maria') returning id as ck \gset
insert into public.checklist_photos(checklist_id, path, created_by) values (:'ck', 'checklist/' || :'os' || '/p.jpg', auth.uid());
insert into public.checklist_items(checklist_id, section, label, status, note, photo_path) values (:'ck', 'Exterior', 'Lataria', 'damaged', 'Maria avisou do risco', 'checklist/' || :'os' || '/i.jpg');
update public.service_orders set diagnosis = 'Maria relatou ruído', recommended_services = 'Ligar para Maria' where id = :'os';
reset role;
update public.appointments set response_note = 'Maria confirma' where id = :'ag';
insert into public.appointment_events(appointment_id, to_status, note) values (:'ag', 'confirmed', 'Maria ligou');
insert into public.notifications(user_id, kind, title, body, link) values (pg_temp.uid('01'), (enum_range(null::public.notification_kind))[1], 'Aprovado', 'Respondido por Maria Souza', '/app/oficina/os/' || :'os');
select pg_temp.assert(exists (select 1 from public.notifications where link = '/app/oficina/os/' || :'os'), 'há aviso para limpar');
select public.so_unlinked_requests(:'os', '{}') as soltos \gset
select pg_temp.login('01'); set role authenticated;
select public.deliver_service_order(:'os', 50200, '{}', :'soltos') is not null as entregue \gset
select pg_temp.assert(:'entregue' and (select current_km = 50200 from public.vehicles where id = :'carro'), 'entrega atualiza a leitura');
select pg_temp.expect_error(format($q$delete from public.service_order_files where id = %L$q$, :'f1'), 'SO_CLOSED');
select pg_temp.expect_error(format($q$update public.service_order_files set visible_to_customer = false where id = %L$q$, :'f1'), 'SO_CLOSED');
update public.service_order_files set visible_to_customer = true where id = :'f2';
insert into public.service_order_files(service_order_id, kind, path, name, mime_type) values (:'os', 'invoice', 'order/' || :'os' || '/n.pdf', 'nota.pdf', 'application/pdf');
insert into public.warranties(vehicle_id, workshop_id, service_order_id, part_name, installed_at, created_by) select vehicle_id, workshop_id, id, 'Pastilha', current_date, auth.uid() from public.service_orders where id = :'os' returning id as gar \gset
update public.warranties set conditions = 'Em nome de Maria' where id = :'gar';
insert into public.warranty_files(warranty_id, kind, path, created_by) values (:'gar', 'invoice', 'warranty/' || :'gar' || '/n.pdf', auth.uid());
-- levar o cadastro para outra oficina não pode dar controle sobre ele
reset role; insert into public.workshops(name, status, created_by) values ('Do mecânico', 'approved', pg_temp.uid('04')) returning id as wm \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'wm', pg_temp.uid('04'), 'owner') on conflict do nothing;
select pg_temp.login('04'); set role authenticated;
select pg_temp.expect_error(format($q$update public.workshop_customers set workshop_id = %L where id = %L$q$, :'wm', :'cliente'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$update public.workshop_customers set user_id = auth.uid() where id = %L$q$, :'cliente'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$update public.workshop_customers set erased_at = now() where id = %L$q$, :'cliente'), 'FORBIDDEN');
-- mesmo com o registro já adulterado, a remoção confere a oficina da conta
reset role; select pg_temp.login(''); update public.workshop_customers set workshop_id = :'wm' where id = :'cliente';
set role service_role; select pg_temp.expect_error(format($q$select public.erase_walk_in(%L, %L)$q$, :'cliente', pg_temp.uid('04')), 'FORBIDDEN');
reset role; update public.workshop_customers set workshop_id = :'wa' where id = :'cliente'; select pg_temp.login('01'); set role authenticated;
select pg_temp.expect_error(format($q$select public.erase_walk_in(%L, auth.uid())$q$, :'cliente'), 'permission denied');
reset role; select pg_temp.login(''); set role service_role;
select pg_temp.expect_error(format($q$select public.erase_walk_in(%L, %L)$q$, :'cliente', pg_temp.uid('04')), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.erase_walk_in(%L, %L)$q$, :'cliente', pg_temp.uid('02')), 'FORBIDDEN');
select public.erase_walk_in(:'cliente', pg_temp.uid('01'));
reset role;
select pg_temp.assert((select name = 'Cliente removido' and phone is null from public.workshop_customers where id = :'cliente') and (select plate is null and archived_at is not null from public.vehicles where id = :'carro')
  and not exists (select 1 from public.service_order_files where service_order_id = :'os') and (select count(*) = 3 from public.storage_deletions where path like 'order/' || :'os' || '/%')
  and not exists (select 1 from public.checklist_photos where checklist_id = :'ck') and (select notes is null from public.checklists where id = :'ck') and not exists (select 1 from public.warranty_files where warranty_id = :'gar')
  and (select count(*) = 2 from public.storage_deletions where path in ('checklist/' || :'os' || '/p.jpg', 'warranty/' || :'gar' || '/n.pdf'))
  and not exists (select 1 from public.quote_approvals where service_order_id = :'os' and (signer_name is not null or note is not null))
  and not exists (select 1 from public.audit_logs l join public.workshop_customers c on c.org_id = l.org_id where c.id = :'cliente' and l.metadata::text ~ 'BAL1A2|Maria')
  and (select total_cost_cents = 10500 from public.maintenance_records where service_order_id = :'os'), 'sai quem é a pessoa, ficam serviço e valor');
select pg_temp.assert(not exists (select 1 from public.checklist_items where checklist_id = :'ck' and (note is not null or photo_path is not null)) and exists (select 1 from public.storage_deletions where path = 'checklist/' || :'os' || '/i.jpg')
  and not exists (select 1 from public.notifications where link like '/app/oficina/os/' || :'os' || '%')
  and (select contact_name is null and description is null and response_note is null from public.appointments where id = :'ag') and not exists (select 1 from public.appointment_events where appointment_id = :'ag' and note is not null)
  and (select requested_services is null and diagnosis is null and recommended_services is null from public.service_orders where id = :'os') and (select conditions is null from public.warranties where id = :'gar'), 'texto livre, avisos e foto do item também saem');
-- varredura: o nome não sobra em nenhuma coluna de texto
do $$ declare r record; n int; begin
  for r in select table_name t, column_name c from information_schema.columns join information_schema.tables using (table_schema, table_name) where table_schema = 'public' and table_type = 'BASE TABLE' and data_type in ('text', 'jsonb') loop
    execute format('select count(*) from public.%I where %I::text ~ ''Maria|BAL1A2''', r.t, r.c) into n;
    if n > 0 then raise exception 'FALHOU: sobrou o nome em %.%', r.t, r.c; end if;
  end loop; end $$;
-- removido não volta a ser usado
select pg_temp.login('01'); set role authenticated;
select pg_temp.expect_error(format($q$select public.update_walk_in(%L, 'Maria', null, null)$q$, :'cliente'), 'CUSTOMER_ERASED');
select pg_temp.expect_error(format($q$select public.register_walk_in(%L, %L, null, null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol"}')$q$, :'wa', :'cliente'), 'CUSTOMER_ERASED');
select pg_temp.expect_error(format($q$select public.create_order_link(%L, %L)$q$, :'os', repeat('e', 64)), 'CUSTOMER_ERASED');
select pg_temp.expect_error(format($q$select public.open_service_order(%L, %L, null, 50300, null)$q$, :'wa', :'carro'), 'CUSTOMER_ERASED');
select pg_temp.expect_error(format($q$update public.workshop_customers set name = 'Maria', phone = '1' where id = %L$q$, :'cliente'), 'CUSTOMER_ERASED');
select pg_temp.expect_error(format($q$insert into public.service_order_files(service_order_id, kind, path, name, mime_type) values (%L, 'invoice', %L, 'Maria.pdf', 'application/pdf')$q$, :'os', 'order/' || :'os' || '/z.pdf'), 'CUSTOMER_ERASED');

-- ===== 6. Funcionário que exclui a conta =====
select public.register_walk_in(:'wa', null, 'Carlos Balcão', '(11) 91111-0000', null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol"}') as carro2 \gset
reset role; select pg_temp.login('04'); set role authenticated;
select public.book_walk_in(:'wa', :'carro2', now() + interval '3 days', null, 'Freio') as ag2 \gset
select public.open_service_order(:'wa', :'carro2', null, 10, null) as os2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os2', 'part', 'Pastilha', 500) returning id as i9 \gset
select public.record_quote_answer(:'os2', array[:'i9']::uuid[], 'approved_partial', public.quote_fingerprint(:'os2'), 'Aprovou por telefone às 15h');
reset role; select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values (pg_temp.uid('05'), 'equipe@balcao.local', '{"full_name":"Equipe"}');
update public.profiles set platform_role = 'admin' where id = pg_temp.uid('05');
select public.anonymize_user(pg_temp.uid('04'), pg_temp.uid('05'));
select pg_temp.assert((select contact_name = 'Carlos Balcão' and contact_phone is not null and description = 'Freio' from public.appointments where id = :'ag2')
  and (select note = 'Aprovou por telefone às 15h' from public.quote_approvals where service_order_id = :'os2'), 'conta do funcionário sai, o registro do cliente fica');
