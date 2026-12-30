-- =====================================================================
-- EasyCARe: envio direto ao Storage (DT-022)
-- O navegador manda arquivos grandes direto para um bucket de passagem,
-- com URL assinada emitida pelo servidor. A ação do formulário recebe só a
-- referência, que vale uma vez, para a mesma pessoa, por 12 horas.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('upload-inbox', 'upload-inbox', false, 15728640,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- De propósito sem política em storage.objects: ninguém lê, grava ou apaga neste
-- bucket pelo cliente. O envio usa a URL assinada; o resto é do servidor.

create table if not exists public.upload_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mime_type text not null,
  size_bytes integer not null check (size_bytes between 1 and 15728640),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists idx_upload_tickets_user on public.upload_tickets(user_id, created_at);
create index if not exists idx_upload_tickets_created on public.upload_tickets(created_at);
comment on table public.upload_tickets is 'Autorizações de envio ao bucket upload-inbox. O arquivo fica em {user_id}/{id}. Só as funções abaixo leem e gravam.';
alter table public.upload_tickets enable row level security;
revoke all on public.upload_tickets from public, anon, authenticated;
grant all on public.upload_tickets to service_role;
drop policy if exists mfa_required on public.upload_tickets;
create policy mfa_required on public.upload_tickets as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

/*
 * Autoriza os arquivos de um formulário. p_files: [{mime, size, previous}], na ordem do formulário.
 * `previous` é a referência de uma tentativa anterior: se ainda vale, é reaproveitada, e
 * `sent` diz se o arquivo já chegou (a pessoa corrige um campo sem enviar 20 MB de novo).
 * Limites por pessoa em 24 horas: 600 arquivos e 3 GB; sem uso, 100 arquivos e 300 MB.
 */
create or replace function public.request_uploads(p_files jsonb)
returns table (id uuid, path text, sent boolean)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); f jsonb; t public.upload_tickets; v_mime text; v_size bigint; v_total bigint := 0; v_seen uuid[] := '{}';
  v_count bigint; v_bytes bigint; v_open bigint; v_open_bytes bigint;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 40 then
    raise exception 'UPLOAD_INVALID' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('upload:' || v_user::text, 0));
  for f in select e.value from jsonb_array_elements(p_files) with ordinality e(value, n) order by e.n loop
    v_mime := f ->> 'mime';
    if v_mime is null or v_mime <> all (array['image/jpeg','image/png','image/webp','image/heic','application/pdf']) then
      raise exception 'UPLOAD_TYPE' using errcode = 'P0001';
    end if;
    if jsonb_typeof(f -> 'size') is distinct from 'number' or (f ->> 'size')::numeric not between 1 and 15728640 then
      raise exception 'UPLOAD_SIZE' using errcode = 'P0001';
    end if;
    v_size := (f ->> 'size')::numeric::bigint;
    v_total := v_total + v_size;
    if v_total > 31457280 then raise exception 'UPLOAD_TOTAL' using errcode = 'P0001'; end if;

    select * into t from public.upload_tickets u
     where u.id = public.try_uuid(f ->> 'previous') and u.user_id = v_user and u.used_at is null
       and u.created_at > now() - interval '1 hour' and u.mime_type = v_mime and u.size_bytes = v_size and u.id <> all (v_seen);
    if not found then
      insert into public.upload_tickets(user_id, mime_type, size_bytes) values (v_user, v_mime, v_size) returning * into t;
    end if;
    v_seen := v_seen || t.id;
    id := t.id;
    path := v_user::text || '/' || t.id::text;
    sent := exists (select 1 from storage.objects o where o.bucket_id = 'upload-inbox' and o.name = v_user::text || '/' || t.id::text);
    return next;
  end loop;

  -- Conferido depois de criar: passou do limite, a transação inteira volta.
  select count(*), coalesce(sum(u.size_bytes), 0), count(*) filter (where u.used_at is null), coalesce(sum(u.size_bytes) filter (where u.used_at is null), 0)
    into v_count, v_bytes, v_open, v_open_bytes
    from public.upload_tickets u where u.user_id = v_user and u.created_at > now() - interval '24 hours';
  if v_count > 600 or v_bytes > 3221225472 or v_open > 100 or v_open_bytes > 314572800 then
    raise exception 'UPLOAD_LIMIT' using errcode = 'P0001';
  end if;
end $$;

