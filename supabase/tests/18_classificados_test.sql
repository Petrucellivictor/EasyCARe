-- Classificados: publicação só com verificação aprovada, transições, fotos, contato, denúncia, RLS e auditoria.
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
create or replace function pg_temp.as_user(p text) returns void language sql as $$ select set_config('request.jwt.claim.sub', p, false) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.as_user('');
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000001801', 'vendedor@teste.local', '{"full_name":"Vendedor"}'),
 ('00000000-0000-0000-0000-000000001802', 'comprador@teste.local', '{"full_name":"Comprador"}'),
 ('00000000-0000-0000-0000-000000001803', 'mod18@teste.local', '{"full_name":"Moderadora"}'),
 ('00000000-0000-0000-0000-000000001804', 'motorista18@teste.local', '{"full_name":"Motorista"}');
update public.profiles set platform_role = 'moderator' where id = '00000000-0000-0000-0000-000000001803';
select id as org from public.organizations where owner_id = '00000000-0000-0000-0000-000000001801' \gset
select public.change_org_plan(:'org', 'family');
insert into public.organization_members(org_id, user_id, role) values (:'org', '00000000-0000-0000-0000-000000001804', 'driver');
select id as oil from public.maintenance_catalog where code = 'engine_oil' \gset

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000001801');
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, model_year, manufacture_year, current_km, fuel, plate)
values (:'org', auth.uid(), 'car', 'Citroën', 'C3 Aircross', 2020, 2019, 40000, 'flex', 'CLA1S23') returning id as v \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km)
values (:'org', auth.uid(), 'motorcycle', 'Honda', 'Biz', 9000) returning id as v2 \gset
select public.record_maintenance(:'v', 'Óleo', current_date - 300, 30000, 'self', array[:'oil']::uuid[]);
select public.record_maintenance(:'v', 'Funilaria', current_date - 100, 38000, 'workshop', '{}');

-- ===== Criação: campos protegidos são definidos pelo banco =====
select pg_temp.expect_error(format($q$insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, status) values (%L, %L, auth.uid(), 'Direto no ar', 100, 'Sorocaba', 'SP', 'published')$q$, :'v', :'org'), 'LISTING_INVALID_TRANSITION');
select pg_temp.expect_error(format($q$insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, is_verified) values (%L, %L, auth.uid(), 'Com selo', 100, 'Sorocaba', 'SP', true)$q$, :'v', :'org'), 'VERIFICATION_REQUIRED');
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, is_demo, show_maintenance_history)
values (:'v', gen_random_uuid(), auth.uid(), 'C3 Aircross 2020', 6500000, 'São Paulo', 'SP', true, true) returning id as l \gset
select pg_temp.assert((select org_id = :'org' and not is_demo and status = 'draft' from public.vehicle_listings where id = :'l'), 'conta e demo definidos pelo banco');
select pg_temp.assert((select count(*) from public.consents where user_id = auth.uid() and kind = 'share_history_in_listing' and granted) = 1, 'consentimento do histórico registrado');
select pg_temp.expect_error(format($q$insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state) values (%L, %L, auth.uid(), 'Segundo anúncio', 100, 'Sorocaba', 'SP')$q$, :'v', :'org'), 'uq_listing_active_vehicle');

-- ===== Rascunho invisível para fora =====
select pg_temp.assert(public.listing_detail(:'l') is not null, 'dono vê a prévia');
select pg_temp.as_user('00000000-0000-0000-0000-000000001802');
select pg_temp.assert(public.listing_detail(:'l') is null and public.listing_history_summary(:'l') is null, 'rascunho não vaza');
select pg_temp.expect_error(format('select public.reveal_listing_contact(%L)', :'l'), 'LISTING_NOT_FOUND');
select pg_temp.expect_error(format('insert into public.listing_favorites(user_id, listing_id) values (auth.uid(), %L)', :'l'), 'row-level security');
update public.vehicle_listings set title = 'Invadido' where id = :'l';
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, ''v1.a.b.c'', ''v1.a.b.c'', ''x'')', :'l'), 'FORBIDDEN');

