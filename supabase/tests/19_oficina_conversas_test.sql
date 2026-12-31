-- Conversas, horários com vaga, fotos, assinatura, garantias, busca e arquivos privados.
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
create or replace function pg_temp.login(p text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p = '' then '' else '00000000-0000-0000-0000-0000000019' || p end, false);
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000001901', 'iara@teste.local', '{"full_name":"Iara Cliente"}'),
 ('00000000-0000-0000-0000-000000001902', 'joel@teste.local', '{"full_name":"Joel Oficina"}'),
 ('00000000-0000-0000-0000-000000001903', 'kai@teste.local',  '{"full_name":"Kai Curioso"}'),
 ('00000000-0000-0000-0000-000000001904', 'lia@teste.local',  '{"full_name":"Lia Rival"}');
select id as org from public.organizations where owner_id = '00000000-0000-0000-0000-000000001901' \gset
set role authenticated;
select pg_temp.login('01');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km, plate)
values (:'org', auth.uid(), 'car', 'Marca', 'Modelo', 50000, 'CHT1A23') returning id as v \gset
select pg_temp.login('02');
select public.create_workshop('Oficina Joel', null, null, null, null, null, null, null, 'São Paulo', 'SP', null, 'Suspensão', '{suspensão}', '{car}') as ws \gset
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'ws', 'Troca de óleo', 60) returning id as s60 \gset
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'ws', 'Revisão completa', 180) returning id as s180 \gset
select pg_temp.login('04');
select public.create_workshop('Oficina Lia', null, null, null, null, null, null, null, 'Recife', 'PE', null, null, '{motos}', '{motorcycle}') as ws2 \gset
insert into public.workshop_services(workshop_id, name, duration_minutes) values (:'ws2', 'Outro', 60) returning id as sx \gset
reset role;
select pg_temp.login('');
update public.workshops set status = 'approved' where id in (:'ws', :'ws2');
set role authenticated;

-- ===== Perfil: horários e localização ======================================
select pg_temp.login('02');
select pg_temp.expect_error(format($q$update public.workshops set opening_hours = '{"mon":[["18:00","08:00"]]}' where id = %L$q$, :'ws'), 'opening_hours_valid');
select pg_temp.expect_error(format($q$update public.workshops set opening_hours = '{"mon":[["08:00","12:00"],["11:00","18:00"]]}' where id = %L$q$, :'ws'), 'opening_hours_valid');
select pg_temp.expect_error(format($q$update public.workshops set opening_hours = '{"segunda":[["08:00","12:00"]]}' where id = %L$q$, :'ws'), 'opening_hours_valid');
select pg_temp.expect_error(format($q$update public.workshops set latitude = -23.5 where id = %L$q$, :'ws'), 'location_pair');
-- mesma grade nos sete dias: 08–12 e 13–18
update public.workshops set latitude = -23.55, longitude = -46.63, opening_hours = (
  select jsonb_object_agg(d, '[["08:00","12:00"],["13:00","18:00"]]'::jsonb) from unnest(array['mon','tue','wed','thu','fri','sat','sun']) d) where id = :'ws';
select pg_temp.assert(public.workshop_is_open('{"mon":[["08:00","12:00"]]}', '2026-12-28 11:59-03'), 'aberta às 11:59');
select pg_temp.assert(not public.workshop_is_open('{"mon":[["08:00","12:00"]]}', '2026-12-28 12:00-03'), 'fechada às 12:00');
select pg_temp.assert(not public.workshop_is_open('{"mon":[["08:00","12:00"]]}', '2026-12-29 09:00-03'), 'fechada na terça');

-- ===== Vagas ===============================================================
select ((now() at time zone 'America/Sao_Paulo')::date + 3) as d \gset
select ((:'d'::date + time '08:00') at time zone 'America/Sao_Paulo') as h8, ((:'d'::date + time '09:00') at time zone 'America/Sao_Paulo') as h9,
       ((:'d'::date + time '09:15') at time zone 'America/Sao_Paulo') as h915 \gset
