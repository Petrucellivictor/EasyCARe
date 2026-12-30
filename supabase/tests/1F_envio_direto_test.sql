-- Envio direto ao Storage: referência da própria pessoa, de uso único, com limites, e sobras para a limpeza. Resumo do anúncio com correção de km.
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
create or replace function pg_temp.login(p_user text, p_aal text default 'aal1') returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_user, false); perform set_config('request.jwt.claim.aal', p_aal, false); end $$;
create or replace function pg_temp.files(p_n int, p_size bigint, p_mime text default 'application/pdf') returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('mime', p_mime, 'size', p_size)) from generate_series(1, p_n) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000f0001', 'envia@teste.local', '{"full_name":"Quem Envia"}'),
 ('00000000-0000-0000-0000-0000000f0002', 'outro@teste.local', '{"full_name":"Outra Pessoa"}');

-- ===== Bucket e tabela fechados para o cliente ===============================
select pg_temp.assert((select not public and file_size_limit = 15728640 and 'image/svg+xml' <> all (allowed_mime_types) from storage.buckets where id = 'upload-inbox'), 'bucket privado, com tamanho e tipos limitados');
insert into storage.objects(bucket_id, name) values ('upload-inbox', '00000000-0000-0000-0000-0000000f0001/solto');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000f0001');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'upload-inbox') = 0, 'nem o dono lê a passagem pelo cliente');
select pg_temp.expect_error($q$insert into storage.objects(bucket_id, name) values ('upload-inbox', '00000000-0000-0000-0000-0000000f0001/x')$q$, 'row-level security');
select pg_temp.expect_error('select * from public.upload_tickets', 'permission denied');
select pg_temp.expect_error($q$select public.release_uploads('{}')$q$, 'permission denied');
select pg_temp.expect_error('select public.upload_inbox_stale()', 'permission denied');
set role anon;
select pg_temp.expect_error($q$select public.request_uploads('[]')$q$, 'permission denied');
select pg_temp.expect_error($q$select public.take_uploads('{}')$q$, 'permission denied');

-- ===== Autorização: tipo, tamanho e soma ======================================
set role authenticated;
select pg_temp.login('');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(1, 10))$q$, 'NOT_AUTHENTICATED');
select pg_temp.login('00000000-0000-0000-0000-0000000f0001');
select pg_temp.expect_error($q$select public.request_uploads(null)$q$, 'UPLOAD_INVALID');
select pg_temp.expect_error($q$select public.request_uploads('[]')$q$, 'UPLOAD_INVALID');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(41, 10))$q$, 'UPLOAD_INVALID');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(1, 10, 'text/html'))$q$, 'UPLOAD_TYPE');
select pg_temp.expect_error($q$select public.request_uploads('[{"size":10}]')$q$, 'UPLOAD_TYPE');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(1, 15728641))$q$, 'UPLOAD_SIZE');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(1, 0))$q$, 'UPLOAD_SIZE');
select pg_temp.expect_error($q$select public.request_uploads('[{"mime":"image/png","size":"9"}]')$q$, 'UPLOAD_SIZE');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(3, 11000000))$q$, 'UPLOAD_TOTAL');

-- ===== Uso único, só da própria pessoa ========================================
select id as a, path as pa from public.request_uploads(pg_temp.files(1, 100)) \gset
select id as b from public.request_uploads(pg_temp.files(1, 200)) \gset
select pg_temp.assert(:'pa' = '00000000-0000-0000-0000-0000000f0001/' || :'a', 'caminho próprio da pessoa');
select pg_temp.login('00000000-0000-0000-0000-0000000f0002');
select pg_temp.expect_error(format('select public.take_uploads(array[%L]::uuid[])', :'a'), 'UPLOAD_NOT_AVAILABLE');
select id as outro, sent as outro_sent from public.request_uploads(jsonb_build_array(jsonb_build_object('mime', 'application/pdf', 'size', 100, 'previous', :'a'))) \gset
select pg_temp.assert(:'outro' <> :'a' and not :'outro_sent'::boolean, 'referência de outra pessoa não é reaproveitada');
select pg_temp.login('00000000-0000-0000-0000-0000000f0001');
select pg_temp.expect_error(format('select public.take_uploads(array[%L,%L]::uuid[])', :'a', :'outro'), 'UPLOAD_NOT_AVAILABLE');
select pg_temp.expect_error(format('select public.take_uploads(array[%L,%L]::uuid[])', :'a', :'a'), 'UPLOAD_NOT_AVAILABLE');
select pg_temp.assert((select count(*) = 2 and sum(size_bytes) = 300 from public.take_uploads(array[:'a', :'b']::uuid[])), 'usa as duas (as recusas acima não gastaram nada)');
select pg_temp.expect_error(format('select public.take_uploads(array[%L]::uuid[])', :'a'), 'UPLOAD_NOT_AVAILABLE');