-- ===== Papel motorista não anuncia =====
select pg_temp.as_user('00000000-0000-0000-0000-000000001804');
select pg_temp.expect_error(format($q$insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state) values (%L, %L, auth.uid(), 'Anúncio motorista', 100, 'Sorocaba', 'SP')$q$, :'v2', :'org'), 'row-level security');
select pg_temp.expect_error(format($q$insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (%L, %L, 'image/jpeg', 10)$q$, :'l', :'l' || '/x.jpg'), 'row-level security');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('listing-photos', %L)$q$, :'l' || '/x.jpg'), 'row-level security');

-- ===== Fotos: limite de 12, caminho e ordem =====
select pg_temp.as_user('00000000-0000-0000-0000-000000001801');
select pg_temp.assert((select title from public.vehicle_listings where id = :'l') = 'C3 Aircross 2020', 'terceiro não edita');
select pg_temp.expect_error(format($q$insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (%L, 'outro/x.jpg', 'image/jpeg', 10)$q$, :'l'), 'LISTING_PHOTO_PATH');
select pg_temp.expect_error(format($q$insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (%L, %L, 'application/pdf', 10)$q$, :'l', :'l' || '/x.pdf'), 'check constraint');
insert into storage.objects(bucket_id, name) values ('listing-photos', :'l' || '/1.jpg');
insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes)
select :'l', :'l' || '/' || g || '.jpg', 'image/jpeg', 1000 from generate_series(1, 12) g;
select pg_temp.expect_error(format($q$insert into public.listing_photos(listing_id, storage_path, mime_type, size_bytes) values (%L, %L, 'image/jpeg', 10)$q$, :'l', :'l' || '/13.jpg'), 'LISTING_PHOTO_LIMIT');
select pg_temp.expect_error(format($q$select public.reorder_listing_photos(%L, array[gen_random_uuid()])$q$, :'l'), 'LISTING_PHOTO_ORDER');
select id as last_photo from public.listing_photos where listing_id = :'l' order by position desc limit 1 \gset
select public.reorder_listing_photos(:'l', (select array_agg(id order by position desc) from public.listing_photos where listing_id = :'l'));
select pg_temp.assert((select id from public.listing_photos where listing_id = :'l' order by position limit 1) = :'last_photo', 'nova capa');
select pg_temp.expect_error(format($q$insert into storage.objects(bucket_id, name) values ('listing-verification', %L)$q$, :'l' || '/1.pdf'), 'row-level security');