select pg_temp.login('01');
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', :'d', 1, array[:'s60']::uuid[])) = 7 + 9, '60 min: 7 de manhã e 9 à tarde');
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', :'d', 1, array[:'s180']::uuid[])) = 3 + 5, '180 min: 3 de manhã e 5 à tarde');
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws2', :'d', 1, '{}')) = 0, 'sem horário configurado, sem vagas calculadas');
select pg_temp.expect_error(format($q$insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (%L, %L, %L, auth.uid(), %L, array[%L]::uuid[])$q$, :'v', :'org', :'ws', :'h915', :'s60'), 'SLOT_UNAVAILABLE');
select pg_temp.expect_error(format($q$insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids) values (%L, %L, %L, auth.uid(), %L, array[%L]::uuid[])$q$, :'v', :'org', :'ws', :'h8', :'sx'), 'SERVICE_INVALID');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids, duration_minutes, contact_name)
values (:'v', :'org', :'ws', auth.uid(), :'h9', array[:'s60']::uuid[], 15, 'Iara') returning id as ap \gset
select pg_temp.assert((select duration_minutes from public.appointments where id = :'ap') = 60, 'duração vem dos serviços, não do pedido');
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids, contact_name)
values (:'v', :'org', :'ws', auth.uid(), :'h8', array[:'s180']::uuid[], 'Iara') returning id as ap2 \gset
insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, appointment_id, granted_by) values (:'v', :'ws', 'basic', :'ap', auth.uid());
-- sem horário configurado, qualquer hora futura serve
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (:'v', :'org', :'ws2', auth.uid(), now() + interval '50 hours 7 minutes') returning id as ap3 \gset

-- fotos do pedido: até 5, só quem pediu, só no caminho certo
select pg_temp.expect_error(format($q$insert into public.appointment_photos(appointment_id, path, created_by) values (%L, 'appointment/outro/x.jpg', auth.uid())$q$, :'ap'), 'FILE_PATH_INVALID');
insert into public.appointment_photos(appointment_id, path, created_by) select :'ap', 'appointment/' || :'ap' || '/' || g || '.jpg', auth.uid() from generate_series(1, 5) g;
select pg_temp.expect_error(format($q$insert into public.appointment_photos(appointment_id, path, created_by) values (%L, 'appointment/%s/6.jpg', auth.uid())$q$, :'ap', :'ap'), 'APPOINTMENT_PHOTO_LIMIT');
select pg_temp.login('02');
select pg_temp.assert((select count(*) from public.appointment_photos where appointment_id = :'ap') = 5, 'oficina do pedido vê as fotos');
select pg_temp.login('04');
select pg_temp.assert((select count(*) from public.appointment_photos) = 0, 'outra oficina não vê as fotos');

-- ===== Conversa começa no agendamento ======================================
select pg_temp.login('01');
select pg_temp.expect_error(format($q$insert into public.chat_conversations(workshop_id, org_id, vehicle_id) values (%L, %L, %L)$q$, :'ws', :'org', :'v'), 'row-level security');
select public.open_conversation(null, :'ap') as conv \gset
select pg_temp.assert(public.open_conversation(null, :'ap') = :'conv', 'abrir de novo devolve a mesma conversa');
insert into public.chat_messages(conversation_id, sender_id, body, sender_side, read_at, created_at) values (:'conv', auth.uid(), 'Bom dia', 'customer', now(), now() - interval '1 year') returning id as m1 \gset
select pg_temp.assert((select read_at is null and created_at > now() - interval '1 minute' from public.chat_messages where id = :'m1'), 'leitura e horário não são escolhidos por quem envia');
select pg_temp.expect_error(format($q$insert into public.chat_messages(conversation_id, sender_id, body, sender_side) values (%L, auth.uid(), 'x', 'workshop')$q$, :'conv'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$insert into public.chat_messages(conversation_id, sender_id, body, kind) values (%L, auth.uid(), 'x', 'system')$q$, :'conv'), 'CHAT_KIND_RESERVED');
select pg_temp.expect_error(format($q$insert into public.chat_messages(conversation_id, sender_id, body, kind) values (%L, auth.uid(), 'x', 'quote')$q$, :'conv'), 'CHAT_KIND_RESERVED');
select pg_temp.expect_error(format($q$insert into public.chat_messages(conversation_id, sender_id, body) values (%L, '00000000-0000-0000-0000-000000001902', 'em nome de outro')$q$, :'conv'), 'row-level security');
select pg_temp.expect_error(format($q$insert into public.chat_messages(conversation_id, sender_id, kind, attachment_path) values (%L, auth.uid(), 'image', 'gallery/x/y.jpg')$q$, :'conv'), 'CHAT_ATTACHMENT_INVALID');
select pg_temp.expect_error(format($q$select public.chat_system_message(%L, 'falsa')$q$, :'conv'), 'permission denied');
update public.chat_messages set body = 'mudei' where id = :'m1';
select pg_temp.assert((select body from public.chat_messages where id = :'m1') = 'Bom dia', 'ninguém edita mensagem');
delete from public.chat_messages where id = :'m1';
select pg_temp.assert((select count(*) from public.chat_messages where id = :'m1') = 1, 'ninguém apaga mensagem');

