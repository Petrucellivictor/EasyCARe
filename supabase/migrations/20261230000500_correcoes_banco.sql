-- =====================================================================
-- EasyCARe — Correções da auditoria de segurança (banco)
-- Pode ser aplicada do zero ou por cima de um banco que já tenha a 0600.
-- is_org_member, is_workshop_member, is_platform_staff e workshop_has_grant
-- pertencem à 0600 e não são alteradas aqui.
-- =====================================================================

-- ############ CRÍTICO ############

-- ---------- C1. Vínculo com pessoas só por convite aceito -------------------
-- Quem administra muda só o papel (ou a situação); a entrada passa por accept_*.
drop policy if exists members_insert on public.organization_members;
revoke insert, update on public.organization_members from anon, authenticated;
grant update (role) on public.organization_members to authenticated;
revoke update on public.organization_invitations from anon, authenticated;

drop policy if exists ws_employees_manage on public.workshop_employees;
drop policy if exists ws_employees_update on public.workshop_employees;
drop policy if exists ws_employees_delete on public.workshop_employees;
create policy ws_employees_update on public.workshop_employees for update to authenticated
  using (public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[]))
  with check (public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[]));
create policy ws_employees_delete on public.workshop_employees for delete to authenticated
  using (role <> 'owner' and (user_id = auth.uid() or public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[])));
revoke insert, update on public.workshop_employees from anon, authenticated;
grant update (role, is_active) on public.workshop_employees to authenticated;

create table if not exists public.workshop_invitations (
  id          uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  email       text not null,
  role        public.workshop_role not null check (role <> 'owner'),
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by  uuid not null references public.profiles(id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists uq_ws_invite_pending on public.workshop_invitations(workshop_id, email) where accepted_at is null;
create index if not exists idx_ws_invites_inviter on public.workshop_invitations(invited_by);
alter table public.workshop_invitations enable row level security;
revoke all on public.workshop_invitations from anon, authenticated;
-- O hash do token não é legível: só quem recebeu o link consegue aceitar.
grant select (id, workshop_id, email, role, invited_by, expires_at, accepted_at, created_at), delete on public.workshop_invitations to authenticated;
drop policy if exists ws_invites_select on public.workshop_invitations;
create policy ws_invites_select on public.workshop_invitations for select to authenticated
  using (public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[]));
drop policy if exists ws_invites_delete on public.workshop_invitations;
create policy ws_invites_delete on public.workshop_invitations for delete to authenticated
  using (accepted_at is null and public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[]));
drop trigger if exists trg_ws_invite_normalize on public.workshop_invitations;
create trigger trg_ws_invite_normalize before insert on public.workshop_invitations
  for each row execute function public.tg_invitation_normalize();