-- ===== Verificação =====
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''pending_verification'' where id = %L', :'l'), 'LISTING_CONTACT_REQUIRED');
select pg_temp.expect_error(format('update public.vehicle_listings set contact_phone = ''(11) 9999'' where id = %L', :'l'), 'listing_phone_digits');
update public.vehicle_listings set contact_phone = '11999990000', contact_whatsapp = true, contact_name = 'Vendedor' where id = :'l';
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''pending_verification'' where id = %L', :'l'), 'VERIFICATION_REQUIRED');
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''published'' where id = %L', :'l'), 'VERIFICATION_REQUIRED');
select pg_temp.expect_error(format('update public.vehicle_listings set verified_at = now() where id = %L', :'l'), 'LISTING_PROTECTED_FIELD');
select pg_temp.expect_error(format('update public.vehicle_listings set vehicle_id = %L where id = %L', :'v2', :'l'), 'LISTING_PROTECTED_FIELD');
select pg_temp.expect_error(format('insert into public.listing_verifications(listing_id, renavam_cipher, chassis_cipher, plate) values (%L, ''v1.a.b.c'', ''v1.a.b.c'', ''CLA1S23'')', :'l'), 'permission denied');
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, ''12345678900'', ''v1.a.b.c'', %L)', :'l', :'l' || '/00000000-0000-0000-0000-000000000002.pdf'), 'VERIFICATION_NOT_ENCRYPTED');
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, ''v1.a.b.c'', ''v1.a.b.c'', ''outro/a.pdf'')', :'l'), 'VERIFICATION_DOCUMENT_REQUIRED');
select public.submit_listing_verification(:'l', 'v1.ren.a.b', 'v1.cha.a.b', :'l' || '/00000000-0000-0000-0000-000000000002.pdf') as ver \gset
select pg_temp.assert((select status from public.vehicle_listings where id = :'l') = 'pending_verification', 'em análise');
select pg_temp.expect_error('select renavam_cipher from public.listing_verifications', 'permission denied');
select pg_temp.expect_error('select document_path from public.listing_verifications', 'permission denied');
select pg_temp.expect_error(format('select public.review_listing_verification(%L, true)', :'ver'), 'FORBIDDEN');
select pg_temp.expect_error(format('select * from public.reveal_listing_verification(%L)', :'ver'), 'FORBIDDEN');
select pg_temp.expect_error('select * from public.admin_listings()', 'FORBIDDEN');
select pg_temp.expect_error(format('update public.vehicles set plate = ''AAA1A11'' where id = %L', :'v'), 'LISTING_VEHICLE_LOCKED');
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''published'' where id = %L', :'l'), 'VERIFICATION_REQUIRED');

-- moderadora: abre os dados (com auditoria), recusa com motivo e depois aprova
select pg_temp.as_user('00000000-0000-0000-0000-000000001803');
select pg_temp.assert((select count(*) from public.admin_listings('pending_verification') where id = :'l' and verification_id = :'ver') = 1, 'fila da moderação');
select pg_temp.expect_error('select chassis_cipher from public.listing_verifications', 'permission denied');
select pg_temp.assert((select renavam_cipher from public.reveal_listing_verification(:'ver')) = 'v1.ren.a.b', 'moderação abre os dados');
select pg_temp.expect_error(format('select public.review_listing_verification(%L, false, '' '')', :'ver'), 'REASON_REQUIRED');
update public.vehicle_listings set status = 'removed' where id = :'l';
select pg_temp.assert((select status from public.vehicle_listings where id = :'l') = 'pending_verification', 'moderação não altera a tabela direto');
select public.review_listing_verification(:'ver', false, 'Documento ilegível');
select pg_temp.assert((select status = 'draft' and not is_verified from public.vehicle_listings where id = :'l'), 'recusado volta a rascunho');
select pg_temp.expect_error(format('select public.review_listing_verification(%L, true)', :'ver'), 'VERIFICATION_ALREADY_REVIEWED');
select pg_temp.as_user('00000000-0000-0000-0000-000000001801');
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''published'' where id = %L', :'l'), 'VERIFICATION_REQUIRED');
select pg_temp.assert((select review_notes from public.listing_verifications where id = :'ver') = 'Documento ilegível', 'vendedor lê o motivo');
select public.submit_listing_verification(:'l', 'v1.ren.a.b', 'v1.cha.a.b', :'l' || '/00000000-0000-0000-0000-000000000003.pdf') as ver2 \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000001803');
select public.review_listing_verification(:'ver2', true);
select pg_temp.assert((select status = 'published' and is_verified and published_at is not null from public.vehicle_listings where id = :'l'), 'aprovado publica');