-- terceiro não entra, não lê, não marca
select pg_temp.login('03');
select pg_temp.assert((select count(*) from public.chat_messages) = 0 and (select count(*) from public.chat_conversations) = 0, 'terceiro não lê');
select pg_temp.expect_error(format($q$select public.open_conversation(null, %L)$q$, :'ap'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.mark_chat_read(%L, 'workshop')$q$, :'conv'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select * from public.chat_inbox('workshop', %L)$q$, :'ws'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select * from public.chat_sender_names(%L)$q$, :'conv'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$insert into public.chat_messages(conversation_id, sender_id, body) values (%L, auth.uid(), 'oi')$q$, :'conv'), 'FORBIDDEN|row-level');

-- oficina: não lidas e leitura; cliente não marca a própria mensagem
select pg_temp.login('01');
select pg_temp.assert(public.mark_chat_read(:'conv', 'customer') = 0, 'quem envia não marca a própria mensagem');
select pg_temp.expect_error(format($q$select public.mark_chat_read(%L, 'workshop')$q$, :'conv'), 'FORBIDDEN');
select pg_temp.login('02');
select pg_temp.assert((select unread = 1 and plate = 'CHT1A23' and last_body = 'Bom dia' from public.chat_inbox('workshop', :'ws')), 'caixa da oficina com não lida');
select pg_temp.assert(public.mark_chat_read(:'conv', 'workshop') = 1, 'oficina leu');
select pg_temp.assert((select unread = 0 from public.chat_inbox('workshop', :'ws')), 'sem não lidas');

-- ===== Capacidade ao confirmar =============================================
update public.appointments set status = 'confirmed' where id = :'ap';
select pg_temp.assert((select body from public.chat_messages where conversation_id = :'conv' and kind = 'system') like 'Agendamento confirmado%', 'aviso na conversa');
select pg_temp.expect_error(format($q$update public.appointments set status = 'confirmed' where id = %L$q$, :'ap2'), 'SLOT_FULL');
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', :'d', 1, array[:'s60']::uuid[])) = 16 - 3, 'horário confirmado tira 8:30, 9:00 e 9:30');
update public.workshops set bays = 2 where id = :'ws';
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', :'d', 1, array[:'s60']::uuid[])) = 16, 'com 2 vagas simultâneas volta a ter horário');
update public.appointments set status = 'confirmed' where id = :'ap2';
select pg_temp.assert((select count(*) from public.workshop_slots(:'ws', :'d', 1, array[:'s60']::uuid[]) where starts_at = :'h9') = 0, 'lotado às 9h');
select pg_temp.login('01');
select pg_temp.expect_error(format($q$update public.appointments set response_note = 'forjado' where id = %L$q$, :'ap'), 'APPOINTMENT_IMMUTABLE');

-- ===== OS continua a mesma conversa; orçamento em cartão ===================
select pg_temp.login('02');
select pg_temp.expect_error(format($q$insert into public.service_orders(workshop_id, vehicle_id, number) values (%L, %L, 1)$q$, :'ws', :'v'), 'permission denied');
reset role;
select pg_temp.expect_error(format($q$insert into public.service_orders(workshop_id, vehicle_id, number, status) values (%L, %L, 1, 'delivered')$q$, :'ws', :'v'), 'SO_INVALID_START');
set role authenticated;
select public.open_service_order(:'ws', :'v', :'ap', 50100, 'Barulho') as so \gset
select pg_temp.assert((select service_order_id = :'so' from public.chat_conversations where id = :'conv'), 'a conversa segue na OS');
select pg_temp.assert(public.open_conversation(:'so', null) = :'conv', 'mesma conversa pela OS');
select pg_temp.expect_error(format($q$select public.share_quote(%L)$q$, :'so'), 'QUOTE_EMPTY');
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'so', 'part', 'Amortecedor', 40000) returning id as it \gset
select public.share_quote(:'so') as mq \gset
select pg_temp.assert((select kind = 'quote' and (meta ->> 'total_cents')::int = 40000 and sender_side = 'workshop' from public.chat_messages where id = :'mq'), 'cartão com o valor');
update public.service_orders set status = 'awaiting_approval' where id = :'so';
select pg_temp.assert((select count(*) from public.chat_messages where conversation_id = :'conv' and kind = 'system' and body like '%aguardando aprovação%') = 1, 'status na conversa');
select pg_temp.login('01');
select pg_temp.expect_error(format($q$select public.share_quote(%L)$q$, :'so'), 'FORBIDDEN');
select public.decide_quote(:'so', array[:'it']::uuid[], 'approved_partial', public.quote_fingerprint(:'so'));

