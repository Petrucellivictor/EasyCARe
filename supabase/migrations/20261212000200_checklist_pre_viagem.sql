-- =====================================================================
-- EasyCARe — 0016 Checklist pré-viagem
-- Inspeção visual feita pelo motorista antes de sair. O registro é imutável;
-- o resultado é calculado aqui. Itens com problema avisam os gestores.
-- Os itens são verificações visuais (sem valores técnicos), definidos no app.
-- =====================================================================
alter type public.notification_kind add value if not exists 'vehicle_check';
create type public.trip_check_result as enum ('ok','attention','blocked');

create table public.vehicle_checklists (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references public.vehicles(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  performed_at timestamptz not null default now(),
  km           int check (km is null or (km >= 0 and km <= 9999999)),
  result       public.trip_check_result not null default 'ok',
  items        jsonb not null,
  notes        text check (notes is null or char_length(notes) <= 1000),
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index idx_vchecklists_vehicle on public.vehicle_checklists(vehicle_id, performed_at desc);

create or replace function public.tg_vehicle_checklist_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_keys text[] := '{}'; v_status text; v_fail int := 0; v_att int := 0; v_checked int := 0; v_current int;
begin
  new.org_id := public.vehicle_org(new.vehicle_id);
  new.created_by := auth.uid();
  new.performed_at := now();
  new.created_at := now();
  if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) not between 1 and 40 then
    raise exception 'CHECKLIST_INVALID' using errcode = 'P0001';
  end if;
  for v_item in select * from jsonb_array_elements(new.items) loop
    v_status := v_item->>'status';
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item->>'key', '') !~ '^[a-z][a-z0-9_]{1,39}$'
       or char_length(coalesce(v_item->>'label', '')) not between 1 and 120
       or v_status is null or v_status not in ('ok','attention','fail','na')
       or char_length(coalesce(v_item->>'note', '')) > 300
       or (v_item->>'key') = any(v_keys) then
      raise exception 'CHECKLIST_INVALID' using errcode = 'P0001';
    end if;
    v_keys := v_keys || (v_item->>'key');
    if v_status <> 'na' then v_checked := v_checked + 1; end if;
    if v_status = 'fail' then v_fail := v_fail + 1; elsif v_status = 'attention' then v_att := v_att + 1; end if;
  end loop;
  if v_checked = 0 then raise exception 'CHECKLIST_EMPTY' using errcode = 'P0001'; end if;
  new.result := case when v_fail > 0 then 'blocked' when v_att > 0 then 'attention' else 'ok' end::public.trip_check_result;
  if new.km is not null then
    select current_km into v_current from public.vehicles where id = new.vehicle_id;
    if new.km < coalesce(v_current, 0) then raise exception 'KM_DECREASE' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
create trigger trg_vehicle_checklist_rules before insert on public.vehicle_checklists
  for each row execute function public.tg_vehicle_checklist_rules();
create trigger trg_audit_vehicle_checklists after insert on public.vehicle_checklists
  for each row execute function public.tg_audit();

-- Depois de gravar: atualiza o hodômetro e avisa os gestores se houver problema.
create or replace function public.tg_vehicle_checklist_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_current int; v_label text; v_problems text;
begin
  select current_km, make_name || ' ' || model_name || coalesce(' · ' || plate, '') into v_current, v_label
    from public.vehicles where id = new.vehicle_id;
  if new.km is not null and new.km > coalesce(v_current, 0) then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (new.vehicle_id, new.km, now(), 'manual', new.created_by, 'Checklist pré-viagem');
  end if;
  if new.result <> 'ok' then
    select string_agg(e->>'label', ', ') into v_problems
      from jsonb_array_elements(new.items) e where e->>'status' in ('fail','attention');
    insert into public.notifications(user_id, org_id, vehicle_id, kind, title, body, link, data)
    select m.user_id, new.org_id, new.vehicle_id, 'vehicle_check',
           case when new.result = 'blocked' then 'Checklist com problema: ' else 'Checklist com atenção: ' end || v_label,
           left(coalesce(p.full_name, 'Um motorista') || ' apontou: ' || coalesce(v_problems, '—'), 500),
           '/app/veiculos/' || new.vehicle_id || '/checklist',
           jsonb_build_object('checklist_id', new.id, 'result', new.result)
      from public.organization_members m
      left join public.profiles p on p.id = new.created_by
     where m.org_id = new.org_id and m.role in ('owner','admin','manager')
       and m.user_id is distinct from new.created_by;
  end if;
  return new;
end $$;
create trigger trg_vehicle_checklist_after after insert on public.vehicle_checklists
  for each row execute function public.tg_vehicle_checklist_after();

alter table public.vehicle_checklists enable row level security;
create policy vchecklist_select on public.vehicle_checklists for select to authenticated using (public.is_org_member(org_id));
create policy vchecklist_insert on public.vehicle_checklists for insert to authenticated with check (public.can_log_vehicle(vehicle_id));
-- Sem update/delete: o checklist é um registro do momento da saída.
grant select, insert on public.vehicle_checklists to authenticated;
revoke update, delete on public.vehicle_checklists from authenticated, anon;
