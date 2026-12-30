-- =====================================================================
-- EasyCARe — 0019 Frota e integrações
-- Recursos por plano, motoristas, painel e indicadores da frota, auditoria
-- da conta, API pública com chaves, telemetria (rastreador, OBD-II, viagem
-- pelo celular), assistente de IA, comunicados e relatórios da plataforma.
-- Regras críticas ficam aqui (DT-008); a interface só explica.
-- =====================================================================
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
alter type public.consent_kind add value if not exists 'ai_assistant';

-- ---------- 1. Recursos por plano ------------------------------------------
-- Só responde a membros da conta, à equipe da plataforma ou ao servidor.
create or replace function public.org_has_feature(p_org uuid, p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (auth.uid() is null or public.is_org_member(p_org) or public.is_platform_staff())
     and coalesce(((public.org_current_plan(p_org)).features ->> p_key) = 'true', false);
$$;
revoke execute on function public.org_has_feature(uuid, text) from public, anon;
grant execute on function public.org_has_feature(uuid, text) to authenticated, service_role;

create or replace function public.require_org_feature(p_org uuid, p_key text, p_roles public.org_role[] default null)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_member(p_org, p_roles) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public.org_has_feature(p_org, p_key) then raise exception 'PLAN_FEATURE_REQUIRED: %', p_key using errcode = 'P0001'; end if;
end $$;
revoke execute on function public.require_org_feature(uuid, text, public.org_role[]) from public, anon, authenticated;

-- Contador por minuto para limites de uso (só funções do servidor).
create table public.rate_counters (
  bucket       text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (bucket, window_start)
);
alter table public.rate_counters enable row level security;
revoke all on public.rate_counters from anon, authenticated;

create or replace function public.rate_hit(p_bucket text, p_limit int)
returns int language plpgsql security definer set search_path = '' as $$
declare v_hits int; v_window timestamptz := date_trunc('minute', now());
begin
  insert into public.rate_counters(bucket, window_start, hits) values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_counters.hits + 1
  returning hits into v_hits;
  if v_hits = 1 then
    delete from public.rate_counters where bucket = p_bucket and window_start < v_window - interval '10 minutes';
  end if;
  return p_limit - v_hits; -- negativo = limite excedido
end $$;
revoke execute on function public.rate_hit(text, int) from public, anon, authenticated;

-- ---------- 2. Motoristas ---------------------------------------------------
-- ends_on é o dia em que a pessoa deixou o veículo: a troca pode ser no mesmo dia.
create table public.vehicle_drivers (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  is_primary boolean not null default true,
  starts_on  date not null,
  ends_on    date,
  created_by uuid references public.profiles(id) on delete set null,
  ended_by   uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on),
  constraint vehicle_primary_driver_overlap exclude using gist (vehicle_id with =, daterange(starts_on, ends_on) with &&) where (is_primary),
  constraint vehicle_driver_duplicate exclude using gist (vehicle_id with =, user_id with =, daterange(starts_on, ends_on) with &&)
);
create index idx_vehicle_drivers_org on public.vehicle_drivers(org_id, starts_on desc);
create index idx_vehicle_drivers_user on public.vehicle_drivers(user_id, org_id);
alter table public.vehicle_drivers enable row level security;
create policy vdrivers_select on public.vehicle_drivers for select to authenticated using (public.is_org_member(org_id));
revoke all on public.vehicle_drivers from anon, authenticated;
grant select on public.vehicle_drivers to authenticated;
create trigger trg_audit_vdrivers after insert or update on public.vehicle_drivers for each row execute function public.tg_audit();