-- ===== Checklist com foto e assinatura =====================================
select pg_temp.login('02');
insert into public.checklists(service_order_id, kind, signature_path, signer_name) values (:'so', 'check_in', 'signature/falsa', 'Falso') returning id as ck \gset
select pg_temp.assert((select signature_path is null and signer_name is null from public.checklists where id = :'ck'), 'oficina não cria assinatura');
select pg_temp.expect_error(format($q$update public.checklists set signature_path = 'x' where id = %L$q$, :'ck'), 'CHECKLIST_CONFIRM_VIA_FUNCTION');
select pg_temp.expect_error(format($q$insert into public.checklist_items(checklist_id, section, label, status, photo_path) values (%L, 'Externo', 'Teto', 'ok', 'checklist/outra/x.jpg')$q$, :'ck'), 'FILE_PATH_INVALID');
insert into storage.objects(bucket_id, name) values ('workshop-files', 'checklist/' || :'so' || '/a.jpg');
insert into public.checklist_items(checklist_id, section, label, status, photo_path) values (:'ck', 'Externo', 'Teto', 'damaged', 'checklist/' || :'so' || '/a.jpg');
insert into public.checklist_photos(checklist_id, path, created_by) values (:'ck', 'checklist/' || :'so' || '/b.jpg', auth.uid());
select pg_temp.expect_error(format($q$select public.confirm_checklist(%L, null, null)$q$, :'ck'), 'FORBIDDEN');
select pg_temp.login('01');
select pg_temp.expect_error(format($q$select public.confirm_checklist(%1$L, public.checklist_fingerprint(%1$L), 'signature/%2$s/nao-existe.png')$q$, :'ck', :'so'), 'FILE_PATH_INVALID');
insert into storage.objects(bucket_id, name) values ('workshop-files', 'signature/' || :'so' || '/ass.png');
select public.confirm_checklist(:'ck', public.checklist_fingerprint(:'ck'), 'signature/' || :'so' || '/ass.png');
select pg_temp.assert((select signer_name = 'Iara Cliente' and signature_path is not null from public.checklists where id = :'ck'), 'assinado');
select pg_temp.expect_error(format($q$select public.confirm_checklist(%1$L, public.checklist_fingerprint(%1$L))$q$, :'ck'), 'CHECKLIST_LOCKED');
select pg_temp.login('02');
select pg_temp.expect_error(format($q$insert into public.checklist_photos(checklist_id, path, created_by) values (%L, 'checklist/%s/c.jpg', auth.uid())$q$, :'ck', :'so'), 'CHECKLIST_LOCKED');

-- ===== Arquivos privados ===================================================
insert into storage.objects(bucket_id, name) values ('workshop-files', 'chat/' || :'conv' || '/f.jpg'), ('workshop-files', 'gallery/' || :'ws' || '/g.jpg');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('workshop-files', 'checklist/%s/b.jpg')$q$, :'so'), 'row-level security'); -- já citado
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('workshop-files', 'signature/%s/falsa.png')$q$, :'so'), 'row-level security');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'workshop-files') = 4, 'oficina vê conversa, checklist, assinatura e galeria');
select pg_temp.login('01');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'workshop-files') = 4, 'cliente vê os mesmos arquivos');
select pg_temp.login('03');
select pg_temp.assert((select array_agg(split_part(name, '/', 1)) from storage.objects where bucket_id = 'workshop-files') = array['gallery'], 'terceiro só vê a galeria pública');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('workshop-files', 'chat/%s/z.jpg')$q$, :'conv'), 'row-level security');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('workshop-files', 'gallery/%s/z.jpg')$q$, :'ws'), 'row-level security');

-- ===== Garantias ===========================================================
select pg_temp.login('01');
select pg_temp.expect_error(format($q$insert into public.warranties(vehicle_id, workshop_id, service_order_id, part_name, installed_at, warranty_until, created_by) values (%L, %L, %L, 'Inventada', current_date, current_date + 90, auth.uid())$q$, :'v', :'ws', :'so'), 'row-level security');
insert into public.warranties(vehicle_id, part_name, installed_at, warranty_until, created_by) values (:'v', 'Bateria comprada por mim', current_date, current_date + 90, auth.uid());
select pg_temp.login('02');
insert into public.warranties(vehicle_id, workshop_id, service_order_id, part_name, installed_at, warranty_until, created_by) values
  (:'v', :'ws', :'so', 'Amortecedor', current_date - 100, current_date + 200, auth.uid()),
  (:'v', :'ws', :'so', 'Coxim', current_date - 100, current_date + 10, auth.uid()),
  (:'v', :'ws', :'so', 'Batente', current_date - 100, current_date - 5, auth.uid());