-- ===== Visitante =====
reset role;
set role anon;
select pg_temp.as_user('');
select pg_temp.expect_error('select * from public.vehicle_listings', 'permission denied');
select pg_temp.expect_error('select * from public.listing_photos', 'permission denied');
select pg_temp.expect_error('select * from public.listing_messages', 'permission denied');
select pg_temp.expect_error(format('select public.reveal_listing_contact(%L)', :'l'), 'permission denied');
select public.listing_detail(:'l') as d \gset
select pg_temp.assert(:'d'::jsonb->'vehicle'->>'plate' = 'CLA-•••3', 'placa mascarada');
select pg_temp.assert(:'d' !~ '11999990000|CLA1S23|org_id|seller|renavam|v1\.', 'detalhe sem contato, placa completa ou ids internos');
select pg_temp.assert(jsonb_array_length(:'d'::jsonb->'photos') = 12, 'fotos no detalhe');
select pg_temp.assert((select total from public.search_listings(p_q => 'citroen aircross', p_city => 'sao paulo', p_type => 'car', p_fuel => 'flex', p_year_min => 2020, p_km_max => 40000, p_price_max => 6500000)) = 1, 'busca sem acento e com filtros');
select pg_temp.assert((select count(*) from public.search_listings(p_q => 'c3', p_price_max => 100)) = 0, 'filtro de preço');
select pg_temp.assert((select count(*) from public.search_listings(p_q => '%')) = 0, 'curinga não casa tudo');
select public.listing_history_summary(:'l') as h \gset
select pg_temp.assert((:'h'::jsonb->>'services')::int = 2 and (:'h'::jsonb->>'preventive')::int = 1 and (:'h'::jsonb->>'largest_gap_days')::int = 200 and (:'h'::jsonb->>'km_issues')::int = 0, 'indicador do histórico');

-- ===== Outro usuário: favorito, contato, mensagem, denúncia =====
reset role; set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000001802');
insert into public.listing_favorites(user_id, listing_id) values (auth.uid(), :'l');
select pg_temp.assert(public.reveal_listing_contact(:'l')->>'phone' = '11999990000', 'contato liberado');
select public.reveal_listing_contact(:'l');
select pg_temp.assert((select count(*) from public.listing_contact_reveals) = 1, 'repetição em 24 h não conta de novo');
select public.send_listing_message(:'l', 'Comprador', 'comprador@teste.local', 'Ainda está disponível?') from generate_series(1, 3);
select pg_temp.expect_error(format('select public.send_listing_message(%L, ''Comprador'', ''comprador@teste.local'', ''Mais uma mensagem'')', :'l'), 'MESSAGE_RATE_LIMIT');
insert into public.listing_reports(listing_id, reporter_id, kind, reason) values (:'l', auth.uid(), 'fraud', 'Preço muito baixo') returning id as rep \gset
select pg_temp.expect_error(format('insert into public.listing_reports(listing_id, reporter_id, kind, reason) values (%L, auth.uid(), ''other'', ''de novo'')', :'l'), 'uq_report_open');
select pg_temp.expect_error(format('update public.listing_messages set read_at = now(), body = ''alterado aqui'' where listing_id = %L', :'l'), 'permission denied');
-- limite de 20 contatos em 24 h
reset role;
insert into public.listing_contact_reveals(listing_id, user_id) select :'l', '00000000-0000-0000-0000-000000001803' from generate_series(1, 1);
update public.listing_contact_reveals set created_at = now() - interval '25 hours' where user_id = '00000000-0000-0000-0000-000000001802';
insert into public.listing_contact_reveals(listing_id, user_id)
select l.id, '00000000-0000-0000-0000-000000001802' from public.vehicle_listings l cross join generate_series(1, 20) where l.id <> :'l' limit 20;
set role authenticated;
select pg_temp.expect_error(format('select public.reveal_listing_contact(%L)', :'l'), 'CONTACT_RATE_LIMIT');

