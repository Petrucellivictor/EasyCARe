-- =====================================================================
-- EasyCARe — 0011 Etapa 3: membros/convites, oficinas, agenda, OS,
-- orçamentos, checklists, avaliações e vínculo com o catálogo técnico.
-- Regras críticas ficam no banco (CLAUDE.md §3.1).
-- =====================================================================

-- ---------- Membros e convites ------------------------------------------
create or replace function public.org_member_count(p_org uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.organization_members where org_id = p_org;
$$;

create or replace function public.tg_enforce_member_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_max int; v_count int;
begin
  perform 1 from public.organizations where id = new.org_id for update;
  select max_members into v_max from public.org_current_plan(new.org_id);
  if v_max is null then return new; end if;
  if tg_table_name = 'organization_members' then
    v_count := public.org_member_count(new.org_id);
  else
    -- convite: membros + convites pendentes válidos
    v_count := public.org_member_count(new.org_id) + (
      select count(*) from public.organization_invitations i
      where i.org_id = new.org_id and i.accepted_at is null and i.expires_at > now());
  end if;
  if v_count + 1 > v_max then
    raise exception 'PLAN_MEMBER_LIMIT: o plano permite até % pessoas nesta conta', v_max using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_member_limit before insert on public.organization_members
  for each row execute function public.tg_enforce_member_limit();

create or replace function public.tg_invitation_normalize() returns trigger
language plpgsql as $$
begin
  new.email := lower(trim(new.email));
  if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  return new;
end $$;
create trigger trg_invite_normalize before insert on public.organization_invitations
  for each row execute function public.tg_invitation_normalize();
create trigger trg_invite_limit before insert on public.organization_invitations
  for each row execute function public.tg_enforce_member_limit();
create unique index uq_invite_pending on public.organization_invitations(org_id, email) where accepted_at is null;
create trigger trg_audit_invites after insert or delete on public.organization_invitations
  for each row execute function public.tg_audit();

-- Prévia do convite (para a tela de aceite). Só quem tem o token conhece o hash.
create or replace function public.invitation_preview(p_token_hash text)
returns table (org_name text, org_kind public.org_kind, role public.org_role, email text, expires_at timestamptz, accepted boolean, inviter_name text)
language sql stable security definer set search_path = '' as $$
  select o.name, o.kind, i.role, i.email, i.expires_at, i.accepted_at is not null, p.full_name
  from public.organization_invitations i
  join public.organizations o on o.id = i.org_id
  left join public.profiles p on p.id = i.invited_by
  where i.token_hash = p_token_hash;
$$;

create or replace function public.accept_invitation(p_token_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_inv public.organization_invitations; v_email text;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into v_inv from public.organization_invitations where token_hash = p_token_hash for update;
  if not found then raise exception 'INVITE_NOT_FOUND'; end if;
  if v_inv.accepted_at is not null then raise exception 'INVITE_USED'; end if;
  if v_inv.expires_at < now() then raise exception 'INVITE_EXPIRED'; end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from v_inv.email then raise exception 'INVITE_EMAIL_MISMATCH'; end if;
  update public.organization_invitations set accepted_at = now() where id = v_inv.id;
  if not exists (select 1 from public.organization_members where org_id = v_inv.org_id and user_id = auth.uid()) then
    insert into public.organization_members(org_id, user_id, role, invited_by)
    values (v_inv.org_id, auth.uid(), v_inv.role, v_inv.invited_by);
  end if;
  return v_inv.org_id;
end $$;

-- Nomes dos membros (perfis já são visíveis entre membros da mesma conta)
-- e e-mail apenas para owner/admin da conta.
create or replace function public.org_member_directory(p_org uuid)
returns table (user_id uuid, full_name text, email text, role public.org_role, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_member(p_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
    select m.user_id, p.full_name,
           case when public.is_org_member(p_org, array['owner','admin']::public.org_role[]) or m.user_id = auth.uid()
                then u.email::text end,
           m.role, m.created_at
    from public.organization_members m
    join public.profiles p on p.id = m.user_id
    join auth.users u on u.id = m.user_id
    where m.org_id = p_org
    order by m.role, p.full_name;
end $$;

-- ---------- Oficinas ----------------------------------------------------
create or replace function public.create_workshop(
  p_name text, p_legal_name text, p_cnpj text, p_phone text, p_email text,
  p_street text, p_number text, p_district text, p_city text, p_state text, p_postal_code text,
  p_description text, p_specialties text[], p_vehicle_types public.vehicle_type[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'NAME_REQUIRED'; end if;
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

-- Adiciona funcionário que já tem conta no EasyCARe (pelo e-mail).
create or replace function public.add_workshop_employee(p_ws uuid, p_email text, p_role public.workshop_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not public.is_workshop_member(p_ws, array['owner']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_role = 'owner' then raise exception 'INVALID_ROLE'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.workshop_employees(workshop_id, user_id, role) values (p_ws, v_user, p_role)
  on conflict (workshop_id, user_id) do update set role = excluded.role, is_active = true;
  return v_user;
end $$;

create or replace function public.workshop_team(p_ws uuid)
returns table (user_id uuid, full_name text, email text, role public.workshop_role, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
    select e.user_id, p.full_name, u.email::text, e.role, e.is_active
    from public.workshop_employees e
    join public.profiles p on p.id = e.user_id
    join auth.users u on u.id = e.user_id
    where e.workshop_id = p_ws order by e.role, p.full_name;
end $$;

-- O dono da oficina não pode ser removido/rebaixado por esta via.
create or replace function public.tg_guard_workshop_owner() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'owner' then raise exception 'WORKSHOP_OWNER_LOCKED'; end if;
    return old;
  end if;
  if old.role = 'owner' and (new.role <> 'owner' or not new.is_active) then raise exception 'WORKSHOP_OWNER_LOCKED'; end if;
  if new.role = 'owner' and old.role <> 'owner' then raise exception 'WORKSHOP_OWNER_LOCKED'; end if;
  return new;
end $$;
create trigger trg_guard_ws_owner before update or delete on public.workshop_employees
  for each row execute function public.tg_guard_workshop_owner();

-- ---------- Agendamentos ------------------------------------------------
alter table public.appointments
  add column contact_name  text check (char_length(contact_name) <= 120),
  add column contact_phone text check (char_length(contact_phone) <= 30),
  add column response_note text check (char_length(response_note) <= 1000);

create or replace function public.tg_appointment_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ws boolean; v_org boolean; v_ok boolean := false;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.workshops where id = new.workshop_id and status = 'approved') then
      raise exception 'WORKSHOP_NOT_AVAILABLE';
    end if;
    if new.requested_start <= now() then raise exception 'APPOINTMENT_IN_PAST'; end if;
    new.status := 'requested'; new.confirmed_start := null;
    return new;
  end if;

  if new.vehicle_id <> old.vehicle_id or new.org_id <> old.org_id or new.workshop_id <> old.workshop_id
     or new.requested_by <> old.requested_by or new.requested_start <> old.requested_start then
    raise exception 'APPOINTMENT_IMMUTABLE';
  end if;
  if new.status = old.status then
    if new.confirmed_start is distinct from old.confirmed_start then raise exception 'APPOINTMENT_INVALID_TRANSITION'; end if;
    return new;
  end if;
  if auth.uid() is null then return new; end if; -- service role / tarefas internas

  v_ws  := public.is_workshop_member(new.workshop_id);
  v_org := public.is_org_member(new.org_id);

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
    new.confirmed_start := coalesce(new.confirmed_start, old.requested_start);
  elsif new.status = 'confirmed' and old.status = 'reschedule_proposed' then
    new.confirmed_start := old.confirmed_start;   -- cliente aceita exatamente o horário proposto
  elsif new.confirmed_start is distinct from old.confirmed_start then
    raise exception 'APPOINTMENT_INVALID_TRANSITION';
  end if;
  return new;
end $$;
create trigger trg_appointment_rules before insert or update on public.appointments
  for each row execute function public.tg_appointment_rules();

-- ---------- Ordens de serviço ------------------------------------------
-- Abre OS (com cliente no CRM da oficina) para veículo com autorização ativa.
create or replace function public.open_service_order(
  p_ws uuid, p_vehicle uuid, p_appointment uuid, p_entry_km int, p_requested text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_owner uuid; v_customer uuid; v_id uuid; v_name text; v_phone text; v_email text;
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
  select org_id into v_org from public.vehicles where id = p_vehicle;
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

-- Fluxo de status da OS e trava de execução sem aprovação.
create or replace function public.tg_so_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pending int; v_items int;
begin
  if new.workshop_id <> old.workshop_id or new.vehicle_id <> old.vehicle_id or new.number <> old.number then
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
create trigger trg_so_rules before update on public.service_orders
  for each row execute function public.tg_so_rules();

-- Itens: após decisão do cliente não podem ser alterados nem excluídos;
-- itens adicionados depois de qualquer decisão são marcados como adicionais.
create or replace function public.tg_so_item_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status public.service_order_status;
begin
  select status into v_status from public.service_orders where id = coalesce(new.service_order_id, old.service_order_id);
  if v_status in ('delivered','canceled') then raise exception 'SO_CLOSED'; end if;
  if tg_op = 'INSERT' then
    if exists (select 1 from public.quote_approvals q where q.service_order_id = new.service_order_id
               and q.decision <> 'clarification_requested') then
      new.is_additional := true;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.approval_status <> 'pending' then raise exception 'ITEM_LOCKED'; end if;
    return old;
  end if;
  if old.approval_status <> 'pending'
     and (to_jsonb(new) - array['approval_status','approved_at','approved_by']) is distinct from
         (to_jsonb(old) - array['approval_status','approved_at','approved_by']) then
    raise exception 'ITEM_LOCKED';
  end if;
  if old.approval_status <> 'pending' and new.approval_status is distinct from old.approval_status then
    raise exception 'ITEM_LOCKED';
  end if;
  return new;
end $$;
create trigger trg_so_item_rules before insert or update or delete on public.service_order_items
  for each row execute function public.tg_so_item_rules();

-- Decisão do cliente sobre o orçamento.
create or replace function public.decide_quote(p_so uuid, p_approved uuid[], p_decision public.quote_decision, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_vehicle uuid; v_pending uuid[]; v_ok uuid[]; v_decision public.quote_decision;
begin
  select vehicle_id into v_vehicle from public.service_orders where id = p_so;
  if v_vehicle is null or not public.is_org_member(public.vehicle_org(v_vehicle), array['owner','admin','manager']::public.org_role[]) then
    raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501';
  end if;
  select coalesce(array_agg(id), '{}') into v_pending from public.service_order_items
   where service_order_id = p_so and approval_status = 'pending';
  if cardinality(v_pending) = 0 then raise exception 'SO_NO_PENDING_ITEMS'; end if;

  if p_decision = 'clarification_requested' then
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    insert into public.quote_approvals(service_order_id, decision, item_ids, note, decided_by)
    values (p_so, p_decision, '{}', p_note, auth.uid());
    return;
  end if;

  v_ok := array(select unnest(v_pending) intersect select unnest(coalesce(p_approved, '{}')));
  v_decision := case when cardinality(v_ok) = 0 then 'rejected'
                     when cardinality(v_ok) = cardinality(v_pending) then 'approved_all'
                     else 'approved_partial' end;
  update public.service_order_items
     set approval_status = case when id = any (v_ok) then 'approved'::public.item_approval_status else 'rejected'::public.item_approval_status end
   where id = any (v_pending);
  insert into public.quote_approvals(service_order_id, decision, item_ids, note, decided_by)
  values (p_so, v_decision, v_ok, nullif(trim(p_note),''), auth.uid());
end $$;

-- Entrega: gera o registro no histórico do veículo (imutável) e atualiza o km.
create or replace function public.deliver_service_order(p_so uuid, p_exit_km int, p_catalog_ids uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_org uuid; v_ws_name text; v_labor int; v_parts int; v_record uuid; v_title text; v_km int; v_disc_labor int;
begin
  select * into v_so from public.service_orders where id = p_so for update;
  if not found or not public.is_workshop_member(v_so.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_so.status not in ('completed','ready_for_pickup') then raise exception 'SO_NOT_FINISHED'; end if;
  select org_id, current_km into v_org, v_km from public.vehicles where id = v_so.vehicle_id;
  if p_exit_km is null or p_exit_km < coalesce(v_so.entry_km, 0) then raise exception 'KM_DECREASE'; end if;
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
  values (v_so.vehicle_id, v_org, v_title, current_date, p_exit_km, 'workshop', v_so.workshop_id, p_so,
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

-- Checklists: confirmação do cliente trava o checklist.
create or replace function public.confirm_checklist(p_checklist uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_vehicle uuid;
begin
  select s.vehicle_id into v_vehicle from public.checklists c join public.service_orders s on s.id = c.service_order_id where c.id = p_checklist;
  if v_vehicle is null or not public.is_org_member(public.vehicle_org(v_vehicle)) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform set_config('easycare.checklist_confirm', 'on', true);
  update public.checklists set customer_confirmed_at = now(), customer_confirmed_by = auth.uid()
   where id = p_checklist and customer_confirmed_at is null;
  perform set_config('easycare.checklist_confirm', 'off', true);
end $$;

create or replace function public.tg_checklist_lock() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('easycare.checklist_confirm', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' and (new.customer_confirmed_at is distinct from old.customer_confirmed_at
                           or new.customer_confirmed_by is distinct from old.customer_confirmed_by) then
    raise exception 'CHECKLIST_CONFIRM_VIA_FUNCTION';
  end if;
  if tg_op = 'INSERT' then
    new.customer_confirmed_at := null; new.customer_confirmed_by := null;
    return new;
  end if;
  if old.customer_confirmed_at is not null then raise exception 'CHECKLIST_LOCKED'; end if;
  return coalesce(new, old);
end $$;
create trigger trg_checklist_lock before insert or update or delete on public.checklists
  for each row execute function public.tg_checklist_lock();

create or replace function public.tg_checklist_item_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.checklists where id = coalesce(new.checklist_id, old.checklist_id) and customer_confirmed_at is not null) then
    raise exception 'CHECKLIST_LOCKED';
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_checklist_item_lock before insert or update or delete on public.checklist_items
  for each row execute function public.tg_checklist_item_lock();

-- Avaliação só de quem recebeu o veículo de uma OS entregue.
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
  new.is_hidden := false;
  return new;
end $$;
create trigger trg_review_rules before insert on public.reviews
  for each row execute function public.tg_review_rules();

create or replace function public.workshop_ratings()
returns table (workshop_id uuid, avg_rating numeric, review_count int)
language sql stable security definer set search_path = '' as $$
  select r.workshop_id, round(avg(r.rating)::numeric, 1), count(*)::int
  from public.reviews r where not r.is_hidden group by r.workshop_id;
$$;

-- ---------- Catálogo técnico: vínculo do veículo com marca/modelo -------
create or replace function public.tg_vehicle_catalog_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.make_name = old.make_name and new.model_name = old.model_name
     and new.version_name is not distinct from old.version_name and new.model_year is not distinct from old.model_year then
    return new;
  end if;
  select mk.id, md.id into new.make_id, new.model_id
    from public.vehicle_makes mk join public.vehicle_models md on md.make_id = mk.id
   where lower(trim(mk.name)) = lower(trim(new.make_name)) and lower(trim(md.name)) = lower(trim(new.model_name))
     and mk.is_active and md.is_active
   limit 1;
  new.version_id := null;
  if new.model_id is not null and new.version_name is not null then
    select v.id into new.version_id from public.vehicle_versions v
     where v.model_id = new.model_id and v.is_active and lower(trim(v.name)) = lower(trim(new.version_name))
       and (new.model_year is null or ((v.year_from is null or v.year_from <= new.model_year) and (v.year_to is null or v.year_to >= new.model_year)))
     limit 1;
  end if;
  return new;
end $$;
create trigger trg_vehicle_catalog_link before insert or update of make_name, model_name, version_name, model_year on public.vehicles
  for each row execute function public.tg_vehicle_catalog_link();

-- Admin: após cadastrar marca/modelo/versão, vincula veículos existentes. Retorna os ids afetados.
create or replace function public.relink_vehicles_catalog()
returns setof uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['admin']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  with m as (
    select v.id, mk.id as make_id, md.id as model_id,
           (select vv.id from public.vehicle_versions vv where vv.model_id = md.id and vv.is_active
              and v.version_name is not null and lower(trim(vv.name)) = lower(trim(v.version_name))
              and (v.model_year is null or ((vv.year_from is null or vv.year_from <= v.model_year) and (vv.year_to is null or vv.year_to >= v.model_year)))
            limit 1) as version_id
    from public.vehicles v
    join public.vehicle_makes mk on lower(trim(mk.name)) = lower(trim(v.make_name)) and mk.is_active
    join public.vehicle_models md on md.make_id = mk.id and lower(trim(md.name)) = lower(trim(v.model_name)) and md.is_active
  )
  update public.vehicles v set make_id = m.make_id, model_id = m.model_id, version_id = m.version_id
    from m where v.id = m.id
     and (v.make_id is distinct from m.make_id or v.model_id is distinct from m.model_id or v.version_id is distinct from m.version_id)
  returning v.id;
end $$;

-- ---------- Permissões das funções --------------------------------------
revoke execute on function public.accept_invitation(text) from anon;
revoke execute on function public.org_member_directory(uuid) from anon;
revoke execute on function public.create_workshop(text,text,text,text,text,text,text,text,text,text,text,text,text[],public.vehicle_type[]) from anon;
revoke execute on function public.add_workshop_employee(uuid,text,public.workshop_role) from anon;
revoke execute on function public.workshop_team(uuid) from anon;
revoke execute on function public.open_service_order(uuid,uuid,uuid,int,text) from anon;
revoke execute on function public.decide_quote(uuid,uuid[],public.quote_decision,text) from anon;
revoke execute on function public.deliver_service_order(uuid,int,uuid[]) from anon;
revoke execute on function public.confirm_checklist(uuid) from anon;
revoke execute on function public.relink_vehicles_catalog() from anon;
grant execute on function public.invitation_preview(text) to anon, authenticated;
grant execute on function public.workshop_ratings() to anon, authenticated;