-- Formulário recusado antes de guardar: a referência volta e o arquivo não é enviado de novo.
reset role;
insert into storage.objects(bucket_id, name) values ('upload-inbox', :'pa');
select public.release_uploads(array[:'a']::uuid[]);
set role authenticated;
select pg_temp.assert((select id = :'a' and sent from public.request_uploads(jsonb_build_array(jsonb_build_object('mime', 'application/pdf', 'size', 100, 'previous', :'a')))), 'reaproveita o que já chegou');
select pg_temp.assert((select id <> :'a' from public.request_uploads(jsonb_build_array(jsonb_build_object('mime', 'application/pdf', 'size', 101, 'previous', :'a')))), 'outro tamanho é outro arquivo');
select pg_temp.assert((select count(distinct id) = 2 from public.request_uploads(jsonb_build_array(jsonb_build_object('mime', 'application/pdf', 'size', 100, 'previous', :'a'), jsonb_build_object('mime', 'application/pdf', 'size', 100, 'previous', :'a')))), 'uma referência não vale por dois arquivos');
reset role;
update public.upload_tickets set created_at = now() - interval '13 hours' where id = :'a';
set role authenticated;
select pg_temp.expect_error(format('select public.take_uploads(array[%L]::uuid[])', :'a'), 'UPLOAD_NOT_AVAILABLE');

-- Somar referências de pedidos diferentes não passa dos 30 MB.
select array_agg(id) as muitos from (select id from public.request_uploads(pg_temp.files(2, 15000000)) union all select id from public.request_uploads(pg_temp.files(1, 15000000))) x \gset
select pg_temp.expect_error(format('select public.take_uploads(%L::uuid[])', :'muitos'), 'UPLOAD_TOTAL');

-- ===== Limites por pessoa =====================================================
select pg_temp.login('00000000-0000-0000-0000-0000000f0002');
do $$ begin for i in 1..10 loop perform public.request_uploads(pg_temp.files(2, 15000000)); end loop; end $$;
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(2, 15000000))$q$, 'UPLOAD_LIMIT');
reset role;
update public.upload_tickets set used_at = now() where user_id = '00000000-0000-0000-0000-0000000f0002';
set role authenticated;
select public.request_uploads(pg_temp.files(2, 15000000));
do $$ begin for i in 1..2 loop perform public.request_uploads(pg_temp.files(40, 10)); end loop; end $$;
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(40, 10))$q$, 'UPLOAD_LIMIT');
reset role;
update public.upload_tickets set used_at = now(), created_at = now() - interval '25 hours' where user_id = '00000000-0000-0000-0000-0000000f0002';
set role authenticated;
select public.request_uploads(pg_temp.files(40, 10));

-- ===== Duas etapas pendentes: nada feito =======================================
reset role;
do $$ begin
  if to_regclass('auth.mfa_factors') is not null then
    insert into auth.mfa_factors(user_id, status) values ('00000000-0000-0000-0000-0000000f0002', 'verified');
  end if;
end $$;
set role authenticated;
select pg_temp.assert(not public.mfa_ok(), 'cenário: falta o código');
select pg_temp.expect_error($q$select public.request_uploads(pg_temp.files(1, 10))$q$, 'MFA_REQUIRED');
select pg_temp.expect_error($q$select public.take_uploads(array[gen_random_uuid()])$q$, 'MFA_REQUIRED');

-- ===== Sobras ==================================================================
reset role;
insert into storage.objects(bucket_id, name, created_at) values ('upload-inbox', 'x/velho', now() - interval '25 hours'), ('upload-inbox', 'x/novo', now() - interval '23 hours'), ('vehicle-files', 'x/velho-guardado', now() - interval '25 hours');
select pg_temp.assert((select array_agg(path) = array['x/velho'] from public.upload_inbox_stale(1000)), 'só a passagem, só com mais de 24 horas');

-- ===== Anúncio: a correção de km aparece no resumo =============================
select pg_temp.login('');
select id as org from public.organizations where owner_id = '00000000-0000-0000-0000-0000000f0001' \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, plate, created_by) values (:'org', 'car', 'Fiat', 'Uno', 90000, 'ENV1D10', '00000000-0000-0000-0000-0000000f0001') returning id as v \gset
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000f0001');
select public.correct_odometer(:'v', 50000, 'digitei errado, chassi 9BW');
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, condition, city, state, contact_name, contact_phone, show_maintenance_history)
 values (:'v', :'org', auth.uid(), 'Uno de teste', 2000000, 'good', 'São Paulo', 'SP', 'Quem Envia', '11999990000', true) returning id as l \gset
select public.listing_history_summary(:'l') as h \gset
select pg_temp.assert(jsonb_array_length(:'h'::jsonb -> 'km_corrections') = 1 and (:'h'::jsonb #>> '{km_corrections,0,from_km}')::int = 90000 and (:'h'::jsonb #>> '{km_corrections,0,to_km}')::int = 50000, 'correção no resumo do anúncio');
select pg_temp.assert(:'h' !~ 'digitei|9BW', 'o motivo não aparece');
select pg_temp.assert((select version = 'anuncio-2' from public.consents where user_id = auth.uid() and kind = 'share_history_in_listing'), 'autorização com o texto novo');
reset role;
\echo '  ✓ envio direto: bucket fechado, uso único, dono, limites, duas etapas, sobras e correção de km no anúncio'