drop function if exists public.add_workshop_employee(uuid, text, public.workshop_role);
create or replace function public.invite_workshop_employee(p_ws uuid, p_email text, p_role public.workshop_role, p_token_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text := lower(trim(p_email));
begin
  if not public.is_workshop_member(p_ws, array['owner']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_role = 'owner' then raise exception 'INVALID_ROLE'; end if;
  perform 1 from public.workshops where id = p_ws for update;
  -- a resposta é a mesma para e-mail com ou sem conta: o convite não revela quem usa o EasyCARe
  if exists (select 1 from public.workshop_employees e join auth.users u on u.id = e.user_id
              where e.workshop_id = p_ws and e.is_active and lower(u.email) = v_email) then
    raise exception 'ALREADY_MEMBER';
  end if;
  delete from public.workshop_invitations where workshop_id = p_ws and email = v_email and accepted_at is null and expires_at <= now();
  if (select count(*) from public.workshop_invitations where workshop_id = p_ws and accepted_at is null) >= 20 then
    raise exception 'INVITE_LIMIT';
  end if;
  insert into public.workshop_invitations(workshop_id, email, role, token_hash, invited_by)
  values (p_ws, v_email, p_role, p_token_hash, auth.uid()) returning id into v_id;
  perform public.write_audit('workshop_invite.created', 'workshops', p_ws::text, null, jsonb_build_object('invite', v_id, 'role', p_role));
  return v_id;
end $$;

create or replace function public.workshop_invitation_preview(p_token_hash text)
returns table(workshop_name text, role public.workshop_role, email text, expires_at timestamptz, accepted boolean, inviter_name text)
language sql stable security definer set search_path = '' as $$
  select w.name, i.role, i.email, i.expires_at, i.accepted_at is not null, p.full_name
    from public.workshop_invitations i
    join public.workshops w on w.id = i.workshop_id
    left join public.profiles p on p.id = i.invited_by
   where i.token_hash = p_token_hash;
$$;

create or replace function public.accept_workshop_invitation(p_token_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_inv public.workshop_invitations; v_email text;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into v_inv from public.workshop_invitations where token_hash = p_token_hash for update;
  if not found then raise exception 'INVITE_NOT_FOUND'; end if;
  if v_inv.accepted_at is not null then raise exception 'INVITE_USED'; end if;
  if v_inv.expires_at < now() then raise exception 'INVITE_EXPIRED'; end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from v_inv.email then raise exception 'INVITE_EMAIL_MISMATCH'; end if;
  update public.workshop_invitations set accepted_at = now() where id = v_inv.id;
  insert into public.workshop_employees(workshop_id, user_id, role) values (v_inv.workshop_id, auth.uid(), v_inv.role)
  on conflict (workshop_id, user_id) do update set role = excluded.role, is_active = true
    where public.workshop_employees.role <> 'owner';
  perform public.write_audit('workshop_invite.accepted', 'workshops', v_inv.workshop_id::text, null, jsonb_build_object('invite', v_inv.id, 'role', v_inv.role));
  return v_inv.workshop_id;
end $$;

-- Visitante não lê quem criou a oficina nem quem avaliou.
revoke select on public.workshops, public.reviews from anon;
grant select (id, name, phone, street, number, district, city, state, postal_code, latitude, longitude, description,
              specialties, vehicle_types, opening_hours, certifications, status, is_demo, bays, created_at) on public.workshops to anon;
grant select (id, workshop_id, rating, comment, is_hidden, created_at) on public.reviews to anon;

-- ############ ALTOS ############

-- ---------- A1/B5. Decisão do orçamento sobre o valor que o cliente viu -----
alter table public.quote_approvals
  add column if not exists items jsonb,
  add column if not exists discount_cents int,
  add column if not exists total_cents bigint;
comment on column public.quote_approvals.items is 'Itens apresentados na decisão, com quantidade, preço e se foram aprovados.';
comment on column public.quote_approvals.total_cents is 'Total apresentado ao cliente: itens pendentes e já aprovados, menos o desconto.';

-- p_expected_total_cents: itens pendentes + já aprovados - desconto, como na tela.
drop function if exists public.decide_quote(uuid, uuid[], public.quote_decision, text);
create or replace function public.decide_quote(p_so uuid, p_approved uuid[], p_decision public.quote_decision, p_expected_total_cents bigint, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_pending uuid[]; v_ok uuid[]; v_decision public.quote_decision; v_total bigint; v_items jsonb;
begin
  select * into v_so from public.service_orders where id = p_so;
  if not found or not public.is_org_member(public.vehicle_org(v_so.vehicle_id), array['owner','admin','manager']::public.org_role[]) then
    raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501';
  end if;
  -- trava a OS (desconto) e os itens (preço) antes de comparar com o que o cliente viu
  select * into v_so from public.service_orders where id = p_so for update;
  if v_so.status in ('delivered','canceled') then raise exception 'SO_CLOSED'; end if;
  perform 1 from public.service_order_items where service_order_id = p_so for update;
  select coalesce(array_agg(id), '{}') into v_pending from public.service_order_items
   where service_order_id = p_so and approval_status = 'pending';
  if cardinality(v_pending) = 0 then raise exception 'SO_NO_PENDING_ITEMS'; end if;

  if p_decision = 'clarification_requested' then
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    v_ok := '{}'; v_decision := p_decision;
  elsif p_decision = 'rejected' then
    v_ok := '{}'; v_decision := 'rejected';
  else
    v_ok := array(select unnest(v_pending) intersect select unnest(coalesce(p_approved, '{}')));
    v_decision := case when cardinality(v_ok) = 0 then 'rejected'
                       when cardinality(v_ok) = cardinality(v_pending) then 'approved_all'
                       else 'approved_partial' end;
  end if;

  select greatest(coalesce(sum(round(quantity * unit_price_cents)), 0) - v_so.discount_cents, 0)::bigint,
         jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'description', description, 'quantity', quantity, 'unit_price_cents', unit_price_cents,
           'total_cents', round(quantity * unit_price_cents), 'approved', approval_status = 'approved' or id = any (v_ok)) order by created_at, id)
    into v_total, v_items
    from public.service_order_items where service_order_id = p_so and approval_status <> 'rejected';
  if p_decision <> 'clarification_requested' and p_expected_total_cents is distinct from v_total then
    raise exception 'QUOTE_CHANGED: o orçamento mudou depois que foi aberto' using errcode = 'P0001';
  end if;

  if p_decision <> 'clarification_requested' then
    update public.service_order_items
       set approval_status = case when id = any (v_ok) then 'approved'::public.item_approval_status else 'rejected'::public.item_approval_status end
     where id = any (v_pending);
  end if;
  insert into public.quote_approvals(service_order_id, decision, item_ids, note, decided_by, items, discount_cents, total_cents)
  values (p_so, v_decision, v_ok, nullif(trim(p_note), ''), auth.uid(), v_items, v_so.discount_cents, v_total);
end $$;

-- ---------- A2. Item de checklist confirmado não sai nem muda de checklist --
create or replace function public.tg_checklist_item_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.checklist_id is distinct from old.checklist_id then raise exception 'CHECKLIST_LOCKED'; end if;
  if tg_op <> 'INSERT' and exists (select 1 from public.checklists where id = old.checklist_id and customer_confirmed_at is not null) then
    raise exception 'CHECKLIST_LOCKED';
  end if;
  if tg_op <> 'DELETE' and exists (select 1 from public.checklists where id = new.checklist_id and customer_confirmed_at is not null) then
    raise exception 'CHECKLIST_LOCKED';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- ---------- A3. Quilometragem com teto, plausibilidade e correção auditada --
alter table public.vehicle_odometer_readings
  add column if not exists is_correction boolean not null default false,
  add column if not exists previous_km int;

-- Salto aceito numa leitura: 5.000 km de folga mais 130 km por hora desde a última.
-- Acima disso o dono usa correct_odometer, com motivo.
create or replace function public.km_plausible(p_current int, p_since timestamptz, p_new int) returns boolean
language sql stable set search_path = '' as $$
  select p_new - p_current <= 5000 + greatest(extract(epoch from (now() - p_since)) / 3600.0, 0) * 130;
$$;

create or replace function public.last_km_correction(p_vehicle uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(max(id), 0) from public.vehicle_odometer_readings where vehicle_id = p_vehicle and is_correction;
$$;

-- Antes do RLS: só o que não depende do veículo, para não revelar dados de terceiros.
create or replace function public.tg_odometer_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;
  if new.read_at > now() + interval '5 minutes' then raise exception 'READING_IN_FUTURE'; end if;
  new.read_at := least(new.read_at, now());
  if coalesce(current_setting('easycare.odometer_correction', true), '') <> 'on' then
    new.is_correction := false; new.previous_km := null;
  end if;
  if auth.uid() is not null then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists trg_odometer_rules on public.vehicle_odometer_readings;
create trigger trg_odometer_rules before insert on public.vehicle_odometer_readings
  for each row execute function public.tg_odometer_rules();

create or replace function public.tg_apply_odometer_reading() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_current int; v_updated timestamptz;
begin
  select current_km, current_km_updated_at into v_current, v_updated from public.vehicles where id = new.vehicle_id for update;
  if not new.is_correction then
    if new.km < v_current and new.read_at >= v_updated then
      raise exception 'KM_DECREASE: a nova leitura (% km) é menor que a atual (% km)', new.km, v_current using errcode = 'P0001';
    end if;
    if not public.km_plausible(v_current, v_updated, new.km) then
      raise exception 'KM_IMPLAUSIBLE: de % km para % km', v_current, new.km using errcode = 'P0001';
    end if;
  end if;
  if new.km >= v_current or new.is_correction then
    perform set_config('easycare.odometer_write', 'on', true);
    update public.vehicles set current_km = new.km, current_km_updated_at = greatest(new.read_at, v_updated)
     where id = new.vehicle_id;
    perform set_config('easycare.odometer_write', 'off', true);
  end if;
  return new;
end $$;

create or replace function public.tg_guard_vehicle_km() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.current_km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;
    new.current_km_updated_at := least(coalesce(new.current_km_updated_at, now()), now());
    return new;
  end if;
  if (new.current_km is distinct from old.current_km or new.current_km_updated_at is distinct from old.current_km_updated_at)
     and coalesce(current_setting('easycare.odometer_write', true), '') <> 'on' then
    raise exception 'KM_DIRECT_UPDATE_FORBIDDEN: registre uma leitura de quilometragem' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_vehicle_km on public.vehicles;
create trigger trg_guard_vehicle_km before insert or update of current_km, current_km_updated_at on public.vehicles
  for each row execute function public.tg_guard_vehicle_km();

create or replace function public.correct_odometer(p_vehicle uuid, p_km int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.vehicles; v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.can_manage_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v from public.vehicles where id = p_vehicle for update;
  if v.archived_at is not null then raise exception 'VEHICLE_ARCHIVED'; end if;
  if char_length(v_reason) < 5 then raise exception 'REASON_REQUIRED'; end if;
  if p_km is null or p_km < 0 then raise exception 'KM_INVALID'; end if;
  if p_km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;
  if p_km = v.current_km then raise exception 'KM_UNCHANGED'; end if;
  -- baixar a km de um carro à venda enganaria o comprador
  if exists (select 1 from public.vehicle_listings l where l.vehicle_id = v.id and l.status in ('pending_verification','published','paused')) then
    raise exception 'LISTING_KM_LOCKED';
  end if;
  perform set_config('easycare.odometer_correction', 'on', true);
  insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note, is_correction, previous_km)
  values (v.id, p_km, now(), 'manual', auth.uid(), left('Correção: ' || v_reason, 500), true, v.current_km);
  perform set_config('easycare.odometer_correction', 'off', true);
  update public.telemetry_sources set pending_km = 0 where vehicle_id = v.id;
  perform public.write_audit('vehicle.km_corrected', 'vehicles', v.id::text, v.org_id,
    jsonb_build_object('from_km', v.current_km, 'to_km', p_km, 'reason', left(v_reason, 500)));
end $$;

-- Km rodados da frota: a base passa a ser a última correção, quando houver.
do $$
declare v_def text := pg_get_functiondef('public.fleet_rows(uuid)'::regprocedure);
  v_old constant text := 'where r.read_at >= now() - interval ''365 days'' order by';
begin
  if v_def like '%last_km_correction%' then return; end if;
  if position(v_old in v_def) = 0 then raise exception 'fleet_rows mudou: revise a base de km'; end if;
  execute replace(v_def, v_old, 'where r.read_at >= now() - interval ''365 days'' and r.id >= public.last_km_correction(r.vehicle_id) order by');
end $$;

-- B6: datas de negócio no fuso de Brasília (current_date é UTC no servidor).
create or replace function public.record_maintenance(p_vehicle uuid, p_title text, p_performed_at date, p_km integer, p_performer public.performer_type, p_catalog_ids uuid[],
  p_provider_name text default null, p_labor_cents integer default 0, p_parts_cents integer default 0, p_description text default null, p_notes text default null, p_parts jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_id uuid;
  v_part jsonb;
begin
  if not public.can_log_vehicle(p_vehicle) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select org_id into v_org from public.vehicles where id = p_vehicle and archived_at is null;
  if v_org is null then raise exception 'VEHICLE_NOT_FOUND'; end if;
  if p_performed_at > public.br_today() then raise exception 'FUTURE_DATE'; end if;
  if p_km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;

  insert into public.maintenance_records(vehicle_id, org_id, title, performed_at, km, performer_type,
      provider_name, labor_cost_cents, parts_cost_cents, description, notes, created_by)
  values (p_vehicle, v_org, p_title, p_performed_at, p_km, p_performer,
      p_provider_name, coalesce(p_labor_cents,0), coalesce(p_parts_cents,0), p_description, p_notes, auth.uid())
  returning id into v_id;

  insert into public.maintenance_record_items(record_id, catalog_id)
  select v_id, c from unnest(coalesce(p_catalog_ids, '{}')) as c
  on conflict do nothing;

  for v_part in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) loop
    insert into public.maintenance_record_parts(record_id, name, brand, reference, quantity, unit_price_cents, warranty_months, warranty_until)
    values (v_id, v_part->>'name', v_part->>'brand', v_part->>'reference',
            coalesce((v_part->>'quantity')::numeric, 1), (v_part->>'unit_price_cents')::int,
            (v_part->>'warranty_months')::int,
            case when (v_part->>'warranty_months') is not null
                 then (p_performed_at + make_interval(months => (v_part->>'warranty_months')::int))::date end);
  end loop;

  -- serviço mais recente que a leitura atual atualiza a quilometragem (com teto e plausibilidade no gatilho)
  if p_km > (select current_km from public.vehicles where id = p_vehicle) then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (p_vehicle, p_km, least(now(), (p_performed_at + time '12:00') at time zone 'America/Sao_Paulo'), 'maintenance', auth.uid(), 'Registrado com manutenção');
  end if;
  return v_id;
end $$;

create or replace function public.deliver_service_order(p_so uuid, p_exit_km integer, p_catalog_ids uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_org uuid; v_ws_name text; v_labor int; v_parts int; v_record uuid; v_title text; v_km int; v_km_at timestamptz; v_disc_labor int;
begin
  select * into v_so from public.service_orders where id = p_so for update;
  if not found or not public.is_workshop_member(v_so.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_so.status not in ('completed','ready_for_pickup') then raise exception 'SO_NOT_FINISHED'; end if;
  select org_id, current_km, current_km_updated_at into v_org, v_km, v_km_at from public.vehicles where id = v_so.vehicle_id for update;
  if p_exit_km is null or p_exit_km < coalesce(v_so.entry_km, 0) then raise exception 'KM_DECREASE'; end if;
  if p_exit_km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;
  if not public.km_plausible(v_km, v_km_at, p_exit_km) then raise exception 'KM_IMPLAUSIBLE_WORKSHOP'; end if;
  select name into v_ws_name from public.workshops where id = v_so.workshop_id;

  select coalesce(sum(round(quantity * unit_price_cents)) filter (where kind = 'labor'), 0)::int,
         coalesce(sum(round(quantity * unit_price_cents)) filter (where kind = 'part'), 0)::int
    into v_labor, v_parts
    from public.service_order_items where service_order_id = p_so and approval_status = 'approved';
  -- desconto abate primeiro da mão de obra, depois das peças
  v_disc_labor := least(v_labor, v_so.discount_cents);
  v_labor := v_labor - v_disc_labor;
  v_parts := v_parts - least(v_parts, v_so.discount_cents - v_disc_labor);

  select string_agg(description, ', ' order by created_at) into v_title
    from (select description, created_at from public.service_order_items
          where service_order_id = p_so and approval_status = 'approved' and kind = 'labor' limit 4) t;
  v_title := left(coalesce(v_title, 'Serviço na oficina') || ' (OS ' || v_so.number || ')', 160);

  insert into public.maintenance_records(vehicle_id, org_id, title, performed_at, km, performer_type, workshop_id, service_order_id,
      provider_name, labor_cost_cents, parts_cost_cents, description, created_by)
  values (v_so.vehicle_id, v_org, v_title, public.br_today(), p_exit_km, 'workshop', v_so.workshop_id, p_so,
      v_ws_name, v_labor, v_parts, v_so.diagnosis, auth.uid())
  returning id into v_record;

  insert into public.maintenance_record_items(record_id, catalog_id)
  select v_record, c from (
    select catalog_id as c from public.service_order_items where service_order_id = p_so and approval_status = 'approved' and catalog_id is not null
    union select unnest(coalesce(p_catalog_ids, '{}'))) s
  on conflict do nothing;

  insert into public.maintenance_record_parts(record_id, name, brand, reference, quantity, unit_price_cents)
  select v_record, description, part_brand, part_reference, quantity, unit_price_cents
    from public.service_order_items where service_order_id = p_so and approval_status = 'approved' and kind = 'part';

  if p_exit_km > v_km then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (v_so.vehicle_id, p_exit_km, now(), 'workshop_checkout', auth.uid(), 'Saída da oficina ' || v_ws_name);
  end if;

  perform set_config('easycare.so_deliver', 'on', true);
  update public.service_orders set status = 'delivered' where id = p_so;
  perform set_config('easycare.so_deliver', 'off', true);
  return v_record;
end $$;

-- A km de entrada também passa pelo limite: ela fica congelada na OS (M5).
create or replace function public.open_service_order(p_ws uuid, p_vehicle uuid, p_appointment uuid, p_entry_km integer, p_requested text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_owner uuid; v_customer uuid; v_id uuid; v_name text; v_phone text; v_email text; v_km int; v_km_at timestamptz;
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not exists (select 1 from public.workshops where id = p_ws and status = 'approved') then raise exception 'WORKSHOP_NOT_AVAILABLE'; end if;
  if not exists (select 1 from public.vehicle_access_grants g where g.vehicle_id = p_vehicle and g.workshop_id = p_ws
                 and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())) then
    raise exception 'NO_VEHICLE_GRANT' using errcode = '42501';
  end if;
  if p_appointment is not null and not exists (select 1 from public.appointments a where a.id = p_appointment
       and a.workshop_id = p_ws and a.vehicle_id = p_vehicle and a.status in ('confirmed','completed')) then
    raise exception 'APPOINTMENT_MISMATCH';
  end if;
  select org_id, current_km, current_km_updated_at into v_org, v_km, v_km_at from public.vehicles where id = p_vehicle;
  if p_entry_km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;
  if p_entry_km is not null and not public.km_plausible(v_km, v_km_at, p_entry_km) then raise exception 'KM_IMPLAUSIBLE_WORKSHOP'; end if;
  select coalesce(a.requested_by, o.owner_id), a.contact_name, a.contact_phone
    into v_owner, v_name, v_phone
    from public.organizations o left join public.appointments a on a.id = p_appointment
   where o.id = v_org;
  select coalesce(v_name, p.full_name, 'Cliente'), coalesce(v_phone, p.phone), u.email
    into v_name, v_phone, v_email
    from public.profiles p join auth.users u on u.id = p.id where p.id = v_owner;

  select id into v_customer from public.workshop_customers where workshop_id = p_ws and user_id = v_owner;
  if v_customer is null then
    insert into public.workshop_customers(workshop_id, user_id, name, phone, email)
    values (p_ws, v_owner, v_name, v_phone, v_email) returning id into v_customer;
  end if;

  insert into public.service_orders(workshop_id, vehicle_id, customer_id, appointment_id, entry_km, requested_services, status, created_by)
  values (p_ws, p_vehicle, v_customer, p_appointment, p_entry_km, nullif(trim(p_requested),''), 'received', auth.uid())
  returning id into v_id;

  if p_appointment is not null then
    update public.appointments set status = 'completed' where id = p_appointment and status = 'confirmed';
  end if;
  return v_id;
end $$;

-- ---------- A4. Dono e marcações da conta não são editáveis -----------------
revoke insert, update, delete on public.organizations from anon, authenticated;
grant update (name, tax_id) on public.organizations to authenticated;

-- ---------- A5. Veículo é arquivado, nunca apagado --------------------------
drop policy if exists vehicles_delete on public.vehicles;
revoke delete on public.vehicles from anon, authenticated;

-- ---------- A6. Anular manutenção -------------------------------------------
-- total_cost_cents é gerada: num gatilho BEFORE ela ainda está nula em NEW. As
-- duas parcelas que a formam continuam comparadas.
create or replace function public.tg_records_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.voided_at is not null then
    raise exception 'RECORD_ALREADY_VOIDED' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - array['voided_at','voided_by','void_reason','total_cost_cents']) is distinct from
     (to_jsonb(old) - array['voided_at','voided_by','void_reason','total_cost_cents']) then
    raise exception 'RECORD_IMMUTABLE: registros não podem ser alterados; anule e registre novamente' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ############ MÉDIOS ############

-- ---------- M1/M10. Agendamento ----------------------------------------------
-- A oficina confirma só o horário pedido; outro horário vira proposta. No lado
-- do cliente, quem só tem leitura não cancela nem aceita.
create or replace function public.tg_appointment_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ws boolean; v_org boolean; v_ok boolean := false; v_shop public.workshops; v_start timestamptz;
begin
  if tg_op = 'INSERT' then
    select * into v_shop from public.workshops where id = new.workshop_id and status = 'approved';
    if not found then raise exception 'WORKSHOP_NOT_AVAILABLE'; end if;
    if new.requested_start <= now() then raise exception 'APPOINTMENT_IN_PAST'; end if;
    if exists (select 1 from unnest(new.service_ids) i
               where not exists (select 1 from public.workshop_services s where s.id = i and s.workshop_id = new.workshop_id and s.is_active)) then
      raise exception 'SERVICE_INVALID';
    end if;
    new.status := 'requested'; new.confirmed_start := null; new.response_note := null;
    new.duration_minutes := public.workshop_services_duration(new.workshop_id, new.service_ids);
    if public.has_opening_hours(v_shop.opening_hours) and not exists (
      select 1 from public.workshop_slots(new.workshop_id, (new.requested_start at time zone 'America/Sao_Paulo')::date, 1, new.service_ids) s
       where s.starts_at = new.requested_start) then
      raise exception 'SLOT_UNAVAILABLE';
    end if;
    return new;
  end if;

  if new.vehicle_id <> old.vehicle_id or new.org_id <> old.org_id or new.workshop_id <> old.workshop_id
     or new.requested_by <> old.requested_by or new.requested_start <> old.requested_start
     or new.duration_minutes <> old.duration_minutes or new.service_ids <> old.service_ids then
    raise exception 'APPOINTMENT_IMMUTABLE';
  end if;
  if auth.uid() is not null and (new.description is distinct from old.description or new.catalog_ids <> old.catalog_ids
     or new.contact_name is distinct from old.contact_name or new.contact_phone is distinct from old.contact_phone
     or (new.response_note is distinct from old.response_note and not public.is_workshop_member(new.workshop_id))) then
    raise exception 'APPOINTMENT_IMMUTABLE';
  end if;
  if new.status = old.status then
    if new.confirmed_start is distinct from old.confirmed_start then raise exception 'APPOINTMENT_INVALID_TRANSITION'; end if;
    return new;
  end if;
  if auth.uid() is null then return new; end if; -- service role / tarefas internas

  v_ws  := public.is_workshop_member(new.workshop_id);
  v_org := public.is_org_member(new.org_id, array['owner','admin','manager','driver']::public.org_role[]);

  -- oficina
  if v_ws and (
       (old.status = 'requested' and new.status in ('confirmed','declined','reschedule_proposed'))
    or (old.status = 'confirmed' and new.status in ('completed','no_show','canceled'))
  ) then v_ok := true; end if;
  -- cliente
  if v_org and (
       (old.status in ('requested','reschedule_proposed','confirmed') and new.status = 'canceled')
    or (old.status = 'reschedule_proposed' and new.status = 'confirmed')
  ) then v_ok := true; end if;
  if not v_ok then raise exception 'APPOINTMENT_INVALID_TRANSITION' using errcode = '42501'; end if;

  if new.status = 'reschedule_proposed' then
    if new.confirmed_start is null or new.confirmed_start <= now() then raise exception 'APPOINTMENT_PROPOSAL_REQUIRED'; end if;
  elsif new.status = 'confirmed' and old.status = 'requested' then
    if new.confirmed_start is not null and new.confirmed_start <> old.requested_start then raise exception 'APPOINTMENT_TIME_CHANGED'; end if;
    new.confirmed_start := old.requested_start;
  elsif new.status = 'confirmed' and old.status = 'reschedule_proposed' then
    new.confirmed_start := old.confirmed_start;   -- cliente aceita exatamente o horário proposto
  elsif new.confirmed_start is distinct from old.confirmed_start then
    raise exception 'APPOINTMENT_INVALID_TRANSITION';
  end if;

  -- Capacidade: vale para oficina com horário configurado. A linha da oficina é
  -- travada para duas confirmações simultâneas não ocuparem a mesma vaga.
  if new.status in ('confirmed','reschedule_proposed') then
    select * into v_shop from public.workshops where id = new.workshop_id for update;
    v_start := new.confirmed_start;
    if public.has_opening_hours(v_shop.opening_hours)
       and public.workshop_busy(new.workshop_id, v_start, v_start + make_interval(mins => new.duration_minutes), new.id) >= v_shop.bays then
      raise exception 'SLOT_FULL';
    end if;
  end if;
  return new;
end $$;

-- ---------- M2. Retenção: verificações recusadas e arquivos sem registro ----
create or replace function public.verifications_to_purge(p_limit int default 200)
returns table(id uuid, document_path text) language sql stable security definer set search_path = '' as $$
  select v.id, v.document_path
    from public.listing_verifications v join public.vehicle_listings l on l.id = v.listing_id
   where v.purged_at is null
     and ((l.status in ('sold','removed') and coalesce(l.sold_at, l.removed_at) < now() - interval '90 days')
       or (v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'))
   order by v.created_at limit least(greatest(p_limit, 1), 1000);
$$;

-- O Storage não aceita exclusão por SQL: o gatilho anota o arquivo e a tarefa
-- diária apaga pela API.
create table if not exists public.storage_deletions (
  id         bigint generated always as identity primary key,
  bucket     text not null,
  path       text not null,
  created_at timestamptz not null default now()
);
alter table public.storage_deletions enable row level security;
revoke all on public.storage_deletions from anon, authenticated;

-- Argumentos do gatilho: bucket e coluna com o caminho.
create or replace function public.tg_queue_file_removal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old text := to_jsonb(old) ->> tg_argv[1];
begin
  if coalesce(v_old, '') <> '' and (tg_op = 'DELETE' or v_old is distinct from (to_jsonb(new) ->> tg_argv[1])) then
    insert into public.storage_deletions(bucket, path) values (tg_argv[0], v_old);
  end if;
  return null;
end $$;
do $$
declare r record;
begin
  for r in select * from (values
    ('vehicle_documents', 'vehicle-files', 'storage_path'), ('maintenance_attachments', 'vehicle-files', 'storage_path'),
    ('listing_photos', 'listing-photos', 'storage_path'), ('listing_verifications', 'listing-verification', 'document_path'),
    ('workshop_photos', 'workshop-files', 'path'), ('appointment_photos', 'workshop-files', 'path'),
    ('checklist_photos', 'workshop-files', 'path'), ('checklist_items', 'workshop-files', 'photo_path'),
    ('checklists', 'workshop-files', 'signature_path'), ('warranty_files', 'workshop-files', 'path'),
    ('chat_messages', 'workshop-files', 'attachment_path')) as t(tbl, bucket, col)
  loop
    execute format('drop trigger if exists trg_queue_file_removal on public.%I', r.tbl);
    execute format('create trigger trg_queue_file_removal after delete or update of %I on public.%I for each row execute function public.tg_queue_file_removal(%L, %L)', r.col, r.tbl, r.bucket, r.col);
  end loop;
end $$;

-- Arquivo ainda citado por algum registro não é apagado (ex.: item de checklist regravado com a mesma foto).
create or replace function public.storage_path_in_use(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_bucket
    when 'vehicle-files' then exists (select 1 from public.vehicle_documents where storage_path = p_path)
                           or exists (select 1 from public.maintenance_attachments where storage_path = p_path)
    when 'listing-photos' then exists (select 1 from public.listing_photos where storage_path = p_path)
    when 'listing-verification' then exists (select 1 from public.listing_verifications where document_path = p_path)
    when 'workshop-files' then exists (select 1 from public.workshop_photos where path = p_path)
                           or exists (select 1 from public.appointment_photos where path = p_path)
                           or exists (select 1 from public.checklist_photos where path = p_path)
                           or exists (select 1 from public.checklist_items where photo_path = p_path)
                           or exists (select 1 from public.checklists where signature_path = p_path)
                           or exists (select 1 from public.warranty_files where path = p_path)
                           or exists (select 1 from public.warranties where invoice_path = p_path)
                           or exists (select 1 from public.chat_messages where attachment_path = p_path)
    else true end;
$$;

-- Espera uma hora para não concorrer com uma edição em andamento.
create or replace function public.storage_deletions_due(p_limit int default 500)
returns table(id bigint, bucket text, path text) language plpgsql security definer set search_path = '' as $$
begin
  delete from public.storage_deletions d where d.created_at < now() - interval '1 hour' and public.storage_path_in_use(d.bucket, d.path);
  return query select d.id, d.bucket, d.path from public.storage_deletions d
    where d.created_at < now() - interval '1 hour' order by d.id limit least(greatest(p_limit, 1), 1000);
end $$;

-- ---------- M4. Selo do anúncio ----------------------------------------------
-- Título novo ou foto nova em anúncio aprovado: perde o selo, sai do ar e volta
-- para a fila da equipe com os mesmos documentos.
create or replace function public.reopen_listing_verification(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.listing_verifications set status = 'pending', reviewed_by = null, reviewed_at = null, review_notes = null
   where id = (select v.id from public.listing_verifications v where v.listing_id = p_listing and v.status = 'approved' and v.purged_at is null
                order by v.reviewed_at desc nulls last limit 1);
  if not found then raise exception 'VERIFICATION_REQUIRED' using errcode = 'P0001'; end if;
end $$;

create or replace function public.tg_listing_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_review boolean := coalesce(current_setting('easycare.listing_review', true), '') = 'on';
  v_approved boolean;
  v_archived timestamptz;
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('easycare.anonymize', true), '') = 'on' then return new; end if;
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

  if old.is_verified and new.is_verified and new.title is distinct from old.title and new.status in ('published','paused') then
    perform public.reopen_listing_verification(new.id);
    new.is_verified := false; new.verified_at := null; new.status := 'pending_verification';
    return new;
  end if;
  if new.status = old.status then return new; end if;

  v_approved := new.is_demo or (new.is_verified and exists (
    select 1 from public.listing_verifications v where v.listing_id = new.id and v.status = 'approved'));

  if new.status = 'pending_verification' and (old.status = 'draft' or (old.status in ('published','paused') and v_review)) then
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

create or replace function public.tg_listing_photo_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status public.listing_status; v_verified boolean; v_count int; v_max int;
begin
  if tg_op = 'DELETE' and coalesce(current_setting('easycare.anonymize', true), '') = 'on' then return old; end if;
  -- trava o anúncio para que envios simultâneos não passem do limite
  select status, is_verified into v_status, v_verified from public.vehicle_listings
   where id = coalesce(new.listing_id, old.listing_id) for update;
  if tg_op = 'DELETE' then
    if v_status in ('sold','removed') then raise exception 'LISTING_CLOSED' using errcode = 'P0001'; end if;
    return old; -- v_status nulo: exclusão em cascata
  end if;
  if v_status in ('sold','removed') then raise exception 'LISTING_CLOSED' using errcode = 'P0001'; end if;
  select count(*), coalesce(max(position), 0) into v_count, v_max from public.listing_photos where listing_id = new.listing_id;
  if v_count >= 12 then raise exception 'LISTING_PHOTO_LIMIT' using errcode = 'P0001'; end if;
  if split_part(new.storage_path, '/', 1) <> new.listing_id::text or new.storage_path ~ '\.\.|//' or split_part(new.storage_path, '/', 2) = ''
     or split_part(new.storage_path, '/', 3) <> '' then
    raise exception 'LISTING_PHOTO_PATH' using errcode = 'P0001';
  end if;
  new.position := v_max + 1;
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;

-- Depois do RLS e só se a foto entrou de fato.
create or replace function public.tg_listing_photo_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.vehicle_listings l where l.id = new.listing_id and l.is_verified and l.status in ('published','paused')) then
    perform public.reopen_listing_verification(new.listing_id);
    perform set_config('easycare.listing_review', 'on', true);
    update public.vehicle_listings set is_verified = false, verified_at = null, status = 'pending_verification' where id = new.listing_id;
    perform set_config('easycare.listing_review', 'off', true);
  end if;
  return null;
end $$;
drop trigger if exists trg_listing_photo_added on public.listing_photos;
create trigger trg_listing_photo_added after insert on public.listing_photos
  for each row execute function public.tg_listing_photo_added();

create or replace function public.tg_vehicle_listing_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.org_id, new.vehicle_type, new.make_name, new.model_name, new.version_name, new.manufacture_year, new.model_year, new.plate, new.engine, new.fuel, new.transmission)
     is distinct from (old.org_id, old.vehicle_type, old.make_name, old.model_name, old.version_name, old.manufacture_year, old.model_year, old.plate, old.engine, old.fuel, old.transmission)
     and exists (select 1 from public.vehicle_listings l where l.vehicle_id = new.id and l.status in ('pending_verification','published','paused')) then
    raise exception 'LISTING_VEHICLE_LOCKED' using errcode = 'P0001';
  end if;
  if new.archived_at is not null and old.archived_at is null then
    update public.vehicle_listings set status = 'paused' where vehicle_id = new.id and status = 'published';
  end if;
  return new;
end $$;

-- ---------- M5. OS só por open_service_order ---------------------------------
drop policy if exists so_insert on public.service_orders;
revoke insert, delete on public.service_orders from anon, authenticated;

create or replace function public.tg_so_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pending int; v_items int;
begin
  if (new.workshop_id, new.vehicle_id, new.number, new.customer_id, new.entry_km, new.created_at, new.created_by, new.appointment_id)
     is distinct from (old.workshop_id, old.vehicle_id, old.number, old.customer_id, old.entry_km, old.created_at, old.created_by, old.appointment_id) then
    raise exception 'SO_IMMUTABLE';
  end if;
  if old.status in ('delivered','canceled') and (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    raise exception 'SO_CLOSED';
  end if;
  if new.status = old.status then return new; end if;
  -- entrega só pela função deliver_service_order (gera o histórico do veículo)
  if new.status = 'delivered' and coalesce(current_setting('easycare.so_deliver', true), '') <> 'on' then
    raise exception 'SO_DELIVER_VIA_FUNCTION';
  end if;
  select count(*) filter (where approval_status = 'pending'), count(*) into v_pending, v_items
    from public.service_order_items where service_order_id = new.id;
  if new.status = 'awaiting_approval' and v_pending = 0 then raise exception 'SO_NO_PENDING_ITEMS'; end if;
  if new.status in ('in_service','testing','completed','ready_for_pickup','delivered') and v_pending > 0 then
    raise exception 'SO_PENDING_APPROVAL: há itens aguardando aprovação do cliente';
  end if;
  if new.status in ('completed','ready_for_pickup','delivered')
     and not exists (select 1 from public.service_order_items where service_order_id = new.id and approval_status = 'approved') then
    raise exception 'SO_NOTHING_APPROVED';
  end if;
  return new;
end $$;

-- ---------- M6. Quem trabalha (ou trabalhou) na oficina não a avalia ---------
create or replace function public.tg_review_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders;
begin
  if new.service_order_id is null then raise exception 'REVIEW_NOT_ALLOWED'; end if;
  select * into v_so from public.service_orders where id = new.service_order_id;
  if v_so.status <> 'delivered' or v_so.workshop_id <> new.workshop_id
     or not public.is_org_member(public.vehicle_org(v_so.vehicle_id)) then
    raise exception 'REVIEW_NOT_ALLOWED' using errcode = '42501';
  end if;
  if exists (select 1 from public.workshop_employees e where e.workshop_id = new.workshop_id and e.user_id = new.author_id) then
    raise exception 'REVIEW_OWN_WORKSHOP' using errcode = '42501';
  end if;
  new.is_hidden := false;
  if auth.uid() is not null then new.created_at := now(); end if;
  return new;
end $$;

-- ---------- M7/B9. Cota de armazenamento e caminho dos arquivos --------------
create index if not exists idx_vdocs_path on public.vehicle_documents(storage_path);
create index if not exists idx_attachments_path on public.maintenance_attachments(storage_path);

create or replace function public.vehicle_file_path_ok(p_path text, p_org uuid, p_vehicle uuid) returns boolean
language sql immutable set search_path = '' as $$
  select starts_with(p_path, p_org::text || '/' || p_vehicle::text || '/') and p_path !~ '\.\.|//|/$' and array_length(string_to_array(p_path, '/'), 1) = 3;
$$;
create or replace function public.tg_vehicle_file_path() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'vehicles' then
    if new.photo_path is not null and not public.vehicle_file_path_ok(new.photo_path, new.org_id, new.id) then raise exception 'FILE_PATH_INVALID'; end if;
  elsif not coalesce(public.vehicle_file_path_ok(new.storage_path, new.org_id, new.vehicle_id), false) then
    raise exception 'FILE_PATH_INVALID';
  end if;
  return new;
end $$;
drop trigger if exists trg_file_path on public.vehicles;
create trigger trg_file_path before insert or update of photo_path on public.vehicles for each row execute function public.tg_vehicle_file_path();
drop trigger if exists trg_file_path on public.vehicle_documents;
create trigger trg_file_path before insert or update of storage_path on public.vehicle_documents for each row execute function public.tg_vehicle_file_path();
drop trigger if exists trg_file_path on public.maintenance_attachments;
create trigger trg_file_path before insert or update of storage_path on public.maintenance_attachments for each row execute function public.tg_vehicle_file_path();

-- Versão interna, sem checagem de vínculo (ver B1): é o cálculo de plano vigente
-- neste banco, com outro nome. Assim a regra de carência, se já existir, vai junto.
do $$
declare v_def text := pg_get_functiondef('public.org_current_plan(uuid)'::regprocedure);
begin
  if v_def like '%org_plan_internal%' then return; end if; -- já convertida
  execute replace(v_def, 'FUNCTION public.org_current_plan(', 'FUNCTION public.org_plan_internal(');
end $$;

-- Conta o maior entre o tamanho declarado e o do arquivo guardado. to_jsonb tolera a ausência da coluna metadata.
create or replace function public.org_storage_used_bytes(p_org uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(f.size_bytes, coalesce((to_jsonb(o) -> 'metadata' ->> 'size')::bigint, 0))), 0)::bigint
    from (select storage_path, size_bytes from public.vehicle_documents where org_id = p_org
          union all select storage_path, size_bytes from public.maintenance_attachments where org_id = p_org) f
    left join storage.objects o on o.bucket_id = 'vehicle-files' and o.name = f.storage_path
   where auth.uid() is null or public.is_org_member(p_org) or public.is_platform_staff();
$$;

create or replace function public.tg_enforce_storage_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan public.subscription_plans;
begin
  -- serializa envios simultâneos da mesma conta
  perform 1 from public.organizations where id = new.org_id for update;
  v_plan := public.org_plan_internal(new.org_id);
  if public.org_storage_used_bytes(new.org_id) + new.size_bytes > v_plan.storage_quota_mb::bigint * 1024 * 1024 then
    raise exception 'PLAN_STORAGE_LIMIT: cota de armazenamento do plano % excedida (% MB)', v_plan.name, v_plan.storage_quota_mb
      using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Só entra no Storage o arquivo que já foi registrado (e contado) na conta.
create or replace function public.vehicle_file_registered(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicle_documents d where d.storage_path = p_name and d.uploaded_by = auth.uid())
      or exists (select 1 from public.maintenance_attachments a where a.storage_path = p_name and a.uploaded_by = auth.uid());
$$;
drop policy if exists vehicle_files_insert on storage.objects;
create policy vehicle_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'vehicle-files'
  and public.can_log_vehicle(public.try_uuid((storage.foldername(name))[2]))
  and public.vehicle_org(public.try_uuid((storage.foldername(name))[2])) = public.try_uuid((storage.foldername(name))[1])
  and public.vehicle_file_registered(name));

-- Fotos de anúncio não entram na cota: no máximo 24 arquivos por anúncio (12 fotos e trocas em andamento).
create or replace function public.listing_upload_allowed(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_manage_listing(p_listing)
     and (select count(*) from storage.objects o where o.bucket_id = 'listing-photos' and starts_with(o.name, p_listing::text || '/')) < 24;
$$;
drop policy if exists listing_photos_obj_insert on storage.objects;
create policy listing_photos_obj_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'listing-photos' and public.listing_upload_allowed(public.try_uuid((storage.foldername(name))[1])));

-- ---------- M8. Limites por usuário ------------------------------------------
-- Até 3 contas no plano gratuito além da pessoal; contas pagas não contam.
create or replace function public.create_organization(p_name text, p_kind public.org_kind) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_free uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_kind = 'personal' then raise exception 'INVALID_KIND'; end if;
  perform 1 from public.profiles where id = auth.uid() for update;
  if (select count(*) from public.organizations o where o.owner_id = auth.uid() and o.kind <> 'personal'
       and (public.org_plan_internal(o.id)).code = 'free') >= 3 then
    raise exception 'ORG_LIMIT';
  end if;
  insert into public.organizations(kind, name, owner_id) values (p_kind, p_name, auth.uid()) returning id into v_org;
  insert into public.organization_members(org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  select id into v_free from public.subscription_plans where code = 'free';
  insert into public.subscriptions(org_id, plan_id, status) values (v_org, v_free, 'active');
  return v_org;
end $$;

-- Até 3 oficinas ainda não aprovadas por pessoa. O cadastro passa só pela função.
drop policy if exists workshops_insert on public.workshops;
revoke insert, delete on public.workshops from anon, authenticated;
create or replace function public.create_workshop(p_name text, p_legal_name text, p_cnpj text, p_phone text, p_email text, p_street text, p_number text, p_district text,
  p_city text, p_state text, p_postal_code text, p_description text, p_specialties text[], p_vehicle_types public.vehicle_type[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  perform 1 from public.profiles where id = auth.uid() for update;
  if (select count(*) from public.workshops where created_by = auth.uid() and status <> 'approved') >= 3 then
    raise exception 'WORKSHOP_LIMIT';
  end if;
  insert into public.workshops(name, legal_name, cnpj, phone, email, street, number, district, city, state, postal_code,
                               description, specialties, vehicle_types, status, created_by)
  values (trim(p_name), nullif(trim(p_legal_name),''), nullif(p_cnpj,''), nullif(trim(p_phone),''), nullif(lower(trim(p_email)),''),
          nullif(trim(p_street),''), nullif(trim(p_number),''), nullif(trim(p_district),''), nullif(trim(p_city),''),
          nullif(upper(trim(p_state)),''), nullif(trim(p_postal_code),''), nullif(trim(p_description),''),
          coalesce(p_specialties, '{}'), coalesce(p_vehicle_types, '{}'), 'pending', auth.uid())
  returning id into v_id;
  insert into public.workshop_employees(workshop_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end $$;

-- Assistente: além do limite da conta, o mesmo limite diário por pessoa, somando todas as contas.
create table if not exists public.ai_usage_user_daily (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day     date not null,
  used    int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage_user_daily enable row level security;
revoke all on public.ai_usage_user_daily from anon, authenticated;
grant select on public.ai_usage_user_daily to authenticated;
drop policy if exists ai_usage_user_select on public.ai_usage_user_daily;
create policy ai_usage_user_select on public.ai_usage_user_daily for select to authenticated using (user_id = auth.uid());

create or replace function public.ai_reserve(p_vehicle uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.vehicle_org(p_vehicle); v_used int; v_mine int;
begin
  if not public.can_log_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public.ai_consented() then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.ai_usage_daily(org_id, day, used) values (v_org, public.br_today(), 1)
  on conflict (org_id, day) do update set used = public.ai_usage_daily.used + 1 returning used into v_used;
  if v_used > public.ai_daily_limit() then raise exception 'AI_DAILY_LIMIT' using errcode = 'P0001'; end if;
  insert into public.ai_usage_user_daily(user_id, day, used) values (auth.uid(), public.br_today(), 1)
  on conflict (user_id, day) do update set used = public.ai_usage_user_daily.used + 1 returning used into v_mine;
  if v_mine > public.ai_daily_limit() then raise exception 'AI_USER_DAILY_LIMIT' using errcode = 'P0001'; end if;
  return public.ai_daily_limit() - greatest(v_used, v_mine);
end $$;

-- p_user devolve também a consulta da pessoa; sem ele, só a da conta.
drop function if exists public.ai_refund(uuid);
create or replace function public.ai_refund(p_org uuid, p_user uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.ai_usage_daily set used = greatest(used - 1, 0) where org_id = p_org and day = public.br_today();
  update public.ai_usage_user_daily set used = greatest(used - 1, 0) where user_id = p_user and day = public.br_today();
$$;

-- ---------- M9. Oficina aprovada que muda nome, razão social ou CNPJ volta para análise
create or replace function public.tg_guard_workshop_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_staff(array['admin','support']::public.platform_role[]) then return new; end if;
  if new.status is distinct from old.status then
    raise exception 'FORBIDDEN_STATUS_CHANGE' using errcode = '42501';
  end if;
  if old.status = 'approved' and (new.name, new.legal_name, new.cnpj) is distinct from (old.name, old.legal_name, old.cnpj) then
    new.status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists trg_audit_workshops on public.workshops;
create trigger trg_audit_workshops after update on public.workshops for each row
  when (old.status is distinct from new.status or old.name is distinct from new.name or old.cnpj is distinct from new.cnpj)
  execute function public.tg_audit();

-- ---------- M11. Telemetria sem início do trajeto ----------------------------
-- Sem started_at, o trajeto conta a partir do último envio do aparelho (não
-- soma de novo o que o painel já registrou) e o total fica limitado ao que dá
-- para rodar no período: 200 km de folga mais 130 km por hora.
create or replace function public.telemetry_apply(p_source uuid, p_idem text, p_odometer numeric, p_distance numeric, p_started timestamptz, p_ended timestamptz, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.telemetry_sources; v public.vehicles; e public.telemetry_events;
  v_end timestamptz := coalesce(p_ended, now()); v_code text; v_new int; v_total numeric; v_base int; v_hours numeric; v_pending numeric; v_reading boolean := false;
  v_from timestamptz; v_recent numeric; v_first timestamptz; v_fix bigint;
begin
  if num_nonnulls(p_odometer, p_distance) <> 1 or coalesce(p_odometer, p_distance) < 0 or coalesce(char_length(p_idem), 0) not between 8 and 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;
  if coalesce(p_odometer, 0) > 5000000 or coalesce(p_distance, 0) > 99999 then return jsonb_build_object('ok', false, 'code', 'implausible'); end if;
  select * into s from public.telemetry_sources where id = p_source for update;
  -- repetição do mesmo envio devolve o resultado original
  select * into e from public.telemetry_events where source_id = s.id and idempotency_key = p_idem;
  if found then
    if e.odometer_km is distinct from p_odometer::numeric(10,3) or e.distance_km is distinct from p_distance::numeric(8,3)
       or e.started_at is distinct from p_started or (p_ended is not null and e.ended_at is distinct from p_ended) then
      return jsonb_build_object('ok', false, 'code', 'idempotency_conflict');
    end if;
    return jsonb_build_object('ok', e.status = 'applied', 'code', e.code, 'replayed', true, 'vehicle_id', e.vehicle_id, 'added_km', e.added_km, 'km', e.km_after);
  end if;
  select * into v from public.vehicles where id = s.vehicle_id for update;
  if v.org_id <> s.org_id then return jsonb_build_object('ok', false, 'code', 'source_disabled'); end if;
  if v.archived_at is not null then return jsonb_build_object('ok', false, 'code', 'vehicle_archived'); end if;
  if v_end > now() + interval '5 minutes' then return jsonb_build_object('ok', false, 'code', 'future_date'); end if;
  v_end := least(v_end, now());
  v_hours := greatest(extract(epoch from (greatest(v_end, now()) - v.current_km_updated_at)) / 3600.0, 0);
  v_new := v.current_km; v_pending := s.pending_km;
  if p_odometer is not null then
    v_new := floor(p_odometer)::int; v_pending := 0;
    if v_new < v.current_km then v_code := 'km_decrease';
    elsif v_new - v.current_km > 200 + v_hours * 130 then v_code := 'implausible'; end if;
  else
    if p_started is not null then
      if p_started >= v_end or p_started < v_end - interval '48 hours'
         or p_distance > 1 + extract(epoch from (v_end - p_started)) / 3600.0 * 160 then v_code := 'implausible'; end if;
    else
      select coalesce(sum(t.distance_km), 0), min(t.received_at) into v_recent, v_first from public.telemetry_events t
       where t.vehicle_id = v.id and t.status = 'applied' and t.distance_km is not null and t.started_at is null and t.received_at > now() - interval '24 hours';
      if v_first is not null then v_hours := extract(epoch from (now() - v_first)) / 3600.0; end if;
      if p_distance > 2000 or v_recent + p_distance > 200 + v_hours * 130 then v_code := 'implausible'; end if;
    end if;
    -- Se outra leitura (painel, rastreador) entrou depois do início do trajeto, soma sobre a km do início
    -- para não contar o mesmo trecho duas vezes. Leituras anteriores a uma correção de km não servem de base.
    v_base := v.current_km;
    v_from := coalesce(p_started, s.last_event_at);
    if v_from is not null and v.current_km_updated_at > v_from then
      v_fix := public.last_km_correction(v.id);
      select r.km into v_base from public.vehicle_odometer_readings r
       where r.vehicle_id = v.id and r.read_at <= v_from and r.id >= v_fix order by r.read_at desc, r.id desc limit 1;
      v_base := coalesce(v_base, v.current_km);
    end if;
    v_total := v_base + s.pending_km + p_distance;
    v_new := greatest(floor(v_total)::int, v.current_km);
    if floor(v_total) >= v.current_km then v_pending := v_total - floor(v_total); end if;
  end if;
  if v_code is null and (v_new > v.current_km or (p_odometer is not null and v.current_km_updated_at < now() - interval '20 hours')) then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (v.id, v_new, v_end, s.kind, p_user, left(coalesce(s.name, 'Leitura automática'), 500));
    v_reading := true;
  end if;
  insert into public.telemetry_events(source_id, org_id, vehicle_id, idempotency_key, odometer_km, distance_km, started_at, ended_at, status, code, added_km, km_after, recorded_by)
  values (s.id, s.org_id, v.id, p_idem, p_odometer, p_distance, p_started, coalesce(p_ended, v_end),
          case when v_code is null then 'applied' else 'rejected' end, v_code,
          case when v_code is null then v_new - v.current_km else 0 end, case when v_code is null then v_new else v.current_km end, p_user);
  update public.telemetry_sources set last_event_at = now(), pending_km = case when v_code is null then v_pending else pending_km end where id = s.id;
  return jsonb_build_object('ok', v_code is null, 'code', v_code, 'replayed', false, 'vehicle_id', v.id,
    'added_km', case when v_code is null then v_new - v.current_km else 0 end, 'km', case when v_code is null then v_new else v.current_km end, 'recorded', v_reading);
end $$;

-- ---------- M12. Índices que faltavam ----------------------------------------
create index if not exists idx_so_items_so on public.service_order_items(service_order_id);
create index if not exists idx_so_vehicle on public.service_orders(vehicle_id);
create index if not exists idx_so_appointment on public.service_orders(appointment_id);
create index if not exists idx_so_customer on public.service_orders(customer_id);
create index if not exists idx_so_history_so on public.service_order_status_history(service_order_id, created_at desc);
create index if not exists idx_quotes_so on public.quote_approvals(service_order_id, decided_at desc);
create index if not exists idx_checklist_items on public.checklist_items(checklist_id);
create index if not exists idx_appt_events on public.appointment_events(appointment_id, created_at);
create index if not exists idx_ws_services_ws on public.workshop_services(workshop_id);
create index if not exists idx_grants_ws on public.vehicle_access_grants(workshop_id);
create index if not exists idx_reviews_ws on public.reviews(workshop_id);
create index if not exists idx_records_so on public.maintenance_records(service_order_id) where service_order_id is not null;
create index if not exists idx_appointments_org on public.appointments(org_id);

-- ---------- M3. Exclusão de conta (LGPD) -------------------------------------
-- Remove os dados pessoais e o acesso, em uma transação, e mantém o histórico
-- dos veículos, as OS e o financeiro ligados a um perfil sem identificação.
-- Só o servidor chama, depois de conferir que quem pede é administrador.
create or replace function public.tg_guard_workshop_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('easycare.anonymize', true), '') = 'on' then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' then
    if old.role = 'owner' then raise exception 'WORKSHOP_OWNER_LOCKED'; end if;
    return old;
  end if;
  if old.role = 'owner' and (new.role <> 'owner' or not new.is_active) then raise exception 'WORKSHOP_OWNER_LOCKED'; end if;
  if new.role = 'owner' and old.role <> 'owner' then raise exception 'WORKSHOP_OWNER_LOCKED'; end if;
  return new;
end $$;

create or replace function public.anonymize_user(p_user uuid, p_actor uuid, p_request uuid default null, p_response text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.profiles; v_email text; r record; v_next uuid; v_closed uuid[] := '{}'; t text; v_hidden constant text := 'Conta excluída';
begin
  if not exists (select 1 from public.profiles where id = p_actor and platform_role in ('admin','super_admin') and deleted_at is null) or p_actor = p_user then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = p_user for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if v_profile.deleted_at is not null then raise exception 'ACCOUNT_ALREADY_DELETED'; end if;
  if v_profile.platform_role <> 'user' then raise exception 'ACCOUNT_IS_STAFF'; end if;
  if p_request is not null and not exists (select 1 from public.data_subject_requests
       where id = p_request and user_id = p_user and kind = 'deletion' and status in ('open','in_progress')) then
    raise exception 'REQUEST_INVALID';
  end if;
  select lower(email) into v_email from auth.users where id = p_user;
  perform set_config('easycare.anonymize', 'on', true);

  -- Contas: com outras pessoas, passa para um administrador; sozinha, é encerrada.
  for r in select * from public.organizations where owner_id = p_user order by created_at for update loop
    if exists (select 1 from public.organization_members where org_id = r.id and user_id <> p_user) then
      select user_id into v_next from public.organization_members where org_id = r.id and user_id <> p_user and role = 'admin' order by created_at limit 1;
      if v_next is null then raise exception 'ACCOUNT_HAS_MEMBERS'; end if;
      update public.organizations set owner_id = v_next where id = r.id;
      update public.organization_members set role = 'owner' where org_id = r.id and user_id = v_next;
    else
      if exists (select 1 from public.subscriptions where org_id = r.id and gateway_subscription_id is not null and status in ('trialing','active','past_due'))
         -- cobrança contratada e ainda não paga (tabela criada na migration 0600)
         or exists (select 1 from public.gateway_checkouts where org_id = r.id and state in ('pending','active','superseded')) then
        raise exception 'SUBSCRIPTION_ACTIVE';
      end if;
      v_closed := v_closed || r.id;
    end if;
  end loop;

  -- Oficinas: com equipe, passa para um gerente; sozinha, sai do ar.
  for r in select e.workshop_id from public.workshop_employees e where e.user_id = p_user and e.role = 'owner' loop
    if exists (select 1 from public.workshop_employees where workshop_id = r.workshop_id and user_id <> p_user and is_active) then
      select user_id into v_next from public.workshop_employees where workshop_id = r.workshop_id and user_id <> p_user and is_active and role = 'manager' order by created_at limit 1;
      if v_next is null then raise exception 'WORKSHOP_HAS_TEAM'; end if;
      update public.workshop_employees set role = 'owner' where workshop_id = r.workshop_id and user_id = v_next;
    else
      update public.workshops set status = 'suspended', phone = null, email = null where id = r.workshop_id;
    end if;
  end loop;

  -- Contas encerradas: documentos, anúncios e identificação dos veículos.
  update public.appointments set status = 'canceled' where org_id = any (v_closed) and status in ('requested','reschedule_proposed','confirmed');
  update public.vehicle_access_grants set revoked_at = now() where revoked_at is null and vehicle_id in (select id from public.vehicles where org_id = any (v_closed));
  update public.vehicle_listings set status = 'removed', removed_at = now(), removal_reason = 'Conta excluída a pedido do titular'
   where org_id = any (v_closed) and status not in ('sold','removed');
  update public.vehicle_listings set contact_name = null, contact_phone = null, contact_email = null, contact_whatsapp = false, description = null, show_maintenance_history = false
   where org_id = any (v_closed) or seller_id = p_user and status in ('sold','removed');
  delete from public.listing_photos where listing_id in (select id from public.vehicle_listings where org_id = any (v_closed));
  update public.listing_verifications set renavam_cipher = '', chassis_cipher = '', renavam_last4 = null, plate = '', document_path = null, purged_at = coalesce(purged_at, now())
   where listing_id in (select id from public.vehicle_listings where org_id = any (v_closed));
  update public.vehicle_deadlines set document_id = null where org_id = any (v_closed) and document_id is not null;
  delete from public.vehicle_documents where org_id = any (v_closed);
  delete from public.maintenance_attachments where org_id = any (v_closed);
  update public.vehicle_share_links set revoked_at = coalesce(revoked_at, now()), label = null where org_id = any (v_closed);
  update public.org_api_keys set revoked_at = coalesce(revoked_at, now()) where org_id = any (v_closed);
  update public.telemetry_sources set enabled = false, disabled_at = coalesce(disabled_at, now()), token_hash = null, name = null where org_id = any (v_closed);
  delete from public.ai_consultations where org_id = any (v_closed) or user_id = p_user;
  update public.vehicles set plate = null, notes = null, photo_path = null, archived_at = coalesce(archived_at, now()) where org_id = any (v_closed);
  delete from public.organization_invitations where org_id = any (v_closed) or email = v_email;
  delete from public.workshop_invitations where email = v_email;
  update public.subscriptions set status = 'canceled', canceled_at = coalesce(canceled_at, now()) where org_id = any (v_closed) and status in ('trialing','active','past_due');
  update public.organizations set name = 'Conta encerrada', tax_id = null where id = any (v_closed);

  -- Dados da pessoa em outras contas e oficinas.
  update public.appointments set contact_name = null, contact_phone = null where requested_by = p_user;
  update public.workshop_customers set name = v_hidden, phone = null, email = null where user_id = p_user;
  perform set_config('easycare.checklist_confirm', 'on', true);
  update public.checklists set signer_name = null, signature_path = null where customer_confirmed_by = p_user;
  perform set_config('easycare.checklist_confirm', 'off', true);
  update public.listing_messages set sender_name = v_hidden, reply_contact = 'removido', body = 'Mensagem removida a pedido do titular.' where sender_id = p_user;
  delete from public.organization_members where user_id = p_user and not (org_id = any (v_closed));
  delete from public.workshop_employees e where e.user_id = p_user
    and exists (select 1 from public.workshop_employees o where o.workshop_id = e.workshop_id and o.user_id <> p_user and o.role = 'owner');
  delete from public.driver_licenses where user_id = p_user;
  delete from public.push_subscriptions where user_id = p_user;
  delete from public.notifications where user_id = p_user;
  delete from public.listing_favorites where user_id = p_user;
  delete from public.listing_contact_reveals where user_id = p_user;
  update public.notification_preferences set in_app = false, email = false, push = false, whatsapp = false where user_id = p_user;
  update public.consents set ip_address = null, user_agent = null where user_id = p_user;
  update public.quote_approvals set ip_address = null where decided_by = p_user;
  update public.data_subject_requests set details = null where user_id = p_user;
  -- A trilha de auditoria fica, sem os valores que identificam a pessoa.
  update public.audit_logs set ip_address = null, user_agent = null where actor_id = p_user and (ip_address is not null or user_agent is not null);
  update public.audit_logs set metadata = jsonb_set(metadata, '{changed}', (metadata -> 'changed') - array['plate','notes','photo_path','name','tax_id','label','full_name','phone','email'])
   where (org_id = any (v_closed) or (entity_type = 'profiles' and entity_id = p_user::text)) and jsonb_typeof(metadata -> 'changed') = 'object';

  update public.profiles set full_name = v_hidden, phone = null, avatar_path = null, deleted_at = now() where id = p_user;

  -- Acesso: sessões, identidades e fatores saem; o usuário fica sem e-mail real e bloqueado.
  for t in select c.table_name from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
            where c.table_schema = 'auth' and c.column_name = 'user_id' and b.table_type = 'BASE TABLE' loop
    execute format('delete from auth.%I where user_id::text = $1', t) using p_user::text;
  end loop;
  update auth.users set email = 'excluida-' || p_user || '@conta-excluida.invalid', encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
         confirmation_token = '', recovery_token = '', email_change = '', email_change_token_new = '', banned_until = now() + interval '100 years' where id = p_user;
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'phone') then
    execute 'update auth.users set phone = null where id = $1' using p_user;
  end if;

  if p_request is not null then
    update public.data_subject_requests set status = 'completed', response = nullif(trim(p_response), '') where id = p_request;
    update public.data_subject_requests set resolved_by = p_actor, resolved_at = now() where id = p_request;
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'user.anonymized', 'profiles', p_user::text, jsonb_build_object('request', p_request, 'closed_orgs', to_jsonb(v_closed)));
  perform set_config('easycare.anonymize', 'off', true);
end $$;

-- ############ BAIXOS ############

-- ---------- B3. Consentimento tem a data do banco ----------------------------
create or replace function public.tg_consent_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists trg_consent_rules on public.consents;
create trigger trg_consent_rules before insert on public.consents for each row execute function public.tg_consent_rules();

-- ---------- B4. Autorização de acesso é revogada, nunca apagada --------------
drop policy if exists grants_manage on public.vehicle_access_grants;
drop policy if exists grants_insert on public.vehicle_access_grants;
drop policy if exists grants_revoke on public.vehicle_access_grants;
create policy grants_insert on public.vehicle_access_grants for insert to authenticated
  with check (public.can_manage_vehicle(vehicle_id) and granted_by = auth.uid());
create policy grants_revoke on public.vehicle_access_grants for update to authenticated
  using (public.can_manage_vehicle(vehicle_id)) with check (public.can_manage_vehicle(vehicle_id));
revoke update, delete on public.vehicle_access_grants from anon, authenticated;
grant update (revoked_at) on public.vehicle_access_grants to authenticated;
create or replace function public.tg_grant_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then new.created_at := now(); new.revoked_at := null; return new; end if;
  if old.revoked_at is not null or new.revoked_at is null then raise exception 'GRANT_IMMUTABLE'; end if;
  new.revoked_at := now();
  return new;
end $$;
drop trigger if exists trg_grant_rules on public.vehicle_access_grants;
create trigger trg_grant_rules before insert or update on public.vehicle_access_grants for each row execute function public.tg_grant_rules();

-- ---------- B6. Resumo do anúncio no fuso de Brasília ------------------------
do $$
declare v_def text := pg_get_functiondef('public.listing_history_summary(uuid)'::regprocedure);
begin
  if v_def ~ '\mcurrent_date\M' then execute replace(v_def, 'current_date', 'public.br_today()'); end if;
end $$;

-- ---------- B7. Demonstração, exclusão e autoria não são editáveis -----------
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
revoke update on public.workshops from anon, authenticated;
grant update (name, legal_name, cnpj, phone, email, street, number, district, city, state, postal_code, latitude, longitude, description,
              specialties, vehicle_types, opening_hours, certifications, bays, status) on public.workshops to authenticated;
revoke update on public.vehicles from anon, authenticated;
-- current_km e current_km_updated_at ficam aqui para o gatilho responder com a orientação certa.
grant update (vehicle_type, make_name, model_name, version_name, manufacture_year, model_year, engine, fuel, transmission, category, plate, color,
              current_km, current_km_updated_at, weekly_km_avg, usage_type, severe_usage, severe_conditions, photo_path, notes, archived_at) on public.vehicles to authenticated;
create or replace function public.tg_vehicle_insert_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then new.is_demo := false; new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists trg_vehicle_insert_rules on public.vehicles;
create trigger trg_vehicle_insert_rules before insert on public.vehicles for each row execute function public.tg_vehicle_insert_rules();

-- ---------- B8. search_path fixo ---------------------------------------------
alter function public.set_updated_at() set search_path = '';
alter function public.tg_chat_message_immutable() set search_path = '';
alter function public.tg_checklist_lock() set search_path = '';
alter function public.tg_invitation_normalize() set search_path = '';
alter function public.tg_review_moderation() set search_path = '';
alter function public.try_uuid(text) set search_path = '';

-- ---------- B1. Funções internas fora do alcance da API ----------------------
-- As funções internas passam a usar org_plan_internal; org_current_plan só
-- responde a quem é da conta (ou da equipe).
do $$
declare r record;
begin
  for r in select p.oid from pg_catalog.pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prosrc like '%public.org_current_plan(%' and p.proname <> 'org_current_plan' loop
    execute replace(pg_get_functiondef(r.oid), 'public.org_current_plan(', 'public.org_plan_internal(');
  end loop;
end $$;
create or replace function public.org_current_plan(p_org uuid) returns public.subscription_plans
language sql stable security definer set search_path = '' as $$
  select p.* from public.org_plan_internal(p_org) p
   where auth.uid() is null or public.is_org_member(p_org) or public.is_platform_staff();
$$;

do $$
declare r record;
  -- visitante: páginas públicas (anúncio, convite, histórico compartilhado) e funções usadas nas políticas de leitura pública
  v_anon constant text[] := array['is_org_member','is_platform_staff','is_workshop_member','mfa_ok','invitation_preview','workshop_invitation_preview',
    'listing_detail','listing_history_summary','search_listings','shared_vehicle_report'];
  v_internal constant text[] := array['handle_new_user','org_plan_internal','org_vehicle_count','org_member_count','last_km_correction','km_plausible',
    'reopen_listing_verification','storage_path_in_use','storage_deletions_due','verifications_to_purge','anonymize_user','ai_refund','telemetry_apply'];
begin
  for r in select p.oid::regprocedure as fn, p.proname::text as name, p.prosecdef, p.prorettype = 'trigger'::regtype as is_trigger
             from pg_catalog.pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    if r.is_trigger or r.name = any (v_internal) then
      execute format('revoke execute on function %s from public, anon, authenticated', r.fn);
      execute format('grant execute on function %s to service_role', r.fn);
    elsif r.prosecdef and not (r.name = any (v_anon)) then
      execute format('revoke execute on function %s from public, anon', r.fn);
    end if;
  end loop;
end $$;

-- ---------- Duas etapas nas tabelas novas ------------------------------------
-- Do zero, a 0600 cria esta trava em todas as tabelas. Se ela já rodou neste
-- banco, as tabelas novas recebem a mesma trava aqui.
do $$
declare t text;
begin
  if to_regprocedure('public.mfa_ok()') is null then return; end if;
  foreach t in array array['workshop_invitations','storage_deletions','ai_usage_user_daily'] loop
    execute format('drop policy if exists mfa_required on public.%I', t);
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t);
  end loop;
end $$;