/* Usa as referências: tudo ou nada, uma vez só, e só para quem pediu. Não diz qual motivo falhou. */
create or replace function public.take_uploads(p_ids uuid[])
returns table (id uuid, path text, mime_type text, size_bytes integer)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_done integer; v_total bigint;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 40 then raise exception 'UPLOAD_NOT_AVAILABLE' using errcode = 'P0001'; end if;
  return query
    update public.upload_tickets u set used_at = now()
     where u.id = any (p_ids) and u.user_id = v_user and u.used_at is null and u.created_at > now() - interval '12 hours'
    returning u.id, u.user_id::text || '/' || u.id::text, u.mime_type, u.size_bytes;
  get diagnostics v_done = row_count;
  if v_done <> cardinality(p_ids) then raise exception 'UPLOAD_NOT_AVAILABLE' using errcode = 'P0001'; end if;
  select sum(u.size_bytes) into v_total from public.upload_tickets u where u.id = any (p_ids);
  if v_total > 31457280 then raise exception 'UPLOAD_TOTAL' using errcode = 'P0001'; end if;
end $$;

/* A ação recusou o formulário antes de guardar o arquivo: a referência volta a valer. Só o servidor chama. */
create or replace function public.release_uploads(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.upload_tickets set used_at = null where id = any (p_ids);
$$;

/* Sobras da passagem com mais de 24 horas, para a tarefa diária apagar pelo Storage. */
create or replace function public.upload_inbox_stale(p_limit integer default 500)
returns table (path text)
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where o.bucket_id = 'upload-inbox' and o.created_at < now() - interval '24 hours'
   order by o.created_at limit least(greatest(p_limit, 1), 1000);
$$;

-- Exclusão de conta: o que ainda estiver na passagem sai na próxima limpeza, sem esperar 24 horas.
do $$
declare v_def text := pg_get_functiondef('public.anonymize_user(uuid,uuid,uuid,text)'::regprocedure);
  v_old constant text := '  delete from public.push_subscriptions where user_id = p_user;';
begin
  if position('upload_tickets' in v_def) > 0 then return; end if;
  if position(v_old in v_def) = 0 then raise exception 'anonymize_user mudou: revise o ajuste'; end if;
  execute replace(v_def, v_old, v_old || '
  insert into public.storage_deletions(bucket, path) select o.bucket_id, o.name from storage.objects o
   where o.bucket_id = ''upload-inbox'' and starts_with(o.name, p_user::text || ''/'');
  delete from public.upload_tickets where user_id = p_user;');
end $$;
-- A fila só apaga o que ninguém cita, e bucket desconhecido conta como citado.
do $$
declare v_def text := pg_get_functiondef('public.storage_path_in_use(text,text)'::regprocedure);
begin
  if position('upload-inbox' in v_def) > 0 then return; end if;
  if position('    else true end;' in v_def) = 0 then raise exception 'storage_path_in_use mudou: revise o ajuste'; end if;
  execute replace(v_def, '    else true end;', '    when ''upload-inbox'' then false
    else true end;');
end $$;

-- ---------- Anúncio: o resumo do histórico conta que a km foi corrigida -------
-- Como no histórico compartilhado: datas e números, sem o motivo (texto livre do dono).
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
    'largest_gap_days', coalesce(greatest(max(performed_at - prev_date), public.br_today() - max(performed_at)), 0),
    'km_issues', count(*) filter (where km < prev_max_km),
    'km_corrections', coalesce((select jsonb_agg(jsonb_build_object('corrected_at', o.read_at, 'from_km', o.previous_km, 'to_km', o.km) order by o.id)
      from public.vehicle_odometer_readings o where o.vehicle_id = l.vehicle_id and o.is_correction), '[]'::jsonb)) into v_out from r;
  return v_out;
end $$;
-- O texto da autorização passou a citar as correções: versão nova do consentimento.
create or replace function public.tg_listing_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.show_maintenance_history is distinct from (case when tg_op = 'UPDATE' then old.show_maintenance_history else false end) then
    insert into public.consents(user_id, kind, version, granted)
    values (auth.uid(), 'share_history_in_listing', 'anuncio-2', new.show_maintenance_history);
  end if;
  return new;
end $$;

-- ---------- Quem pode chamar cada função --------------------------------------
revoke execute on function public.request_uploads(jsonb), public.take_uploads(uuid[]), public.release_uploads(uuid[]), public.upload_inbox_stale(integer) from public, anon, authenticated;
grant execute on function public.request_uploads(jsonb), public.take_uploads(uuid[]) to authenticated;
grant execute on function public.request_uploads(jsonb), public.take_uploads(uuid[]), public.release_uploads(uuid[]), public.upload_inbox_stale(integer) to service_role;