-- ===== Vendedor: mensagens, pausa, edição mantém o selo, veículo travado =====
select pg_temp.as_user('00000000-0000-0000-0000-000000001801');
select pg_temp.expect_error(format('insert into public.listing_reports(listing_id, reporter_id, reason) values (%L, auth.uid(), ''próprio'')', :'l'), 'row-level security');
select pg_temp.expect_error(format('select public.send_listing_message(%L, ''Eu'', ''eu@teste.local'', ''Mensagem para mim'')', :'l'), 'LISTING_OWN');
select pg_temp.assert((select unread = 3 and favorites = 1 and reveals = 2 from public.org_listing_stats(:'org') where listing_id = :'l'), 'números do anúncio');
update public.listing_messages set read_at = now() where listing_id = :'l';
update public.vehicle_listings set price_cents = 6000000 where id = :'l';
select pg_temp.assert((select is_verified and status = 'published' from public.vehicle_listings where id = :'l'), 'mudar o preço mantém a verificação');
select pg_temp.expect_error(format('update public.vehicles set model_name = ''Outro'' where id = %L', :'v'), 'LISTING_VEHICLE_LOCKED');
select pg_temp.expect_error(format('update public.vehicle_listings set contact_phone = null where id = %L', :'l'), 'LISTING_CONTACT_REQUIRED');
update public.vehicle_listings set status = 'paused' where id = :'l';
update public.vehicle_listings set status = 'published' where id = :'l';
update public.vehicles set archived_at = now() where id = :'v';
select pg_temp.assert((select status from public.vehicle_listings where id = :'l') = 'paused', 'arquivar o veículo pausa o anúncio');
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''published'' where id = %L', :'l'), 'LISTING_VEHICLE_ARCHIVED');
update public.vehicles set archived_at = null where id = :'v';
update public.vehicle_listings set status = 'published', show_maintenance_history = false where id = :'l';
select pg_temp.assert(public.listing_history_summary(:'l') is null, 'sem autorização não há indicador');
select pg_temp.assert((select granted from public.consents where user_id = auth.uid() and kind = 'share_history_in_listing' order by created_at desc, granted limit 1) = false, 'retirada do consentimento registrada');
select pg_temp.expect_error(format('delete from public.vehicle_listings where id = %L', :'l'), 'permission denied');

-- ===== Remoção pela moderação =====
select pg_temp.expect_error(format('select public.moderate_remove_listing(%L, ''motivo qualquer'')', :'l'), 'FORBIDDEN');
select pg_temp.as_user('00000000-0000-0000-0000-000000001803');
select pg_temp.expect_error(format('update public.listing_reports set reason = ''outro'' where id = %L', :'rep'), 'REPORT_IMMUTABLE');
select pg_temp.expect_error(format('select public.moderate_remove_listing(%L, '''')', :'l'), 'REASON_REQUIRED');
select public.moderate_remove_listing(:'l', 'Anúncio enganoso');
select pg_temp.assert((select status = 'removed' and removal_reason = 'Anúncio enganoso' and removed_by = auth.uid() from public.vehicle_listings where id = :'l'), 'removido com motivo');
select pg_temp.assert((select status = 'actioned' and handled_by = auth.uid() from public.listing_reports where id = :'rep'), 'denúncia encerrada junto');
select pg_temp.as_user('00000000-0000-0000-0000-000000001801');
select pg_temp.expect_error(format('update public.vehicle_listings set status = ''published'' where id = %L', :'l'), 'LISTING_CLOSED');
select pg_temp.expect_error(format('delete from public.listing_photos where listing_id = %L', :'l'), 'LISTING_CLOSED');
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state)
values (:'v', :'org', auth.uid(), 'Novo anúncio', 6500000, 'São Paulo', 'SP');

-- ===== Auditoria sem dados sensíveis =====
reset role;
select pg_temp.assert((select count(*) from public.audit_logs where action = 'listing_verification.viewed' and entity_id = :'ver' and actor_id = '00000000-0000-0000-0000-000000001803') = 1, 'abertura dos dados auditada');
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'vehicle_listings' and entity_id = :'l') >= 6, 'anúncio auditado');
select pg_temp.assert(not exists (select 1 from public.audit_logs where metadata::text ~ 'v1\.(ren|cha)|11999990000'), 'auditoria sem cifra e sem telefone');
\echo '  ✓ classificados: verificação, transições, fotos, contato, denúncia, RLS e auditoria'