select pg_temp.assert((select string_agg(state, ',' order by warranty_until) from public.workshop_warranties(:'ws')) = 'expired,expiring,active', 'situação das garantias');
select pg_temp.assert((select count(*) from public.workshop_warranties(:'ws', 'cóxim')) = 1, 'busca sem depender de acento');
select id as g from public.warranties where part_name = 'Coxim' \gset
insert into public.warranty_files(warranty_id, kind, path, created_by) values (:'g', 'invoice', 'warranty/' || :'g' || '/nf.pdf', auth.uid());
select pg_temp.login('01');
select pg_temp.assert((select count(*) from public.warranty_files) = 1, 'dono vê a nota');
select pg_temp.expect_error(format($q$insert into public.warranty_files(warranty_id, kind, path, created_by) values (%L, 'photo', 'warranty/%s/x.jpg', auth.uid())$q$, :'g', :'g'), 'row-level security');
select pg_temp.login('04');
select pg_temp.assert((select count(*) from public.warranty_files) = 0, 'outra oficina não vê');
select pg_temp.expect_error(format($q$select * from public.workshop_warranties(%L)$q$, :'ws'), 'FORBIDDEN');

-- ===== Busca, veículos e relatório ==========================================
select pg_temp.assert((select count(*) from public.search_workshops(p_city => 'sao paulo', p_q => 'suspensao') where id = :'ws') = 1, 'busca sem acento');
select pg_temp.assert((select count(*) from public.search_workshops(p_q => 'troca de óleo') where id = :'ws') = 1, 'busca pelo serviço');
select pg_temp.assert((select distance_km between 0 and 1 from public.search_workshops(p_lat => -23.55, p_lng => -46.63) limit 1), 'mais perto primeiro');
select pg_temp.assert((select count(*) from public.search_workshops(p_min_rating => 4) where id = :'ws') = 0, 'nota mínima');
select pg_temp.expect_error(format($q$select public.workshop_insights(%L)$q$, :'ws'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select * from public.workshop_vehicles(%L)$q$, :'ws'), 'FORBIDDEN');
select pg_temp.login('02');
select pg_temp.assert((select orders = 1 and plate = 'CHT1A23' from public.workshop_vehicles(:'ws')), 'veículo atendido');
update public.service_orders set status = 'in_service', technician_id = auth.uid() where id = :'so';
update public.service_orders set status = 'completed' where id = :'so';
-- o serviço pedido não está ligado ao plano: a oficina confirma
select public.deliver_service_order(:'so', 50200, '{}', array['s:' || :'s60']);
select pg_temp.assert(public.service_order_exit_km(:'so') = 50200, 'oficina vê o km de saída da própria OS');
select pg_temp.login('04');
select pg_temp.assert(public.service_order_exit_km(:'so') is null, 'outra oficina não vê o km de saída');
select pg_temp.login('02');
select pg_temp.assert((select (j ->> 'delivered')::int = 1 and (j -> 'technicians' -> 0 ->> 'name') = 'Joel Oficina' and (j -> 'parts' -> 0 ->> 'cents')::int = 40000
   and (j -> 'warranties' ->> 'active')::int = 2 from (select public.workshop_insights(:'ws', 30) as j) x), 'relatório da oficina');
-- cliente revoga: conversa e OS da oficina continuam identificadas, o resto não
select pg_temp.login('01');
update public.vehicle_access_grants set revoked_at = now() where vehicle_id = :'v';
select public.open_conversation(null, :'ap3') as conv3 \gset
select pg_temp.login('04');
select pg_temp.assert((select plate is null from public.chat_inbox('workshop', :'ws2') where id = :'conv3'), 'sem autorização a placa não aparece');
-- anônimo não usa as funções
reset role;
set role anon;
select pg_temp.login('');
select pg_temp.expect_error('select * from public.search_workshops()', 'permission denied');
select pg_temp.expect_error(format($q$select * from public.workshop_slots(%L, current_date)$q$, :'ws'), 'permission denied');
reset role;
\echo '  ✓ oficina: conversas, vagas, fotos, assinatura, garantias, busca, relatórios e arquivos privados'
