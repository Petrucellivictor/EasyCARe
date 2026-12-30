-- =====================================================================
-- EasyCARe — 0018 Classificados (módulo completo)
-- Corrige as brechas da estrutura inicial (0006/0008):
--   * vendedor podia publicar sozinho e alterar qualquer coluna do anúncio;
--   * contatos e ids internos dos anúncios publicados eram legíveis por visitantes;
--   * textos cifrados de RENAVAM/chassi eram legíveis pela conta e por moderadores
--     sem deixar registro.
-- Leitura pública passa a ser só por funções com lista fechada de campos.
-- =====================================================================

-- ---------- Tabelas -----------------------------------------------------------
alter table public.vehicle_listings
  add column contact_name     text check (char_length(contact_name) <= 80),
  add column contact_whatsapp boolean not null default false,
  add column verified_at      timestamptz,
  add column sold_at          timestamptz,
  add column removed_at       timestamptz,
  add column removed_by       uuid references public.profiles(id) on delete set null,
  add column removal_reason   text check (char_length(removal_reason) <= 1000), -- só preenchido pela moderação
  add constraint listing_title_len     check (char_length(title) between 5 and 120),
  add constraint listing_price_max     check (price_cents <= 10000000000),
  add constraint listing_city_len      check (char_length(city) between 2 and 80),
  add constraint listing_state_uf      check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  add constraint listing_condition_set check (condition in ('new','excellent','good','fair','needs_repair')),
  add constraint listing_phone_digits  check (contact_phone ~ '^[0-9]{10,11}$'),
  add constraint listing_email_format  check (char_length(contact_email) <= 160 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

create unique index uq_listing_active_vehicle on public.vehicle_listings(vehicle_id)
  where status in ('draft','pending_verification','published','paused');
create index idx_listings_org on public.vehicle_listings(org_id, created_at desc);
create unique index uq_verification_pending on public.listing_verifications(listing_id) where status = 'pending';
create index idx_verifications_listing on public.listing_verifications(listing_id, created_at desc);

alter table public.listing_reports
  add column kind text not null default 'other'
    check (kind in ('fraud','wrong_info','sold','inappropriate','duplicate','other')),
  add constraint listing_report_reason_len check (char_length(reason) <= 1000);
create unique index uq_report_open on public.listing_reports(listing_id, reporter_id) where status = 'open';

create table public.listing_photos (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.vehicle_listings(id) on delete cascade,
  storage_path text not null unique,
  mime_type    text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes   int not null check (size_bytes between 1 and 8388608),
  position     int not null default 0,   -- a menor posição é a capa
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index idx_listing_photos on public.listing_photos(listing_id, position);

-- Quem abriu o contato de qual anúncio (limite de uso e investigação de abuso).
create table public.listing_contact_reveals (
  id         bigint generated always as identity primary key,
  listing_id uuid not null references public.vehicle_listings(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index idx_reveals_user on public.listing_contact_reveals(user_id, created_at desc);
create index idx_reveals_listing on public.listing_contact_reveals(listing_id);

create table public.listing_messages (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references public.vehicle_listings(id) on delete cascade,
  sender_id     uuid not null references public.profiles(id) on delete cascade,
  sender_name   text not null check (char_length(sender_name) between 2 and 80),
  reply_contact text not null check (char_length(reply_contact) between 5 and 160),
  body          text not null check (char_length(body) between 10 and 1000),
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index idx_listing_messages on public.listing_messages(listing_id, created_at desc);
create index idx_listing_messages_sender on public.listing_messages(sender_id, created_at desc);

-- ---------- Funções de apoio ----------------------------------------------------
create or replace function public.can_manage_listing(p_listing uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicle_listings l where l.id = p_listing
                 and public.is_org_member(l.org_id, array['owner','admin','manager']::public.org_role[]));
$$;
create or replace function public.can_view_listing(p_listing uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicle_listings l where l.id = p_listing
                 and (public.is_org_member(l.org_id) or public.is_platform_staff(array['moderator','admin']::public.platform_role[])));
$$;
-- Anúncio publicado de outra conta (favoritar, denunciar, contatar).
create or replace function public.is_other_published_listing(p_listing uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicle_listings l where l.id = p_listing
                 and l.status = 'published' and not public.is_org_member(l.org_id));
$$;
revoke execute on function public.can_manage_listing(uuid), public.can_view_listing(uuid), public.is_other_published_listing(uuid) from public, anon;
grant execute on function public.can_manage_listing(uuid), public.can_view_listing(uuid), public.is_other_published_listing(uuid) to authenticated, service_role;

-- Busca sem diferenciar acentos e maiúsculas.
create or replace function public.fold_text(p text)
returns text language sql immutable set search_path = '' as $$
  select lower(translate(coalesce(p, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
                                          'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'));
$$;

-- ---------- Regras do anúncio ---------------------------------------------------
-- easycare.listing_review = 'on' só é ligado dentro das funções de moderação abaixo.
create or replace function public.tg_listing_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_review boolean := coalesce(current_setting('easycare.listing_review', true), '') = 'on';
  v_approved boolean;
  v_archived timestamptz;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      if new.is_verified then raise exception 'VERIFICATION_REQUIRED' using errcode = 'P0001'; end if;
      if new.status <> 'draft' then raise exception 'LISTING_INVALID_TRANSITION' using errcode = 'P0001'; end if;
      new.seller_id := auth.uid();
      new.org_id := public.vehicle_org(new.vehicle_id);
      new.is_demo := false;
      new.created_at := now();
      new.published_at := null; new.verified_at := null; new.sold_at := null;
      new.removed_at := null; new.removed_by := null; new.removal_reason := null;
    elsif new.status <> 'draft' and not new.is_demo then
      raise exception 'LISTING_INVALID_TRANSITION' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if old.status in ('sold','removed') then
    raise exception 'LISTING_CLOSED' using errcode = 'P0001';
  end if;
  if (new.vehicle_id, new.org_id, new.seller_id, new.created_at, new.is_demo)
     is distinct from (old.vehicle_id, old.org_id, old.seller_id, old.created_at, old.is_demo) then
    raise exception 'LISTING_PROTECTED_FIELD' using errcode = 'P0001';
  end if;
  if not v_review then
    if new.is_verified is distinct from old.is_verified then
      raise exception 'VERIFICATION_REQUIRED' using errcode = 'P0001';
    end if;
    if (new.published_at, new.verified_at, new.sold_at, new.removed_at, new.removed_by, new.removal_reason)
       is distinct from (old.published_at, old.verified_at, old.sold_at, old.removed_at, old.removed_by, old.removal_reason) then
      raise exception 'LISTING_PROTECTED_FIELD' using errcode = 'P0001';
    end if;
  end if;

  if new.status in ('pending_verification','published','paused') and new.contact_phone is null and new.contact_email is null then
    raise exception 'LISTING_CONTACT_REQUIRED' using errcode = 'P0001';
  end if;
  if new.contact_phone is null then new.contact_whatsapp := false; end if;
  if new.status = old.status then return new; end if;

  v_approved := new.is_demo or (new.is_verified and exists (
    select 1 from public.listing_verifications v where v.listing_id = new.id and v.status = 'approved'));

  if new.status = 'pending_verification' and old.status = 'draft' then
    -- o envio é feito por submit_listing_verification, que cria a verificação antes
    if not exists (select 1 from public.listing_verifications v where v.listing_id = new.id and v.status = 'pending') then
      raise exception 'VERIFICATION_REQUIRED' using errcode = 'P0001';
    end if;
  elsif new.status = 'published' then
    if not v_approved then raise exception 'VERIFICATION_REQUIRED' using errcode = 'P0001'; end if;
    if old.status = 'paused' then
      select archived_at into v_archived from public.vehicles where id = new.vehicle_id;
      if v_archived is not null then raise exception 'LISTING_VEHICLE_ARCHIVED' using errcode = 'P0001'; end if;
    elsif not (old.status = 'pending_verification' and v_review) then
      raise exception 'LISTING_INVALID_TRANSITION' using errcode = 'P0001';
    end if;
    new.published_at := coalesce(old.published_at, now());
  elsif new.status = 'draft' and old.status = 'pending_verification' and v_review then
    null; -- verificação recusada: volta para o vendedor corrigir
  elsif new.status = 'paused' and old.status = 'published' then
    null;
  elsif new.status = 'sold' and old.status in ('published','paused') then
    new.sold_at := now();
  elsif new.status = 'removed' then
    new.removed_at := now();
    new.removed_by := auth.uid();
  else
    raise exception 'LISTING_INVALID_TRANSITION' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_listing_rules before insert or update on public.vehicle_listings
  for each row execute function public.tg_listing_rules();

-- Mostrar o histórico no anúncio é um consentimento, registrado a cada mudança.
create or replace function public.tg_listing_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.show_maintenance_history is distinct from (case when tg_op = 'UPDATE' then old.show_maintenance_history else false end) then
    insert into public.consents(user_id, kind, version, granted)
    values (auth.uid(), 'share_history_in_listing', 'anuncio-1', new.show_maintenance_history);
  end if;
  return new;
end $$;
create trigger trg_listing_consent after insert or update of show_maintenance_history on public.vehicle_listings
  for each row execute function public.tg_listing_consent();

-- Auditoria sem telefone, e-mail e descrição.
create or replace function public.tg_audit_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_changed jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, case when n.key in ('contact_name','contact_phone','contact_email','description') then '"alterado"'::jsonb else n.value end), '{}'::jsonb)
      into v_changed from jsonb_each(to_jsonb(new)) n
     where n.value is distinct from (to_jsonb(old) -> n.key) and n.key <> 'updated_at';
    if v_changed = '{}'::jsonb then return new; end if;
  end if;
  perform public.write_audit(lower(tg_op), 'vehicle_listings', new.id::text, new.org_id,
    case when tg_op = 'UPDATE' then jsonb_build_object('changed', v_changed) else '{}'::jsonb end);
  return new;
end $$;
create trigger trg_audit_listings after insert or update on public.vehicle_listings
  for each row execute function public.tg_audit_listing();

-- O selo vale para o veículo analisado: a identidade fica travada enquanto houver
-- anúncio em análise, publicado ou pausado. Arquivar o veículo pausa o anúncio.
create or replace function public.tg_vehicle_listing_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.org_id, new.vehicle_type, new.make_name, new.model_name, new.version_name, new.manufacture_year, new.model_year, new.plate)
     is distinct from (old.org_id, old.vehicle_type, old.make_name, old.model_name, old.version_name, old.manufacture_year, old.model_year, old.plate)
     and exists (select 1 from public.vehicle_listings l where l.vehicle_id = new.id and l.status in ('pending_verification','published','paused')) then
    raise exception 'LISTING_VEHICLE_LOCKED' using errcode = 'P0001';
  end if;
  if new.archived_at is not null and old.archived_at is null then
    update public.vehicle_listings set status = 'paused' where vehicle_id = new.id and status = 'published';
  end if;
  return new;
end $$;
create trigger trg_vehicle_listing_lock before update on public.vehicles
  for each row execute function public.tg_vehicle_listing_lock();

-- ---------- Fotos ------------------------------------------------------------------
create or replace function public.tg_listing_photo_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status public.listing_status; v_count int; v_max int;
begin
  -- trava o anúncio para que envios simultâneos não passem do limite
  select status into v_status from public.vehicle_listings
   where id = coalesce(new.listing_id, old.listing_id) for update;
  if tg_op = 'DELETE' then
    if v_status in ('sold','removed') then raise exception 'LISTING_CLOSED' using errcode = 'P0001'; end if;
    return old; -- v_status nulo: exclusão em cascata
  end if;
  if v_status in ('sold','removed') then raise exception 'LISTING_CLOSED' using errcode = 'P0001'; end if;
  select count(*), coalesce(max(position), 0) into v_count, v_max from public.listing_photos where listing_id = new.listing_id;
  if v_count >= 12 then raise exception 'LISTING_PHOTO_LIMIT' using errcode = 'P0001'; end if;
  if split_part(new.storage_path, '/', 1) <> new.listing_id::text then
    raise exception 'LISTING_PHOTO_PATH' using errcode = 'P0001';
  end if;
  new.position := v_max + 1;
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;
create trigger trg_listing_photo_rules before insert or delete on public.listing_photos
  for each row execute function public.tg_listing_photo_rules();

create or replace function public.reorder_listing_photos(p_listing uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_status public.listing_status; v_ids uuid[];
begin
  if not public.can_manage_listing(p_listing) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select status into v_status from public.vehicle_listings where id = p_listing for update;
  if v_status in ('sold','removed') then raise exception 'LISTING_CLOSED' using errcode = 'P0001'; end if;
  select array_agg(id order by id) into v_ids from public.listing_photos where listing_id = p_listing;
  if v_ids is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then
    raise exception 'LISTING_PHOTO_ORDER' using errcode = 'P0001';
  end if;
  update public.listing_photos p set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord) where p.id = o.id;
end $$;

-- ---------- Verificação documental ---------------------------------------------------
create or replace function public.submit_listing_verification(p_listing uuid, p_renavam_cipher text, p_chassis_cipher text, p_document_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.vehicle_listings; v public.vehicles; v_id uuid;
begin
  if not public.can_manage_listing(p_listing) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into l from public.vehicle_listings where id = p_listing for update;
  if l.status <> 'draft' then raise exception 'LISTING_INVALID_TRANSITION' using errcode = 'P0001'; end if;
  select * into v from public.vehicles where id = l.vehicle_id;
  if v.archived_at is not null then raise exception 'LISTING_VEHICLE_ARCHIVED' using errcode = 'P0001'; end if;
  if v.plate is null then raise exception 'LISTING_PLATE_REQUIRED' using errcode = 'P0001'; end if;
  -- só aceita o formato cifrado de src/lib/crypto.ts: texto puro nunca entra no banco
  if coalesce(p_renavam_cipher, '') !~ '^v1\.[\w-]+\.[\w-]+\.[\w-]+$' or coalesce(p_chassis_cipher, '') !~ '^v1\.[\w-]+\.[\w-]+\.[\w-]+$' then
    raise exception 'VERIFICATION_NOT_ENCRYPTED' using errcode = 'P0001';
  end if;
  if coalesce(p_document_path, '') !~ ('^' || p_listing::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$') then
    raise exception 'VERIFICATION_DOCUMENT_REQUIRED' using errcode = 'P0001';
  end if;
  insert into public.listing_verifications(listing_id, renavam_cipher, chassis_cipher, plate, document_path)
  values (p_listing, p_renavam_cipher, p_chassis_cipher, v.plate, p_document_path) returning id into v_id;
  update public.vehicle_listings set status = 'pending_verification' where id = p_listing;
  return v_id;
end $$;

-- Única porta de leitura dos dados cifrados. Cada abertura vira auditoria.
create or replace function public.reveal_listing_verification(p_verification uuid)
returns table (renavam_cipher text, chassis_cipher text, document_path text)
language plpgsql security definer set search_path = '' as $$
declare v_listing uuid; v_org uuid;
begin
  if not public.is_platform_staff(array['moderator','admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select v.listing_id, l.org_id into v_listing, v_org
    from public.listing_verifications v join public.vehicle_listings l on l.id = v.listing_id where v.id = p_verification;
  if v_listing is null then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.write_audit('listing_verification.viewed', 'listing_verifications', p_verification::text, v_org,
                             jsonb_build_object('listing_id', v_listing));
  return query select v.renavam_cipher, v.chassis_cipher, v.document_path from public.listing_verifications v where v.id = p_verification;
end $$;

create or replace function public.review_listing_verification(p_verification uuid, p_approve boolean, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.listing_verifications; l public.vehicle_listings; v_notes text := nullif(trim(p_notes), '');
begin
  if not public.is_platform_staff(array['moderator','admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v from public.listing_verifications where id = p_verification;
  if not found then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  select * into l from public.vehicle_listings where id = v.listing_id for update;
  select * into v from public.listing_verifications where id = p_verification for update;
  if v.status <> 'pending' or l.status <> 'pending_verification' then
    raise exception 'VERIFICATION_ALREADY_REVIEWED' using errcode = 'P0001';
  end if;
  if public.is_org_member(l.org_id) then raise exception 'VERIFICATION_OWN_LISTING' using errcode = '42501'; end if;
  if not p_approve and char_length(coalesce(v_notes, '')) < 5 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;

  update public.listing_verifications
     set status = case when p_approve then 'approved' else 'rejected' end::public.verification_status,
         reviewed_by = auth.uid(), reviewed_at = now(), review_notes = left(v_notes, 1000)
   where id = p_verification;
  perform set_config('easycare.listing_review', 'on', true);
  if p_approve then
    update public.vehicle_listings set is_verified = true, verified_at = now(), status = 'published' where id = l.id;
  else
    update public.vehicle_listings set status = 'draft' where id = l.id;
  end if;
  perform set_config('easycare.listing_review', 'off', true);
  return l.id;
end $$;

-- Remoção pela moderação: motivo obrigatório; denúncias abertas viram procedentes.
create or replace function public.moderate_remove_listing(p_listing uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['moderator','admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 5 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  perform set_config('easycare.listing_review', 'on', true);
  update public.vehicle_listings set status = 'removed', removal_reason = left(trim(p_reason), 1000) where id = p_listing;
  if not found then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  perform set_config('easycare.listing_review', 'off', true);
  update public.listing_reports set status = 'actioned' where listing_id = p_listing and status = 'open';
end $$;

-- Lista da moderação (moderador não tem acesso à garagem: recebe só o necessário).
create or replace function public.admin_listings(p_status public.listing_status default null, p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, title text, status public.listing_status, price_cents bigint, city text, state text, is_verified boolean, is_demo boolean,
               created_at timestamptz, published_at timestamptz, removal_reason text, removed_by_team boolean,
               vehicle_label text, vehicle_type public.vehicle_type, seller_name text, org_name text, open_reports int, photo_count int,
               verification_id uuid, verification_status public.verification_status, verification_plate text, submitted_at timestamptz, review_notes text, attempts int, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['moderator','admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  select l.id, l.title, l.status, l.price_cents, l.city, l.state::text, l.is_verified, l.is_demo, l.created_at, l.published_at,
         l.removal_reason, l.removal_reason is not null,
         concat_ws(' ', v.make_name, v.model_name, v.version_name, concat_ws('/', v.manufacture_year, v.model_year)), v.vehicle_type,
         p.full_name, o.name,
         (select count(*)::int from public.listing_reports r where r.listing_id = l.id and r.status = 'open'),
         (select count(*)::int from public.listing_photos f where f.listing_id = l.id),
         x.id, x.status, x.plate, x.created_at, x.review_notes,
         (select count(*)::int from public.listing_verifications y where y.listing_id = l.id),
         count(*) over ()
  from public.vehicle_listings l
  join public.vehicles v on v.id = l.vehicle_id
  join public.organizations o on o.id = l.org_id
  left join public.profiles p on p.id = l.seller_id
  left join lateral (select y.* from public.listing_verifications y where y.listing_id = l.id order by y.created_at desc limit 1) x on true
  where (p_status is null or l.status = p_status)
    and (coalesce(trim(p_search), '') = ''
         or position(public.fold_text(trim(p_search)) in public.fold_text(concat_ws(' ', l.title, v.make_name, v.model_name, v.plate, p.full_name, l.city))) > 0)
  order by case when l.status = 'pending_verification' then x.created_at end asc nulls last, l.created_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- ---------- Leitura pública --------------------------------------------------------------
create or replace function public.search_listings(
  p_type public.vehicle_type default null, p_q text default null,
  p_price_min bigint default null, p_price_max bigint default null,
  p_year_min int default null, p_year_max int default null, p_km_max int default null,
  p_state text default null, p_city text default null, p_fuel public.fuel_type default null,
  p_sort text default 'recent', p_limit int default 12, p_offset int default 0, p_ids uuid[] default null)
returns table (id uuid, title text, price_cents bigint, city text, state text, condition text, is_verified boolean, is_demo boolean, published_at timestamptz,
               vehicle_type public.vehicle_type, make_name text, model_name text, version_name text, manufacture_year int, model_year int,
               fuel public.fuel_type, transmission public.transmission_type, current_km int, cover_photo_id uuid, photo_count int, has_history boolean, total bigint)
language sql stable security definer set search_path = '' as $$
  select l.id, l.title, l.price_cents, l.city, l.state::text, l.condition, l.is_verified, l.is_demo, l.published_at,
         v.vehicle_type, v.make_name, v.model_name, v.version_name, v.manufacture_year, v.model_year,
         v.fuel, v.transmission, v.current_km,
         (select f.id from public.listing_photos f where f.listing_id = l.id order by f.position, f.id limit 1),
         (select count(*)::int from public.listing_photos f where f.listing_id = l.id),
         l.show_maintenance_history and exists (select 1 from public.maintenance_records r where r.vehicle_id = v.id and r.voided_at is null),
         count(*) over ()
  from public.vehicle_listings l
  join public.vehicles v on v.id = l.vehicle_id
  where l.status = 'published'
    and (p_ids is null or l.id = any (p_ids))
    and (p_type is null or v.vehicle_type = p_type)
    and (p_fuel is null or v.fuel = p_fuel)
    and (p_price_min is null or l.price_cents >= p_price_min)
    and (p_price_max is null or l.price_cents <= p_price_max)
    and (p_year_min is null or coalesce(v.model_year, v.manufacture_year) >= p_year_min)
    and (p_year_max is null or coalesce(v.model_year, v.manufacture_year) <= p_year_max)
    and (p_km_max is null or v.current_km <= p_km_max)
    and (coalesce(p_state, '') = '' or l.state = upper(p_state))
    and (coalesce(trim(p_city), '') = '' or position(public.fold_text(trim(p_city)) in public.fold_text(l.city)) > 0)
    and not exists (
      select 1 from unnest(string_to_array(public.fold_text(left(p_q, 100)), ' ')) t
      where t <> '' and position(t in public.fold_text(concat_ws(' ', v.make_name, v.model_name, v.version_name, l.title))) = 0)
  order by case when p_sort = 'price_asc' then l.price_cents end asc nulls last,
           case when p_sort = 'price_desc' then l.price_cents end desc nulls last,
           case when p_sort = 'km_asc' then v.current_km end asc nulls last,
           case when p_sort = 'year_desc' then coalesce(v.model_year, v.manufacture_year) end desc nulls last,
           l.published_at desc, l.id
  limit least(greatest(p_limit, 1), 48) offset greatest(p_offset, 0);
$$;

-- Detalhe: publicado para todos; os demais estados só para a conta dona e a moderação.
create or replace function public.listing_detail(p_listing uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.vehicle_listings; v public.vehicles;
begin
  select * into l from public.vehicle_listings where id = p_listing;
  if not found or (l.status <> 'published' and not public.can_view_listing(p_listing)) then return null; end if;
  select * into v from public.vehicles where id = l.vehicle_id;
  return jsonb_build_object(
    'id', l.id, 'status', l.status, 'title', l.title, 'price_cents', l.price_cents, 'description', l.description,
    'condition', l.condition, 'city', l.city, 'state', l.state, 'is_verified', l.is_verified, 'verified_at', l.verified_at,
    'is_demo', l.is_demo, 'published_at', l.published_at, 'show_history', l.show_maintenance_history,
    'has_phone', l.contact_phone is not null, 'has_whatsapp', l.contact_whatsapp, 'has_email', l.contact_email is not null,
    'is_own', public.is_org_member(l.org_id),
    'photos', coalesce((select jsonb_agg(f.id order by f.position, f.id) from public.listing_photos f where f.listing_id = l.id), '[]'::jsonb),
    'vehicle', jsonb_build_object(
      'vehicle_type', v.vehicle_type, 'make_name', v.make_name, 'model_name', v.model_name, 'version_name', v.version_name,
      'manufacture_year', v.manufacture_year, 'model_year', v.model_year, 'engine', v.engine, 'fuel', v.fuel,
      'transmission', v.transmission, 'category', v.category, 'color', v.color,
      'current_km', v.current_km, 'current_km_updated_at', v.current_km_updated_at,
      'plate', case when v.plate is null then null else left(v.plate, 3) || '-' || repeat('•', 3) || right(v.plate, 1) end));
end $$;

-- Indicador do histórico: só números agregados e só com autorização do vendedor.
create or replace function public.listing_history_summary(p_listing uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.vehicle_listings; v_out jsonb;
begin
  select * into l from public.vehicle_listings where id = p_listing;
  if not found or not l.show_maintenance_history or (l.status <> 'published' and not public.can_view_listing(p_listing)) then return null; end if;
  with r as (
    select m.id, m.performed_at, m.km, m.performer_type, m.service_order_id,
           lag(m.performed_at) over w as prev_date,
           max(m.km) over (order by m.performed_at, m.km rows between unbounded preceding and 1 preceding) as prev_max_km,
           exists (select 1 from public.maintenance_record_items i where i.record_id = m.id) as preventive
    from public.maintenance_records m where m.vehicle_id = l.vehicle_id and m.voided_at is null
    window w as (order by m.performed_at, m.km)
  )
  select jsonb_build_object(
    'services', count(*),
    'preventive', count(*) filter (where preventive),
    'by_workshop', count(*) filter (where performer_type = 'workshop'),
    'via_platform', count(*) filter (where service_order_id is not null),
    'first_date', min(performed_at), 'last_date', max(performed_at),
    'largest_gap_days', coalesce(greatest(max(performed_at - prev_date), current_date - max(performed_at)), 0),
    'km_issues', count(*) filter (where km < prev_max_km)) into v_out from r;
  return v_out;
end $$;

-- ---------- Contato -----------------------------------------------------------------------
create or replace function public.reveal_listing_contact(p_listing uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); l public.vehicle_listings;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('listing_contact:' || v_user::text, 0));
  select * into l from public.vehicle_listings where id = p_listing and status = 'published';
  if not found then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_org_member(l.org_id)
     and not exists (select 1 from public.listing_contact_reveals where listing_id = p_listing and user_id = v_user and created_at > now() - interval '24 hours') then
    if (select count(*) from public.listing_contact_reveals where user_id = v_user and created_at > now() - interval '24 hours') >= 20 then
      raise exception 'CONTACT_RATE_LIMIT' using errcode = 'P0001';
    end if;
    insert into public.listing_contact_reveals(listing_id, user_id) values (p_listing, v_user);
  end if;
  return jsonb_build_object('name', l.contact_name, 'phone', l.contact_phone, 'whatsapp', l.contact_whatsapp, 'email', l.contact_email);
end $$;

create or replace function public.send_listing_message(p_listing uuid, p_name text, p_reply_contact text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); l public.vehicle_listings; v_id uuid;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('listing_contact:' || v_user::text, 0));
  select * into l from public.vehicle_listings where id = p_listing and status = 'published';
  if not found then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  if public.is_org_member(l.org_id) then raise exception 'LISTING_OWN' using errcode = 'P0001'; end if;
  if (select count(*) from public.listing_messages where sender_id = v_user and created_at > now() - interval '24 hours') >= 10
     or (select count(*) from public.listing_messages where sender_id = v_user and listing_id = p_listing and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'MESSAGE_RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.listing_messages(listing_id, sender_id, sender_name, reply_contact, body)
  values (p_listing, v_user, trim(p_name), trim(p_reply_contact), trim(p_body)) returning id into v_id;
  return v_id;
end $$;

-- Números para o vendedor (sem dizer quem abriu o contato).
create or replace function public.org_listing_stats(p_org uuid)
returns table (listing_id uuid, reveals int, messages int, unread int, favorites int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_member(p_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select l.id,
         (select count(distinct r.user_id)::int from public.listing_contact_reveals r where r.listing_id = l.id),
         (select count(*)::int from public.listing_messages m where m.listing_id = l.id),
         (select count(*)::int from public.listing_messages m where m.listing_id = l.id and m.read_at is null),
         (select count(*)::int from public.listing_favorites f where f.listing_id = l.id)
  from public.vehicle_listings l where l.org_id = p_org;
end $$;

-- Denúncia: depois de criada, só a situação muda.
create or replace function public.tg_report_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.id, new.listing_id, new.reporter_id, new.reason, new.kind, new.created_at)
     is distinct from (old.id, old.listing_id, old.reporter_id, old.reason, old.kind, old.created_at) then
    raise exception 'REPORT_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_report_guard before update on public.listing_reports
  for each row execute function public.tg_report_guard();

-- ---------- RLS e permissões ------------------------------------------------------------------
drop policy listings_select on public.vehicle_listings;
drop policy listings_insert on public.vehicle_listings;
drop policy listings_update on public.vehicle_listings;
create policy listings_select on public.vehicle_listings for select to authenticated using (
  public.is_org_member(org_id) or public.is_platform_staff(array['moderator','admin']::public.platform_role[])
);
create policy listings_insert on public.vehicle_listings for insert to authenticated with check (
  seller_id = auth.uid() and public.can_manage_vehicle(vehicle_id) and org_id = public.vehicle_org(vehicle_id)
);
create policy listings_update on public.vehicle_listings for update to authenticated
  using (public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[]))
  with check (public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[]));
revoke all on public.vehicle_listings from anon;
revoke delete, truncate on public.vehicle_listings from authenticated;

-- Verificações: escrita só por função; colunas cifradas e caminho do documento
-- não são legíveis nem pela conta nem pela equipe (só reveal_listing_verification).
drop policy verif_select on public.listing_verifications;
drop policy verif_insert on public.listing_verifications;
drop policy verif_review on public.listing_verifications;
create policy verif_select on public.listing_verifications for select to authenticated using (public.can_view_listing(listing_id));
revoke all on public.listing_verifications from anon, authenticated;
grant select (id, listing_id, plate, method, status, reviewed_at, review_notes, created_at) on public.listing_verifications to authenticated;

drop policy fav_all on public.listing_favorites;
create policy fav_select on public.listing_favorites for select to authenticated using (user_id = auth.uid());
create policy fav_insert on public.listing_favorites for insert to authenticated
  with check (user_id = auth.uid() and public.is_other_published_listing(listing_id));
create policy fav_delete on public.listing_favorites for delete to authenticated using (user_id = auth.uid());
revoke all on public.listing_favorites from anon;

drop policy reports_insert on public.listing_reports;
create policy reports_insert on public.listing_reports for insert to authenticated with check (
  reporter_id = auth.uid() and status = 'open' and handled_by is null and handled_at is null and public.is_other_published_listing(listing_id)
);
revoke all on public.listing_reports from anon;

alter table public.listing_photos enable row level security;
create policy listing_photos_select on public.listing_photos for select to authenticated using (public.can_view_listing(listing_id));
create policy listing_photos_insert on public.listing_photos for insert to authenticated with check (public.can_manage_listing(listing_id));
create policy listing_photos_delete on public.listing_photos for delete to authenticated using (public.can_manage_listing(listing_id));
revoke all on public.listing_photos from anon, authenticated;
grant select, insert, delete on public.listing_photos to authenticated;

alter table public.listing_contact_reveals enable row level security;
create policy reveals_select on public.listing_contact_reveals for select to authenticated using (user_id = auth.uid());
revoke all on public.listing_contact_reveals from anon, authenticated;
grant select on public.listing_contact_reveals to authenticated;

alter table public.listing_messages enable row level security;
create policy listing_messages_select on public.listing_messages for select to authenticated
  using (sender_id = auth.uid() or public.can_manage_listing(listing_id));
create policy listing_messages_read on public.listing_messages for update to authenticated
  using (public.can_manage_listing(listing_id)) with check (public.can_manage_listing(listing_id));
revoke all on public.listing_messages from anon, authenticated;
grant select, update (read_at) on public.listing_messages to authenticated;

revoke execute on function public.reorder_listing_photos(uuid, uuid[]) from public, anon;
revoke execute on function public.submit_listing_verification(uuid, text, text, text) from public, anon;
revoke execute on function public.reveal_listing_verification(uuid) from public, anon;
revoke execute on function public.review_listing_verification(uuid, boolean, text) from public, anon;
revoke execute on function public.moderate_remove_listing(uuid, text) from public, anon;
revoke execute on function public.admin_listings(public.listing_status, text, int, int) from public, anon;
revoke execute on function public.reveal_listing_contact(uuid) from public, anon;
revoke execute on function public.send_listing_message(uuid, text, text, text) from public, anon;
revoke execute on function public.org_listing_stats(uuid) from public, anon;
grant execute on function public.reorder_listing_photos(uuid, uuid[]) to authenticated;
grant execute on function public.submit_listing_verification(uuid, text, text, text) to authenticated;
grant execute on function public.reveal_listing_verification(uuid) to authenticated;
grant execute on function public.review_listing_verification(uuid, boolean, text) to authenticated;
grant execute on function public.moderate_remove_listing(uuid, text) to authenticated;
grant execute on function public.admin_listings(public.listing_status, text, int, int) to authenticated;
grant execute on function public.reveal_listing_contact(uuid) to authenticated;
grant execute on function public.send_listing_message(uuid, text, text, text) to authenticated;
grant execute on function public.org_listing_stats(uuid) to authenticated;
revoke execute on function public.search_listings(public.vehicle_type, text, bigint, bigint, int, int, int, text, text, public.fuel_type, text, int, int, uuid[]) from public;
revoke execute on function public.listing_detail(uuid) from public;
revoke execute on function public.listing_history_summary(uuid) from public;
grant execute on function public.search_listings(public.vehicle_type, text, bigint, bigint, int, int, int, text, text, public.fuel_type, text, int, int, uuid[]) to anon, authenticated;
grant execute on function public.listing_detail(uuid) to anon, authenticated;
grant execute on function public.listing_history_summary(uuid) to anon, authenticated;

-- ---------- Armazenamento --------------------------------------------------------------------
-- Dois buckets privados separados de vehicle-files, que motoristas da conta e oficinas
-- autorizadas podem ler. Caminho: {listing_id}/{uuid}.{ext}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-photos', 'listing-photos', false, 8388608, array['image/jpeg','image/png','image/webp']),
  ('listing-verification', 'listing-verification', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy listing_photos_obj_select on storage.objects for select to authenticated using (
  bucket_id = 'listing-photos' and public.can_view_listing(public.try_uuid((storage.foldername(name))[1])));
create policy listing_photos_obj_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'listing-photos' and public.can_manage_listing(public.try_uuid((storage.foldername(name))[1])));
create policy listing_photos_obj_delete on storage.objects for delete to authenticated using (
  bucket_id = 'listing-photos' and public.can_manage_listing(public.try_uuid((storage.foldername(name))[1])));
-- listing-verification: sem políticas. Só o servidor grava (após checar o vendedor)
-- e só o servidor assina a leitura (após reveal_listing_verification registrar a auditoria).