-- CNH: só categoria e validade (sem número do documento).
create table public.driver_licenses (
  org_id     uuid not null references public.organizations(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  category   text not null check (category in ('ACC','A','B','C','D','E','AB','AC','AD','AE')),
  expires_on date not null check (expires_on between date '2000-01-01' and date '2100-12-31'),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index idx_driver_licenses_expiry on public.driver_licenses(expires_on);
alter table public.driver_licenses enable row level security;
create policy licenses_select on public.driver_licenses for select to authenticated using (
  (user_id = auth.uid() and public.is_org_member(org_id)) or public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[])
);
revoke all on public.driver_licenses from anon, authenticated;
grant select on public.driver_licenses to authenticated;

create table public.org_fleet_settings (
  org_id                uuid primary key references public.organizations(id) on delete cascade,
  drivers_only_assigned boolean not null default false,
  updated_by            uuid references public.profiles(id) on delete set null,
  updated_at            timestamptz not null default now()
);
alter table public.org_fleet_settings enable row level security;
create policy fleet_settings_select on public.org_fleet_settings for select to authenticated using (public.is_org_member(org_id));
revoke all on public.org_fleet_settings from anon, authenticated;
grant select on public.org_fleet_settings to authenticated;

create or replace function public.br_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Atribui motorista. p_replace encerra o motorista principal atual na data de início.
create or replace function public.assign_vehicle_driver(p_vehicle uuid, p_user uuid, p_primary boolean, p_starts_on date, p_replace boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select org_id into v_org from public.vehicles where id = p_vehicle and archived_at is null for update;
  if v_org is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform public.require_org_feature(v_org, 'drivers', array['owner','admin','manager']::public.org_role[]);
  if not exists (select 1 from public.organization_members m where m.org_id = v_org and m.user_id = p_user and m.role <> 'viewer') then
    raise exception 'DRIVER_NOT_MEMBER' using errcode = 'P0001';
  end if;
  if p_starts_on is null or p_starts_on > public.br_today() + 365 or p_starts_on < date '2000-01-01' then
    raise exception 'DRIVER_DATE_INVALID' using errcode = 'P0001';
  end if;
  if p_primary and p_replace then
    update public.vehicle_drivers set ends_on = p_starts_on, ended_by = auth.uid()
     where vehicle_id = p_vehicle and is_primary and starts_on <= p_starts_on and (ends_on is null or ends_on > p_starts_on);
  end if;
  insert into public.vehicle_drivers(org_id, vehicle_id, user_id, is_primary, starts_on, created_by)
  values (v_org, p_vehicle, p_user, coalesce(p_primary, true), p_starts_on, auth.uid()) returning id into v_id;
  return v_id;
exception when exclusion_violation then
  raise exception 'DRIVER_OVERLAP' using errcode = 'P0001';
end $$;

-- Encerrar é sempre permitido aos gestores, mesmo depois de mudar de plano.
create or replace function public.end_vehicle_driver(p_id uuid, p_ends_on date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.vehicle_drivers; v_end date := coalesce(p_ends_on, public.br_today());
begin
  select * into d from public.vehicle_drivers where id = p_id for update;
  if not found or not public.is_org_member(d.org_id, array['owner','admin','manager']::public.org_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if d.ends_on is not null and d.ends_on <= public.br_today() then raise exception 'DRIVER_PERIOD_CLOSED' using errcode = 'P0001'; end if;
  if v_end > public.br_today() + 365 then raise exception 'DRIVER_DATE_INVALID' using errcode = 'P0001'; end if;
  update public.vehicle_drivers set ends_on = greatest(v_end, starts_on), ended_by = auth.uid() where id = p_id;
end $$;

create or replace function public.set_driver_license(p_org uuid, p_user uuid, p_category text, p_expires_on date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_org_feature(p_org, 'drivers', array['owner','admin','manager']::public.org_role[]);
  if not exists (select 1 from public.organization_members m where m.org_id = p_org and m.user_id = p_user) then
    raise exception 'DRIVER_NOT_MEMBER' using errcode = 'P0001';
  end if;
  insert into public.driver_licenses(org_id, user_id, category, expires_on, updated_by) values (p_org, p_user, p_category, p_expires_on, auth.uid())
  on conflict (org_id, user_id) do update set category = excluded.category, expires_on = excluded.expires_on, updated_by = excluded.updated_by, updated_at = now();
  perform public.write_audit('update', 'driver_licenses', p_user::text, p_org, jsonb_build_object('category', p_category, 'expires_on', p_expires_on));
end $$;

create or replace function public.set_drivers_only_assigned(p_org uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_on then perform public.require_org_feature(p_org, 'drivers', array['owner','admin','manager']::public.org_role[]);
  elsif not public.is_org_member(p_org, array['owner','admin','manager']::public.org_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.org_fleet_settings(org_id, drivers_only_assigned, updated_by) values (p_org, p_on, auth.uid())
  on conflict (org_id) do update set drivers_only_assigned = excluded.drivers_only_assigned, updated_by = excluded.updated_by, updated_at = now();
  perform public.write_audit('update', 'org_fleet_settings', p_org::text, p_org, jsonb_build_object('drivers_only_assigned', p_on));
end $$;

-- Quem sai da conta deixa os veículos, e a CNH dela é apagada.
create or replace function public.tg_member_left_fleet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.vehicle_drivers set ends_on = greatest(public.br_today(), starts_on), ended_by = auth.uid()
   where org_id = old.org_id and user_id = old.user_id and (ends_on is null or ends_on > public.br_today())
     and exists (select 1 from public.organizations o where o.id = old.org_id)
     and exists (select 1 from public.profiles p where p.id = old.user_id);
  delete from public.driver_licenses where org_id = old.org_id and user_id = old.user_id;
  return old;
end $$;
create trigger trg_member_left_fleet after delete on public.organization_members for each row execute function public.tg_member_left_fleet();

-- Regra opcional da conta: motorista só registra nos veículos atribuídos a ele.
-- Padrão desligado (comportamento atual) e sem efeito se o plano não tem motoristas.
create or replace function public.can_log_vehicle(p_vehicle uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_org_member(public.vehicle_org(p_vehicle), array['owner','admin','manager']::public.org_role[])
      or (public.is_org_member(public.vehicle_org(p_vehicle), array['driver']::public.org_role[])
          and (not exists (select 1 from public.org_fleet_settings s where s.org_id = public.vehicle_org(p_vehicle) and s.drivers_only_assigned)
               or not public.org_has_feature(public.vehicle_org(p_vehicle), 'drivers')
               or exists (select 1 from public.vehicle_drivers d where d.vehicle_id = p_vehicle and d.user_id = auth.uid()
                            and d.org_id = public.vehicle_org(p_vehicle)
                            and d.starts_on <= public.br_today() and (d.ends_on is null or d.ends_on > public.br_today()))));
$$;

-- ---------- 3. Painel da frota ----------------------------------------------
-- Uma linha por veículo, em uma consulta. Função interna: quem chama já checou acesso e plano.
-- Custo por km: custos desde a primeira leitura dos últimos 12 meses ÷ km rodada desde ela.
-- Só aparece com pelo menos 30 dias e 300 km acompanhados.
create or replace function public.fleet_rows(p_org uuid)
returns table (id uuid, vehicle_type public.vehicle_type, make_name text, model_name text, model_year int, plate text,
  current_km int, km_updated_at timestamptz, overdue int, urgent int, soon int, scheduled int, ok int, needs_baseline int,
  next_name text, next_status public.maintenance_status, next_date date, next_days int, next_km int,
  driver_id uuid, driver_name text, in_workshop boolean, workshop_status public.service_order_status,
  check_result public.trip_check_result, check_at timestamptz,
  maintenance_cents bigint, fuel_cents bigint, tracked_km int, tracked_since date, tracked_cents bigint, cost_per_km_cents numeric)
language sql stable security definer set search_path = '' as $$
  with v as (select * from public.vehicles x where x.org_id = p_org and x.archived_at is null),
  sc as (
    select s.vehicle_id,
      count(*) filter (where s.status = 'overdue')::int as overdue, count(*) filter (where s.status = 'urgent')::int as urgent,
      count(*) filter (where s.status = 'soon')::int as soon, count(*) filter (where s.status = 'scheduled')::int as scheduled,
      count(*) filter (where s.status = 'ok')::int as ok, count(*) filter (where s.status = 'needs_baseline')::int as needs_baseline
    from public.maintenance_schedules s join v on v.id = s.vehicle_id where s.is_enabled group by s.vehicle_id),
  nx as (
    select distinct on (s.vehicle_id) s.vehicle_id, c.name, s.status, s.estimated_due_date, s.remaining_days, s.remaining_km
    from public.maintenance_schedules s join v on v.id = s.vehicle_id join public.maintenance_catalog c on c.id = s.catalog_id
    where s.is_enabled and s.status in ('overdue','urgent','soon','scheduled','ok')
    order by s.vehicle_id, array_position(array['overdue','urgent','soon','scheduled','ok']::public.maintenance_status[], s.status), s.estimated_due_date nulls last),
  dr as (
    select distinct on (d.vehicle_id) d.vehicle_id, d.user_id, p.full_name
    from public.vehicle_drivers d join v on v.id = d.vehicle_id join public.profiles p on p.id = d.user_id
    where d.org_id = p_org and d.starts_on <= public.br_today() and (d.ends_on is null or d.ends_on > public.br_today())
    order by d.vehicle_id, d.is_primary desc, d.starts_on desc),
  so as (
    select distinct on (o.vehicle_id) o.vehicle_id, o.status from public.service_orders o join v on v.id = o.vehicle_id
    where o.status in ('received','diagnosing','awaiting_approval','awaiting_parts','in_service','testing','completed','ready_for_pickup')
    order by o.vehicle_id, o.updated_at desc),
  ck as (
    select distinct on (k.vehicle_id) k.vehicle_id, k.result, k.performed_at from public.vehicle_checklists k join v on v.id = k.vehicle_id
    order by k.vehicle_id, k.performed_at desc),
  bs as (
    select distinct on (r.vehicle_id) r.vehicle_id, r.km, (r.read_at at time zone 'America/Sao_Paulo')::date as since
    from public.vehicle_odometer_readings r join v on v.id = r.vehicle_id
    where r.read_at >= now() - interval '365 days' order by r.vehicle_id, r.read_at, r.km),
  mt as (
    select r.vehicle_id, sum(r.total_cost_cents)::bigint as total, coalesce(sum(r.total_cost_cents) filter (where r.performed_at >= b.since), 0)::bigint as tracked
    from public.maintenance_records r join v on v.id = r.vehicle_id left join bs b on b.vehicle_id = r.vehicle_id
    where r.voided_at is null and r.performed_at >= public.br_today() - 365 group by r.vehicle_id),
  fu as (
    select f.vehicle_id, sum(f.total_cents)::bigint as total, coalesce(sum(f.total_cents) filter (where f.filled_at >= b.since), 0)::bigint as tracked
    from public.fuel_logs f join v on v.id = f.vehicle_id left join bs b on b.vehicle_id = f.vehicle_id
    where f.voided_at is null and f.filled_at >= public.br_today() - 365 group by f.vehicle_id)
  select v.id, v.vehicle_type, v.make_name, v.model_name, v.model_year, v.plate, v.current_km, v.current_km_updated_at,
    coalesce(sc.overdue, 0), coalesce(sc.urgent, 0), coalesce(sc.soon, 0), coalesce(sc.scheduled, 0), coalesce(sc.ok, 0), coalesce(sc.needs_baseline, 0),
    nx.name, nx.status, nx.estimated_due_date, nx.remaining_days, nx.remaining_km,
    dr.user_id, dr.full_name, so.vehicle_id is not null, so.status, ck.result, ck.performed_at,
    coalesce(mt.total, 0), coalesce(fu.total, 0), greatest(v.current_km - bs.km, 0), bs.since,
    coalesce(mt.tracked, 0) + coalesce(fu.tracked, 0),
    case when bs.since <= public.br_today() - 30 and v.current_km - bs.km >= 300 and coalesce(mt.tracked, 0) + coalesce(fu.tracked, 0) > 0
         then round((coalesce(mt.tracked, 0) + coalesce(fu.tracked, 0))::numeric / (v.current_km - bs.km), 2) end
  from v left join sc on sc.vehicle_id = v.id left join nx on nx.vehicle_id = v.id left join dr on dr.vehicle_id = v.id
    left join so on so.vehicle_id = v.id left join ck on ck.vehicle_id = v.id left join bs on bs.vehicle_id = v.id
    left join mt on mt.vehicle_id = v.id left join fu on fu.vehicle_id = v.id
  order by v.make_name, v.model_name, v.id;
$$;
revoke execute on function public.fleet_rows(uuid) from public, anon, authenticated;

create or replace function public.fleet_dashboard(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_vehicles jsonb; v_queue jsonb; v_months jsonb;
begin
  perform public.require_org_feature(p_org, 'fleet_dashboard');
  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into v_vehicles from public.fleet_rows(p_org) r;

  -- Fila: manutenções vencidas/urgentes e prazos vencidos ou a até 7 dias.
  select coalesce(jsonb_agg(to_jsonb(q) order by q.days nulls last), '[]'::jsonb) into v_queue from (
    select * from (
      select 'maintenance' as kind, s.id, v.id as vehicle_id, v.make_name || ' ' || v.model_name as vehicle, v.plate, c.name as title,
             s.status::text as status, s.remaining_days as days, s.remaining_km as km, s.estimated_due_date as due_on
        from public.maintenance_schedules s join public.vehicles v on v.id = s.vehicle_id join public.maintenance_catalog c on c.id = s.catalog_id
       where v.org_id = p_org and v.archived_at is null and s.is_enabled and s.status in ('overdue','urgent')
      union all
      select 'deadline', d.id, v.id, v.make_name || ' ' || v.model_name, v.plate, d.title,
             case when d.due_on < public.br_today() then 'overdue' else 'urgent' end, d.due_on - public.br_today(), null, d.due_on
        from public.vehicle_deadlines d join public.vehicles v on v.id = d.vehicle_id
       where v.org_id = p_org and v.archived_at is null and d.completed_at is null and d.canceled_at is null and d.due_on <= public.br_today() + 7
    ) u order by u.days nulls last limit 300) q;

  select jsonb_agg(jsonb_build_object('month', m.month, 'labor_cents', coalesce(r.labor, 0), 'parts_cents', coalesce(r.parts, 0), 'fuel_cents', coalesce(f.fuel, 0)) order by m.month)
    into v_months
  from (select (date_trunc('month', public.br_today()) - make_interval(months => g))::date as month from generate_series(0, 11) g) m
  left join (select date_trunc('month', performed_at)::date as month, sum(labor_cost_cents)::bigint as labor, sum(parts_cost_cents)::bigint as parts
               from public.maintenance_records where org_id = p_org and voided_at is null and performed_at >= public.br_today() - 400 group by 1) r on r.month = m.month
  left join (select date_trunc('month', filled_at)::date as month, sum(total_cents)::bigint as fuel
               from public.fuel_logs where org_id = p_org and voided_at is null and filled_at >= public.br_today() - 400 group by 1) f on f.month = m.month;
  return jsonb_build_object('vehicles', v_vehicles, 'queue', v_queue, 'months', v_months);
end $$;

create or replace function public.fleet_export(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_org_feature(p_org, 'report_export', array['owner','admin','manager']::public.org_role[]);
  return (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from public.fleet_rows(p_org) r);
end $$;

-- Indicadores (12 meses). Devolve também o tamanho da amostra: a tela esconde o que não tem base.
create or replace function public.fleet_kpis(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_services int; v_plan int; v_cycles int; v_on_time int; v_km bigint; v_cents bigint; v_vehicles int;
begin
  perform public.require_org_feature(p_org, 'kpis', array['owner','admin','manager']::public.org_role[]);
  -- "Do plano": serviço que inclui ao menos um item com intervalo configurado no veículo.
  select count(*), count(*) filter (where exists (
           select 1 from public.maintenance_record_items i join public.maintenance_schedules s on s.vehicle_id = r.vehicle_id and s.catalog_id = i.catalog_id
            where i.record_id = r.id and s.interval_id is not null))
    into v_services, v_plan
    from public.maintenance_records r join public.vehicles v on v.id = r.vehicle_id and v.archived_at is null
   where r.org_id = p_org and r.voided_at is null and r.performed_at >= public.br_today() - 365;
  -- "No prazo": repetição do serviço dentro do intervalo configurado (km e tempo).
  with ev as (
    select r.vehicle_id, i.catalog_id, r.performed_at, r.km,
           lag(r.performed_at) over w as prev_at, lag(r.km) over w as prev_km
      from public.maintenance_records r join public.maintenance_record_items i on i.record_id = r.id
     where r.org_id = p_org and r.voided_at is null
    window w as (partition by r.vehicle_id, i.catalog_id order by r.performed_at, r.km)),
  cy as (
    select ev.*, case when v.severe_usage then coalesce(iv.severe_km_interval, iv.km_interval) else iv.km_interval end as kmi,
           case when v.severe_usage then coalesce(iv.severe_months_interval, iv.months_interval) else iv.months_interval end as moi
      from ev join public.vehicles v on v.id = ev.vehicle_id and v.archived_at is null
      join public.maintenance_schedules s on s.vehicle_id = ev.vehicle_id and s.catalog_id = ev.catalog_id and s.is_enabled
      join public.maintenance_intervals iv on iv.id = s.interval_id
     where ev.prev_at is not null and ev.performed_at >= public.br_today() - 365)
  select count(*), count(*) filter (where (kmi is null or km - prev_km <= kmi) and (moi is null or performed_at <= prev_at + make_interval(months => moi)))
    into v_cycles, v_on_time from cy;
  select coalesce(sum(tracked_km), 0), coalesce(sum(tracked_cents), 0), count(*) into v_km, v_cents, v_vehicles
    from public.fleet_rows(p_org) where cost_per_km_cents is not null;
  return jsonb_build_object('services', v_services, 'plan_services', v_plan, 'cycles', v_cycles, 'on_time', v_on_time,
    'cost_km', v_km, 'cost_cents', v_cents, 'cost_vehicles', v_vehicles);
end $$;

-- ---------- 4. Auditoria da conta -------------------------------------------
create or replace function public.org_audit_feed(p_org uuid, p_entity text default null, p_actor uuid default null, p_from date default null, p_to date default null, p_before bigint default null, p_limit int default 50)
returns table (id bigint, created_at timestamptz, actor_id uuid, actor_name text, action text, entity_type text, entity_id text, subject text, vehicle_label text, metadata jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_org_feature(p_org, 'audit', array['owner','admin']::public.org_role[]);
  return query
  with l as (
    select a.* from public.audit_logs a
     where a.org_id = p_org and (p_entity is null or a.entity_type = p_entity) and (p_actor is null or a.actor_id = p_actor)
       and (p_from is null or a.created_at >= (p_from::timestamp at time zone 'America/Sao_Paulo'))
       and (p_to is null or a.created_at < ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo'))
       and (p_before is null or a.id < p_before)
     order by a.id desc limit least(greatest(coalesce(p_limit, 50), 1), 200)),
  x as (
    select l.*,
      coalesce(mr.title, dl.title, du.full_name, lu.full_name, ts.name, ak.name) as subj,
      coalesce(case when l.entity_type = 'vehicles' then nullif(l.entity_id, '')::uuid end, mr.vehicle_id, dl.vehicle_id, fl.vehicle_id, vc.vehicle_id, vd.vehicle_id, ts.vehicle_id) as vid
    from l
    left join public.maintenance_records mr on l.entity_type = 'maintenance_records' and mr.id::text = l.entity_id
    left join public.vehicle_deadlines dl on l.entity_type = 'vehicle_deadlines' and dl.id::text = l.entity_id
    left join public.fuel_logs fl on l.entity_type = 'fuel_logs' and fl.id::text = l.entity_id
    left join public.vehicle_checklists vc on l.entity_type = 'vehicle_checklists' and vc.id::text = l.entity_id
    left join public.vehicle_drivers vd on l.entity_type = 'vehicle_drivers' and vd.id::text = l.entity_id
    left join public.profiles du on du.id = vd.user_id
    left join public.profiles lu on l.entity_type = 'driver_licenses' and lu.id::text = l.entity_id
    left join public.telemetry_sources ts on l.entity_type = 'telemetry_sources' and ts.id::text = l.entity_id
    left join public.org_api_keys ak on l.entity_type = 'org_api_keys' and ak.id::text = l.entity_id)
  select x.id, x.created_at, x.actor_id, p.full_name, x.action, x.entity_type, x.entity_id, x.subj,
         v.make_name || ' ' || v.model_name || coalesce(' · ' || v.plate, ''), x.metadata
    from x left join public.profiles p on p.id = x.actor_id left join public.vehicles v on v.id = x.vid and v.org_id = p_org
   order by x.id desc;
end $$;

-- ---------- 5. API pública --------------------------------------------------
create table public.org_api_keys (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 2 and 60),
  prefix       text not null check (prefix ~ '^ec_live_[A-Za-z0-9]{8}$'),
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'), -- só o SHA-256
  scopes       text[] not null check (cardinality(scopes) > 0 and scopes <@ array['read','write:odometer']),
  rate_limit   int not null default 60 check (rate_limit between 1 and 600), -- por minuto
  expires_at   timestamptz not null,
  last_used_at timestamptz,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  revoked_by   uuid references public.profiles(id) on delete set null
);
create index idx_api_keys_org on public.org_api_keys(org_id, created_at desc);
alter table public.org_api_keys enable row level security;
create policy api_keys_select on public.org_api_keys for select to authenticated using (public.is_org_member(org_id, array['owner','admin']::public.org_role[]));
revoke all on public.org_api_keys from anon, authenticated;
-- key_hash fica de fora: nem o titular lê
grant select (id, org_id, name, prefix, scopes, rate_limit, expires_at, last_used_at, created_by, created_at, revoked_at, revoked_by) on public.org_api_keys to authenticated;

create or replace function public.create_api_key(p_org uuid, p_name text, p_scopes text[], p_days int, p_prefix text, p_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.require_org_feature(p_org, 'api', array['owner','admin']::public.org_role[]);
  if p_days is null or p_days not between 1 and 730 then raise exception 'API_KEY_EXPIRY_INVALID' using errcode = 'P0001'; end if;
  perform 1 from public.organizations where id = p_org for update;
  if (select count(*) from public.org_api_keys where org_id = p_org and revoked_at is null and expires_at > now()) >= 10 then
    raise exception 'API_KEY_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.org_api_keys(org_id, name, prefix, key_hash, scopes, expires_at, created_by)
  values (p_org, trim(p_name), p_prefix, p_hash, p_scopes, now() + make_interval(days => p_days), auth.uid()) returning id into v_id;
  perform public.write_audit('insert', 'org_api_keys', v_id::text, p_org, jsonb_build_object('scopes', p_scopes));
  return v_id;
end $$;

create or replace function public.revoke_api_key(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.org_api_keys where id = p_id;
  if v_org is null or not public.is_org_member(v_org, array['owner','admin']::public.org_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.org_api_keys set revoked_at = now(), revoked_by = auth.uid() where id = p_id and revoked_at is null;
  if found then perform public.write_audit('revoke', 'org_api_keys', p_id::text, v_org); end if;
end $$;

-- Valida a chave, o plano, o escopo e o limite. Só o servidor chama.
create or replace function public.api_authenticate(p_hash text, p_scope text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.org_api_keys; v_left int;
begin
  select * into k from public.org_api_keys where key_hash = p_hash;
  if not found or k.revoked_at is not null then return jsonb_build_object('ok', false, 'code', 'invalid_key'); end if;
  if k.expires_at <= now() then return jsonb_build_object('ok', false, 'code', 'expired_key'); end if;
  v_left := public.rate_hit('key:' || k.id, k.rate_limit);
  if v_left < 0 then return jsonb_build_object('ok', false, 'code', 'rate_limited', 'limit', k.rate_limit, 'remaining', 0); end if;
  if not public.org_has_feature(k.org_id, 'api') then return jsonb_build_object('ok', false, 'code', 'plan_required', 'limit', k.rate_limit, 'remaining', v_left); end if;
  if not (p_scope = any (k.scopes)) then return jsonb_build_object('ok', false, 'code', 'insufficient_scope', 'limit', k.rate_limit, 'remaining', v_left); end if;
  if k.last_used_at is null or k.last_used_at < now() - interval '1 minute' then
    update public.org_api_keys set last_used_at = now() where id = k.id;
  end if;
  return jsonb_build_object('ok', true, 'key_id', k.id, 'org_id', k.org_id, 'limit', k.rate_limit, 'remaining', v_left);
end $$;

create or replace function public.api_add_odometer(p_key uuid, p_vehicle uuid, p_km int, p_read_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.org_api_keys; v public.vehicles; v_at timestamptz := coalesce(p_read_at, now()); v_id bigint;
begin
  select * into k from public.org_api_keys where id = p_key and revoked_at is null and expires_at > now() and 'write:odometer' = any (scopes);
  if not found then return jsonb_build_object('ok', false, 'code', 'invalid_key'); end if;
  select * into v from public.vehicles where id = p_vehicle and org_id = k.org_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v.archived_at is not null then return jsonb_build_object('ok', false, 'code', 'vehicle_archived'); end if;
  if v_at > now() + interval '5 minutes' then return jsonb_build_object('ok', false, 'code', 'future_date'); end if;
  if p_km < v.current_km then return jsonb_build_object('ok', false, 'code', 'km_decrease', 'current_km', v.current_km); end if;
  -- mesmo limite plausível da telemetria: a km não volta atrás, então um erro de digitação seria permanente
  if p_km - v.current_km > 200 + greatest(extract(epoch from (now() - v.current_km_updated_at)) / 3600.0, 0) * 130 then
    return jsonb_build_object('ok', false, 'code', 'implausible', 'current_km', v.current_km);
  end if;
  insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, note)
  values (v.id, p_km, least(v_at, now()), 'import', left('API: ' || k.name, 500)) returning id into v_id;
  return jsonb_build_object('ok', true, 'reading_id', v_id, 'km', p_km, 'previous_km', v.current_km, 'read_at', least(v_at, now()));
end $$;

-- ---------- 6. Quilometragem automática -------------------------------------
alter table public.telemetry_sources
  add column org_id uuid references public.organizations(id) on delete cascade,
  add column name text check (name is null or char_length(name) between 2 and 80),
  add column token_prefix text,
  add column token_hash text unique check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  add column pending_km numeric(6,3) not null default 0 check (pending_km >= 0 and pending_km < 1), -- fração ainda não lançada
  add column last_event_at timestamptz,
  add column disabled_by uuid references public.profiles(id) on delete set null;
update public.telemetry_sources t set org_id = v.org_id from public.vehicles v where v.id = t.vehicle_id;
alter table public.telemetry_sources alter column org_id set not null;
create index idx_telemetry_vehicle on public.telemetry_sources(vehicle_id, created_at desc);
create unique index uq_telemetry_phone on public.telemetry_sources(vehicle_id, created_by) where kind = 'phone_gps';

-- Antes um gestor podia ligar uma fonte sem consentimento. Agora só pelas funções abaixo.
drop policy telemetry_all on public.telemetry_sources;
create policy telemetry_select on public.telemetry_sources for select to authenticated using (public.is_org_member(org_id));
revoke all on public.telemetry_sources from anon, authenticated;
grant select (id, org_id, vehicle_id, kind, provider, name, enabled, consent_id, token_prefix, last_event_at, created_by, created_at, disabled_at, disabled_by) on public.telemetry_sources to authenticated;

create table public.telemetry_events (
  id              bigint generated always as identity primary key,
  source_id       uuid not null references public.telemetry_sources(id) on delete cascade,
  org_id          uuid not null references public.organizations(id) on delete cascade,
  vehicle_id      uuid not null references public.vehicles(id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  odometer_km     numeric(10,3),
  distance_km     numeric(8,3),
  started_at      timestamptz,
  ended_at        timestamptz not null,
  status          text not null check (status in ('applied','rejected')),
  code            text,          -- motivo da recusa
  added_km        int not null default 0,
  km_after        int not null,
  recorded_by     uuid references public.profiles(id) on delete set null,
  received_at     timestamptz not null default now(),
  unique (source_id, idempotency_key),
  check (num_nonnulls(odometer_km, distance_km) = 1)
);
create index idx_telemetry_events_vehicle on public.telemetry_events(vehicle_id, received_at desc);
alter table public.telemetry_events enable row level security;
create policy tevents_select on public.telemetry_events for select to authenticated using (public.is_org_member(org_id));
revoke all on public.telemetry_events from anon, authenticated;
grant select on public.telemetry_events to authenticated;

create or replace function public.record_location_consent(p_version text, p_granted boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.consents(user_id, kind, version, granted) values (auth.uid(), 'location_tracking', left(p_version, 40), p_granted) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.record_location_consent(text, boolean) from public, anon, authenticated;

-- Rastreador, OBD-II ou API de montadora: token próprio (só o hash fica aqui).
create or replace function public.create_telemetry_source(p_vehicle uuid, p_kind public.odometer_source, p_name text, p_prefix text, p_hash text, p_consent_version text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_org uuid := public.vehicle_org(p_vehicle);
begin
  if not public.can_manage_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_kind not in ('obd2','tracker','oem_api') then raise exception 'TELEMETRY_KIND_INVALID' using errcode = 'P0001'; end if;
  if coalesce(p_consent_version, '') = '' then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  perform 1 from public.vehicles where id = p_vehicle for update;
  if (select count(*) from public.telemetry_sources where vehicle_id = p_vehicle and enabled and kind <> 'phone_gps') >= 3 then
    raise exception 'TELEMETRY_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.telemetry_sources(vehicle_id, org_id, kind, name, token_prefix, token_hash, enabled, consent_id, created_by)
  values (p_vehicle, v_org, p_kind, trim(p_name), p_prefix, p_hash, true, public.record_location_consent(p_consent_version, true), auth.uid()) returning id into v_id;
  perform public.write_audit('insert', 'telemetry_sources', v_id::text, v_org, jsonb_build_object('kind', p_kind));
  return v_id;
end $$;

-- Viagem pelo celular: a autorização é de cada pessoa, por veículo.
create or replace function public.enable_phone_gps(p_vehicle uuid, p_consent_version text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_org uuid := public.vehicle_org(p_vehicle);
begin
  if not public.can_log_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if coalesce(p_consent_version, '') = '' then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.telemetry_sources(vehicle_id, org_id, kind, name, enabled, consent_id, created_by)
  values (p_vehicle, v_org, 'phone_gps', 'Viagem pelo celular', true, public.record_location_consent(p_consent_version, true), auth.uid())
  on conflict (vehicle_id, created_by) where kind = 'phone_gps'
  do update set enabled = true, consent_id = excluded.consent_id, disabled_at = null, disabled_by = null
  returning id into v_id;
  perform public.write_audit('enable', 'telemetry_sources', v_id::text, v_org, jsonb_build_object('kind', 'phone_gps'));
  return v_id;
end $$;

-- Liga/desliga. Religar exige novo aceite. Desligar a última fonte própria registra a revogação.
create or replace function public.set_telemetry_source(p_id uuid, p_enabled boolean, p_consent_version text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.telemetry_sources;
begin
  select * into s from public.telemetry_sources where id = p_id for update;
  if not found or not (public.can_manage_vehicle(s.vehicle_id) or (s.created_by = auth.uid() and public.is_org_member(s.org_id))) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if s.enabled = p_enabled then return; end if;
  if p_enabled then
    if coalesce(p_consent_version, '') = '' then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
    if s.kind = 'phone_gps' and s.created_by is distinct from auth.uid() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
    update public.telemetry_sources set enabled = true, disabled_at = null, disabled_by = null,
      consent_id = public.record_location_consent(p_consent_version, true) where id = p_id;
  else
    update public.telemetry_sources set enabled = false, disabled_at = now(), disabled_by = auth.uid() where id = p_id;
    if s.created_by = auth.uid() and not exists (select 1 from public.telemetry_sources o where o.created_by = auth.uid() and o.enabled) then
      perform public.record_location_consent(coalesce((select c.version from public.consents c where c.id = s.consent_id), 'n/d'), false);
    end if;
  end if;
  perform public.write_audit(case when p_enabled then 'enable' else 'disable' end, 'telemetry_sources', p_id::text, s.org_id, jsonb_build_object('kind', s.kind));
end $$;

-- Núcleo: valida, evita repetição e lança a leitura. Função interna.
-- Limite plausível: 200 km + 130 km por hora desde a última leitura (e 2.000 km por envio de distância).
create or replace function public.telemetry_apply(p_source uuid, p_idem text, p_odometer numeric, p_distance numeric, p_started timestamptz, p_ended timestamptz, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.telemetry_sources; v public.vehicles; e public.telemetry_events;
  v_end timestamptz := coalesce(p_ended, now()); v_code text; v_new int; v_total numeric; v_base int; v_hours numeric; v_pending numeric; v_reading boolean := false;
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
    if p_started is not null and (p_started >= v_end or p_started < v_end - interval '48 hours'
        or p_distance > 1 + extract(epoch from (v_end - p_started)) / 3600.0 * 160) then v_code := 'implausible';
    elsif p_distance > 2000 or (p_started is null and p_distance > 200 + v_hours * 130) then v_code := 'implausible'; end if;
    -- Se outra leitura (painel, rastreador) entrou depois do início do trajeto, soma sobre a km do início
    -- para não contar o mesmo trecho duas vezes.
    v_base := v.current_km;
    if p_started is not null and v.current_km_updated_at > p_started then
      select r.km into v_base from public.vehicle_odometer_readings r where r.vehicle_id = v.id and r.read_at <= p_started order by r.read_at desc, r.id desc limit 1;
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
revoke execute on function public.telemetry_apply(uuid, text, numeric, numeric, timestamptz, timestamptz, uuid) from public, anon, authenticated;

create or replace function public.ingest_telemetry(p_hash text, p_idem text, p_odometer numeric, p_distance numeric, p_started timestamptz default null, p_ended timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.telemetry_sources;
begin
  select * into s from public.telemetry_sources where token_hash = p_hash;
  if not found then return jsonb_build_object('ok', false, 'code', 'invalid_token'); end if;
  if public.rate_hit('src:' || s.id, 30) < 0 then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  if not s.enabled then return jsonb_build_object('ok', false, 'code', 'source_disabled'); end if;
  return public.telemetry_apply(s.id, p_idem, p_odometer, p_distance, p_started, p_ended, null);
end $$;

-- Recebe só a distância e os horários. Coordenadas nunca chegam ao servidor.
create or replace function public.record_phone_trip(p_vehicle uuid, p_idem text, p_distance numeric, p_started timestamptz, p_ended timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_source uuid;
begin
  if not public.can_log_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select id into v_source from public.telemetry_sources where vehicle_id = p_vehicle and created_by = auth.uid() and kind = 'phone_gps' and enabled;
  if v_source is null then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  if p_started is null or p_ended is null then return jsonb_build_object('ok', false, 'code', 'invalid_request'); end if;
  if public.rate_hit('trip:' || auth.uid(), 10) < 0 then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  return public.telemetry_apply(v_source, p_idem, null, p_distance, p_started, p_ended, auth.uid());
end $$;

-- ---------- 7. Assistente de IA ---------------------------------------------
create table public.ai_consultations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete set null,
  symptom    text not null check (char_length(symptom) between 10 and 1500),
  alerts     text[] not null default '{}',
  answer     jsonb not null,
  model      text not null,
  created_at timestamptz not null default now()
);
create index idx_ai_vehicle on public.ai_consultations(vehicle_id, created_at desc);
alter table public.ai_consultations enable row level security;
create policy ai_select on public.ai_consultations for select to authenticated using (public.is_org_member(org_id));
create policy ai_delete on public.ai_consultations for delete to authenticated
  using ((user_id = auth.uid() and public.is_org_member(org_id)) or public.is_org_member(org_id, array['owner','admin']::public.org_role[]));
revoke all on public.ai_consultations from anon, authenticated;
grant select, delete on public.ai_consultations to authenticated;

create table public.ai_usage_daily (
  org_id uuid not null references public.organizations(id) on delete cascade,
  day    date not null,
  used   int not null default 0,
  primary key (org_id, day)
);
alter table public.ai_usage_daily enable row level security;
create policy ai_usage_select on public.ai_usage_daily for select to authenticated using (public.is_org_member(org_id));
revoke all on public.ai_usage_daily from anon, authenticated;
grant select on public.ai_usage_daily to authenticated;

create or replace function public.ai_daily_limit() returns int language sql immutable set search_path = '' as $$ select 10 $$;

create or replace function public.ai_consented() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.granted from public.consents c where c.user_id = auth.uid() and c.kind::text = 'ai_assistant' order by c.created_at desc limit 1), false);
$$;

-- Reserva uma consulta do dia (por conta). Apagar o histórico não devolve o limite.
create or replace function public.ai_reserve(p_vehicle uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.vehicle_org(p_vehicle); v_used int;
begin
  if not public.can_log_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public.ai_consented() then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.ai_usage_daily(org_id, day, used) values (v_org, public.br_today(), 1)
  on conflict (org_id, day) do update set used = public.ai_usage_daily.used + 1 returning used into v_used;
  if v_used > public.ai_daily_limit() then raise exception 'AI_DAILY_LIMIT' using errcode = 'P0001'; end if;
  return public.ai_daily_limit() - v_used;
end $$;

-- Devolve a reserva quando o provedor falhou (só o servidor).
create or replace function public.ai_refund(p_org uuid) returns void language sql security definer set search_path = '' as $$
  update public.ai_usage_daily set used = greatest(used - 1, 0) where org_id = p_org and day = public.br_today();
$$;

-- ---------- 8. Administração -------------------------------------------------
create table public.platform_announcements (
  id         uuid primary key,   -- gerado na tela de confirmação: repetir o envio não duplica
  title      text not null check (char_length(trim(title)) between 3 and 120),
  body       text not null check (char_length(trim(body)) between 5 and 1000),
  link       text check (link is null or link ~ '^/app(/[A-Za-z0-9/_?=&-]*)?$'),
  segment    text not null check (segment in ('all','owners','workshops','plan')),
  plan_code  text,
  recipients int not null,
  created_by uuid references public.profiles(id) on delete set null,
  sent_at    timestamptz not null default now(),
  check ((segment = 'plan') = (plan_code is not null))
);
alter table public.platform_announcements enable row level security;
create policy announcements_select on public.platform_announcements for select to authenticated using (public.is_platform_staff(array['admin','support']::public.platform_role[]));
revoke all on public.platform_announcements from anon, authenticated;
grant select on public.platform_announcements to authenticated;

create or replace function public.announcement_recipients(p_segment text, p_plan text)
returns table (user_id uuid) language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.deleted_at is null and case p_segment
    when 'all' then true
    when 'owners' then exists (select 1 from public.organizations o where o.owner_id = p.id and exists (select 1 from public.vehicles v where v.org_id = o.id and v.archived_at is null))
    when 'workshops' then exists (select 1 from public.workshop_employees e where e.user_id = p.id and e.is_active)
    when 'plan' then exists (select 1 from public.organization_members m where m.user_id = p.id and (public.org_current_plan(m.org_id)).code = p_plan)
    else false end;
$$;
revoke execute on function public.announcement_recipients(text, text) from public, anon, authenticated;

create or replace function public.admin_announcement_audience(p_segment text, p_plan text default null)
returns int language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (select count(*)::int from public.announcement_recipients(p_segment, p_plan));
end $$;

create or replace function public.admin_send_announcement(p_id uuid, p_title text, p_body text, p_link text, p_segment text, p_plan text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_segment = 'plan' and not exists (select 1 from public.subscription_plans where code = p_plan) then raise exception 'PLAN_NOT_FOUND'; end if;
  insert into public.platform_announcements(id, title, body, link, segment, plan_code, recipients, created_by)
  values (p_id, trim(p_title), trim(p_body), nullif(p_link, ''), p_segment, case when p_segment = 'plan' then p_plan end, 0, auth.uid());
  insert into public.notifications(user_id, kind, title, body, link, dedupe_key, data)
  select r.user_id, 'system', trim(p_title), trim(p_body), coalesce(nullif(p_link, ''), '/app/notificacoes'), 'announcement:' || p_id || ':' || r.user_id, jsonb_build_object('announcement_id', p_id)
    from public.announcement_recipients(p_segment, p_plan) r;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'ANNOUNCEMENT_EMPTY' using errcode = 'P0001'; end if;
  update public.platform_announcements set recipients = v_n where id = p_id;
  perform public.write_audit('announcement.sent', 'platform_announcements', p_id::text, null, jsonb_build_object('segment', p_segment, 'plan', p_plan, 'recipients', v_n));
  return v_n;
exception when unique_violation then
  raise exception 'ANNOUNCEMENT_ALREADY_SENT' using errcode = 'P0001';
end $$;

create or replace function public.admin_delivery_stats(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'channels', (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from (
      select d.channel, count(*) filter (where d.status = 'sent')::int as sent, count(*) filter (where d.status = 'failed')::int as failed,
             count(*) filter (where d.status = 'skipped')::int as skipped, count(*) filter (where d.status = 'pending')::int as pending
        from public.notification_deliveries d where d.created_at >= v_from and d.channel in ('email','push') group by d.channel order by d.channel) c),
    'errors', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select d.channel, regexp_replace(left(coalesce(d.last_error, 'Sem detalhe'), 160), '[^[:space:]]+@[^[:space:]]+', '[e-mail]', 'g') as message, count(*)::int as total, max(d.created_at) as last_at
        from public.notification_deliveries d where d.created_at >= v_from and d.status = 'failed' and d.channel in ('email','push')
       group by 1, 2 order by count(*) desc limit 10) x));
end $$;

-- Crescimento por mês, sem dados de demonstração.
-- Pessoa ativa no mês = registrou km, serviço, abastecimento, checklist, prazo ou veículo naquele mês.
create or replace function public.admin_growth_report(p_months int default 12)
returns table (month date, users int, vehicles int, workshops int, records int, appointments int, active_users int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_from date;
begin
  if not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  v_from := (date_trunc('month', public.br_today()) - make_interval(months => least(greatest(coalesce(p_months, 12), 1), 36) - 1))::date;
  return query
  with demo as (select id from public.profiles where is_demo),
  ev as (
    select 'u' as k, created_at as at, null::uuid as who from public.profiles where not is_demo
    union all select 'v', created_at, null from public.vehicles where not is_demo
    union all select 'w', created_at, null from public.workshops where created_by is null or created_by not in (select id from demo)
    union all select 'r', created_at, null from public.maintenance_records where not is_demo
    union all select 'a', a.created_at, null from public.appointments a join public.vehicles v on v.id = a.vehicle_id where not v.is_demo
    union all select 'x', created_at, recorded_by from public.vehicle_odometer_readings where recorded_by is not null
    union all select 'x', created_at, created_by from public.maintenance_records where created_by is not null
    union all select 'x', created_at, created_by from public.fuel_logs where created_by is not null
    union all select 'x', created_at, created_by from public.vehicle_checklists where created_by is not null
    union all select 'x', created_at, created_by from public.vehicle_deadlines where created_by is not null
    union all select 'x', created_at, created_by from public.vehicles where created_by is not null),
  g as (
    select date_trunc('month', at at time zone 'America/Sao_Paulo')::date as m,
      count(*) filter (where k = 'u')::int as u, count(*) filter (where k = 'v')::int as v, count(*) filter (where k = 'w')::int as w,
      count(*) filter (where k = 'r')::int as r, count(*) filter (where k = 'a')::int as a,
      count(distinct who) filter (where k = 'x' and who not in (select id from demo))::int as x
    from ev where at >= (v_from::timestamp at time zone 'America/Sao_Paulo') group by 1)
  select s.m::date, coalesce(g.u, 0), coalesce(g.v, 0), coalesce(g.w, 0), coalesce(g.r, 0), coalesce(g.a, 0), coalesce(g.x, 0)
    from generate_series(v_from::timestamp, date_trunc('month', public.br_today()::timestamp), interval '1 month') s(m) left join g on g.m = s.m::date order by 1;
end $$;

create or replace function public.admin_finance_report(p_months int default 12)
returns table (month date, received_cents bigint, received_count int, overdue_cents bigint, overdue_count int, canceled int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_from date;
begin
  if not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  v_from := (date_trunc('month', public.br_today()) - make_interval(months => least(greatest(coalesce(p_months, 12), 1), 36) - 1))::date;
  return query
  select s.m::date,
    coalesce((select sum(amount_cents) from public.payments where status in ('received','confirmed') and date_trunc('month', coalesce(paid_at, updated_at) at time zone 'America/Sao_Paulo') = s.m), 0)::bigint,
    (select count(*)::int from public.payments where status in ('received','confirmed') and date_trunc('month', coalesce(paid_at, updated_at) at time zone 'America/Sao_Paulo') = s.m),
    coalesce((select sum(amount_cents) from public.payments where status = 'overdue' and date_trunc('month', due_date::timestamp) = s.m), 0)::bigint,
    (select count(*)::int from public.payments where status = 'overdue' and date_trunc('month', due_date::timestamp) = s.m),
    (select count(*)::int from public.subscriptions where canceled_at is not null and date_trunc('month', canceled_at at time zone 'America/Sao_Paulo') = s.m)
  from generate_series(v_from::timestamp, date_trunc('month', public.br_today()::timestamp), interval '1 month') s(m) order by 1;
end $$;

-- Situação de hoje. MRR = preço de tabela das assinaturas ativas (anual ÷ 12).
create or replace function public.admin_revenue_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    with s as (
      select x.*, case when x.billing_cycle = 'yearly' then round(p.price_yearly_cents / 12.0) else p.price_monthly_cents end as cents, p.code
        from public.subscriptions x join public.subscription_plans p on p.id = x.plan_id join public.organizations o on o.id = x.org_id where not o.is_demo)
    select jsonb_build_object(
      'mrr_cents', coalesce(sum(cents) filter (where status = 'active' and code <> 'free'), 0)::bigint,
      'active', count(*) filter (where status = 'active' and code <> 'free'),
      'manual', count(*) filter (where status = 'active' and code <> 'free' and gateway_subscription_id is null),
      'trialing', count(*) filter (where status = 'trialing' and code <> 'free'),
      'past_due', count(*) filter (where status = 'past_due'),
      'canceled', count(*) filter (where status in ('canceled','expired')),
      'signed_in_30d', (select count(*) from auth.users u join public.profiles p on p.id = u.id where u.last_sign_in_at >= now() - interval '30 days' and not p.is_demo and p.deleted_at is null)
    ) from s);
end $$;

-- ---------- Permissões das funções -------------------------------------------
do $$
declare f text;
begin
  -- usuários logados (cada função checa papel e plano)
  foreach f in array array[
    'assign_vehicle_driver(uuid,uuid,boolean,date,boolean)', 'end_vehicle_driver(uuid,date)', 'set_driver_license(uuid,uuid,text,date)', 'set_drivers_only_assigned(uuid,boolean)',
    'fleet_dashboard(uuid)', 'fleet_export(uuid)', 'fleet_kpis(uuid)', 'org_audit_feed(uuid,text,uuid,date,date,bigint,int)',
    'create_api_key(uuid,text,text[],int,text,text)', 'revoke_api_key(uuid)',
    'create_telemetry_source(uuid,public.odometer_source,text,text,text,text)', 'enable_phone_gps(uuid,text)', 'set_telemetry_source(uuid,boolean,text)',
    'record_phone_trip(uuid,text,numeric,timestamptz,timestamptz)', 'ai_reserve(uuid)', 'ai_consented()', 'ai_daily_limit()',
    'admin_announcement_audience(text,text)', 'admin_send_announcement(uuid,text,text,text,text,text)', 'admin_delivery_stats(int)',
    'admin_growth_report(int)', 'admin_finance_report(int)', 'admin_revenue_snapshot()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- só o servidor (chave secreta), depois da checagem de acesso
  foreach f in array array['api_authenticate(text,text)', 'api_add_odometer(uuid,uuid,int,timestamptz)',
    'ingest_telemetry(text,text,numeric,numeric,timestamptz,timestamptz)', 'ai_refund(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  execute 'revoke execute on function public.tg_member_left_fleet() from public, anon, authenticated';
end $$;
