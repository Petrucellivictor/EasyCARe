-- =====================================================================
-- EasyCARe — 0013 Prazos do veículo (licenciamento, IPVA, seguro, inspeção...)
-- Datas informadas pelo dono (nada é inventado). Concluir ou cancelar um
-- prazo nunca apaga: registra quem e quando; a renovação é um novo prazo
-- ligado ao anterior (renews_id).
-- =====================================================================
create type public.deadline_kind as enum (
  'licensing','ipva','insurance','inspection','tachograph','antt','fire_extinguisher','other'
);

create table public.vehicle_deadlines (
  id            uuid primary key default gen_random_uuid(),
  vehicle_id    uuid not null references public.vehicles(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  kind          public.deadline_kind not null,
  title         text not null check (char_length(trim(title)) between 2 and 120),
  due_on        date not null,
  notes         text check (notes is null or char_length(notes) <= 500),
  document_id   uuid references public.vehicle_documents(id) on delete set null,
  renews_id     uuid references public.vehicle_deadlines(id) on delete set null,
  completed_at  timestamptz,
  completed_by  uuid references public.profiles(id) on delete set null,
  canceled_at   timestamptz,
  cancel_reason text,
  created_by    uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((canceled_at is null) = (cancel_reason is null)),
  check (canceled_at is null or char_length(trim(cancel_reason)) >= 5),
  check (not (completed_at is not null and canceled_at is not null))
);
create index idx_deadlines_vehicle on public.vehicle_deadlines(vehicle_id, due_on);
create index idx_deadlines_open on public.vehicle_deadlines(due_on) where completed_at is null and canceled_at is null;
-- Um prazo aberto por tipo e veículo (exceto "outro"), para não duplicar alertas.
create unique index uq_deadline_open_kind on public.vehicle_deadlines(vehicle_id, kind)
  where completed_at is null and canceled_at is null and kind <> 'other';

-- Regras no banco: a conta vem do veículo; campos de origem não mudam;
-- prazo fechado (concluído/cancelado) fica congelado.
create or replace function public.tg_deadline_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.org_id := public.vehicle_org(new.vehicle_id);
    new.created_by := auth.uid();
    new.completed_at := null; new.completed_by := null; new.canceled_at := null; new.cancel_reason := null;
    new.created_at := now(); new.updated_at := now();
    if new.document_id is not null and not exists (
      select 1 from public.vehicle_documents d where d.id = new.document_id and d.vehicle_id = new.vehicle_id) then
      raise exception 'DOCUMENT_NOT_FOUND' using errcode = 'P0001';
    end if;
    if new.renews_id is not null and not exists (
      select 1 from public.vehicle_deadlines p where p.id = new.renews_id and p.vehicle_id = new.vehicle_id and p.completed_at is not null) then
      raise exception 'RENEWAL_INVALID' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.completed_at is not null or old.canceled_at is not null then
    raise exception 'DEADLINE_CLOSED' using errcode = 'P0001';
  end if;
  if new.vehicle_id <> old.vehicle_id or new.org_id <> old.org_id or new.kind <> old.kind
     or new.renews_id is distinct from old.renews_id
     or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
    raise exception 'IMMUTABLE_FIELDS' using errcode = 'P0001';
  end if;
  if new.document_id is distinct from old.document_id and new.document_id is not null and not exists (
    select 1 from public.vehicle_documents d where d.id = new.document_id and d.vehicle_id = new.vehicle_id) then
    raise exception 'DOCUMENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if new.completed_at is not null then new.completed_at := now(); new.completed_by := auth.uid(); end if;
  if new.canceled_at is not null then new.canceled_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_deadline_rules before insert or update on public.vehicle_deadlines
  for each row execute function public.tg_deadline_rules();
create trigger trg_audit_deadlines after insert or update on public.vehicle_deadlines
  for each row execute function public.tg_audit();

-- Concluir (e, se informado, renovar) em uma única transação.
create or replace function public.complete_deadline(p_deadline uuid, p_next_due date default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare d public.vehicle_deadlines; v_new uuid;
begin
  select * into d from public.vehicle_deadlines where id = p_deadline for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.can_manage_vehicle(d.vehicle_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if d.completed_at is not null or d.canceled_at is not null then raise exception 'DEADLINE_CLOSED' using errcode = 'P0001'; end if;
  if p_next_due is not null and p_next_due <= d.due_on then raise exception 'NEXT_DUE_BEFORE_CURRENT' using errcode = 'P0001'; end if;
  update public.vehicle_deadlines set completed_at = now() where id = d.id;
  if p_next_due is not null then
    insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on, notes, renews_id)
    values (d.vehicle_id, d.org_id, d.kind, d.title, p_next_due, null, d.id) returning id into v_new;
  end if;
  return v_new;
end $$;

alter table public.vehicle_deadlines enable row level security;
create policy deadlines_select on public.vehicle_deadlines for select to authenticated
  using (public.is_org_member(org_id));
create policy deadlines_insert on public.vehicle_deadlines for insert to authenticated
  with check (public.can_manage_vehicle(vehicle_id));
create policy deadlines_update on public.vehicle_deadlines for update to authenticated
  using (public.can_manage_vehicle(vehicle_id)) with check (public.can_manage_vehicle(vehicle_id));
-- Sem política de delete: prazos não são apagados (cancelamento com motivo).

grant select, insert, update on public.vehicle_deadlines to authenticated;
grant execute on function public.complete_deadline(uuid, date) to authenticated;

-- Notificação de prazo usa o mesmo mecanismo antiduplicação (dedupe_key).
alter table public.notifications add column if not exists deadline_id uuid references public.vehicle_deadlines(id) on delete set null;
