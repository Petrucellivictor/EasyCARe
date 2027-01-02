-- Anúncio de jet ski e lancha (migration 20270102000600).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-000000a1b0' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values (pg_temp.uid('01'), 'dono@anuncio-nautico.local', '{"full_name":"Dono"}'), (pg_temp.uid('02'), 'mod@anuncio-nautico.local', '{"full_name":"Moderadora"}');
update public.profiles set platform_role = 'moderator' where id = pg_temp.uid('02');
select id as org from public.organizations where owner_id = pg_temp.uid('01') \gset
select public.change_org_plan(:'org', 'fleet');

select pg_temp.login('01'); set role authenticated;
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, model_year, current_km, created_by) values (:'org', 'jetski', 'Nautimarca', 'Onda', 2022, 90, auth.uid()) returning id as jet \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, model_year, plate, current_km, created_by) values (:'org', 'car', 'Nautimarca', 'Terra', 2022, 'NAU1T23', 50000, auth.uid()) returning id as car \gset
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, contact_phone) values (:'jet', :'org', auth.uid(), 'Jet ski à venda', 5000000, 'Santos', 'SP', '13999990000') returning id as lj \gset
insert into public.vehicle_listings(vehicle_id, org_id, seller_id, title, price_cents, city, state, contact_phone) values (:'car', :'org', auth.uid(), 'Carro à venda', 5000000, 'Santos', 'SP', '13999990000') returning id as lc \gset
select :'lj' || '/00000000-0000-0000-0000-000000000001.pdf' as dj, :'lc' || '/00000000-0000-0000-0000-000000000001.pdf' as dc \gset

-- ===== Envio: inscrição e título, sem RENAVAM =====
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, '''', '''', %L)', :'lj', :'dj'), 'LISTING_HULL_REQUIRED');
update public.vehicles set hull_registration = '401-ABC12' where id = :'jet';
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, ''v1.a.b.c'', '''', %L)', :'lj', :'dj'), 'VERIFICATION_NOT_ENCRYPTED');
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, '''', ''CASCO123'', %L)', :'lj', :'dj'), 'VERIFICATION_NOT_ENCRYPTED');
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, '''', '''', ''x'')', :'lj'), 'VERIFICATION_DOCUMENT_REQUIRED');
-- carro continua exigindo os dois
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, '''', ''v1.a.b.c'', %L)', :'lc', :'dc'), 'VERIFICATION_NOT_ENCRYPTED');
select pg_temp.expect_error(format('select public.submit_listing_verification(%L, ''v1.a.b.c'', '''', %L)', :'lc', :'dc'), 'VERIFICATION_NOT_ENCRYPTED');
select public.submit_listing_verification(:'lj', null, 'v1.cas.a.b', :'dj') as vj \gset
select public.submit_listing_verification(:'lc', 'v1.ren.a.b', 'v1.cha.a.b', :'dc') as vc \gset
select pg_temp.assert((select plate from public.listing_verifications where id = :'vj') = '401-ABC12', 'inscrição conferida fica na verificação');
select pg_temp.expect_error(format('update public.vehicles set hull_registration = ''999-ZZ'' where id = %L', :'jet'), 'LISTING_VEHICLE_LOCKED');

-- ===== Moderação =====
select pg_temp.login('02');
select pg_temp.assert((select count(*) from public.admin_listings(null, '401-abc12') where id = :'lj' and verification_plate = '401-ABC12') = 1, 'busca da moderação pela inscrição');
select pg_temp.assert((select renavam_cipher = '' and chassis_cipher = 'v1.cas.a.b' from public.reveal_listing_verification(:'vj')), 'moderação abre o número do casco');
select public.review_listing_verification(:'vj', true);
select public.review_listing_verification(:'vc', true);

-- ===== Visitante =====
reset role; set role anon; select pg_temp.login('');
select public.listing_detail(:'lj') as d \gset
select pg_temp.assert(:'d'::jsonb->'vehicle'->>'hull_registration' = '40••••2' and :'d' !~ '401-ABC12|v1\.', 'inscrição só parcial');
select pg_temp.assert((select count(*) from public.search_listings(p_q => 'nautimarca')) = 2, 'busca geral traz os dois');
select pg_temp.assert((select array_agg(id) from public.search_listings(p_q => 'nautimarca', p_km_max => 60000)) = array[:'lc']::uuid[], 'limite em km não mistura horas');
select pg_temp.assert((select array_agg(id) from public.search_listings(p_q => 'nautimarca', p_sort => 'km_asc')) = array[:'lc', :'lj']::uuid[], 'menor km não põe horas na frente');
select pg_temp.assert((select count(*) from public.search_listings(p_type => 'jetski', p_q => 'nautimarca', p_km_max => 100)) = 1, 'limite em horas no tipo certo');
select pg_temp.assert((select count(*) from public.search_listings(p_type => 'jetski', p_q => 'nautimarca', p_km_max => 80)) = 0, 'limite em horas filtra');
reset role;
