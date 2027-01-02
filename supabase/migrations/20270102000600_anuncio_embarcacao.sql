-- =====================================================================
-- EasyCARe — Jet ski e lancha nos classificados (DT-042)
-- Embarcação não tem placa, RENAVAM nem Detran: a análise confere o título de
-- inscrição (TIE/TIEM) e a inscrição cadastrada. Número do casco é opcional.
-- =====================================================================
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(v_def, p_old, p_new);
end $$;

drop trigger trg_listing_no_watercraft on public.vehicle_listings;

comment on column public.listing_verifications.plate is 'Placa conferida; em jet ski e lancha, a inscrição da embarcação.';
comment on column public.listing_verifications.chassis_cipher is 'Chassi cifrado; em jet ski e lancha, o número do casco (vazio quando não informado).';

-- ############ Envio para análise ############
select pg_temp.patch('public.submit_listing_verification(uuid,text,text,text)',
  $o$if v.plate is null then raise exception 'LISTING_PLATE_REQUIRED' using errcode = 'P0001'; end if;$o$,
  $n$if public.is_watercraft(v.vehicle_type) then
    if v.hull_registration is null then raise exception 'LISTING_HULL_REQUIRED' using errcode = 'P0001'; end if;
  elsif v.plate is null then
    raise exception 'LISTING_PLATE_REQUIRED' using errcode = 'P0001';
  end if;$n$);
select pg_temp.patch('public.submit_listing_verification(uuid,text,text,text)',
  $o$if coalesce(p_renavam_cipher, '') !~ '^v1\.[\w-]+\.[\w-]+\.[\w-]+$' or coalesce(p_chassis_cipher, '') !~ '^v1\.[\w-]+\.[\w-]+\.[\w-]+$' then$o$,
  $n$if public.is_watercraft(v.vehicle_type) then
    -- RENAVAM não existe em embarcação; o número do casco vem só quando consta no documento
    if coalesce(p_renavam_cipher, '') <> '' or coalesce(p_chassis_cipher, '') !~ '^(v1\.[\w-]+\.[\w-]+\.[\w-]+)?$' then
      raise exception 'VERIFICATION_NOT_ENCRYPTED' using errcode = 'P0001';
    end if;
  elsif coalesce(p_renavam_cipher, '') !~ '^v1\.[\w-]+\.[\w-]+\.[\w-]+$' or coalesce(p_chassis_cipher, '') !~ '^v1\.[\w-]+\.[\w-]+\.[\w-]+$' then$n$);
select pg_temp.patch('public.submit_listing_verification(uuid,text,text,text)',
  'values (p_listing, p_renavam_cipher, p_chassis_cipher, v.plate, p_document_path)',
  $n$values (p_listing, coalesce(p_renavam_cipher, ''), coalesce(p_chassis_cipher, ''), coalesce(v.plate, v.hull_registration), p_document_path)$n$);

-- ############ A inscrição analisada não muda com o anúncio em análise ou no ar ############
select pg_temp.patch('public.tg_vehicle_listing_lock()', 'new.plate, new.engine', 'new.plate, new.hull_registration, new.engine');
select pg_temp.patch('public.tg_vehicle_listing_lock()', 'old.plate, old.engine', 'old.plate, old.hull_registration, old.engine');

-- ############ Leitura ############
select pg_temp.patch('public.listing_detail(uuid)', $o$right(v.plate, 1) end));$o$,
  $n$right(v.plate, 1) end,
      'hull_registration', case when v.hull_registration is null then null else left(v.hull_registration, 2) || repeat('•', 4) || right(v.hull_registration, 1) end));$n$);
select pg_temp.patch('public.admin_listings(public.listing_status,text,integer,integer)', 'v.plate, p.full_name', 'v.plate, v.hull_registration, p.full_name');

-- Quilômetro e hora não se comparam: sem tipo escolhido, filtro e ordem por km valem só para quem conta km.
do $$
declare v_fn text := 'public.search_listings(public.vehicle_type,text,bigint,bigint,integer,integer,integer,text,text,public.fuel_type,text,integer,integer,uuid[])';
begin
  perform pg_temp.patch(v_fn, '(p_km_max is null or v.current_km <= p_km_max)',
    '(p_km_max is null or (v.current_km <= p_km_max and (p_type is not null or not public.is_watercraft(v.vehicle_type))))');
  perform pg_temp.patch(v_fn, $o$when p_sort = 'km_asc' then$o$,
    $n$when p_sort = 'km_asc' and (p_type is not null or not public.is_watercraft(v.vehicle_type)) then$n$);
end $$;
