-- =====================================================================
-- EasyCARe — 0014 Abastecimentos (consumo e custo por km)
-- Registro imutável: correções são feitas anulando com motivo e lançando de
-- novo. A quilometragem do abastecimento alimenta o hodômetro do veículo.
-- =====================================================================
create type public.fill_fuel as enum ('gasoline','ethanol','diesel','diesel_s10','cng','electric','other');

create table public.fuel_logs (
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid not null references public.vehicles(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  filled_at   date not null,
  km          int not null check (km >= 0 and km <= 9999999),
  fuel        public.fill_fuel not null,
  quantity    numeric(9,3) not null check (quantity > 0 and quantity <= 2000),
  total_cents bigint not null check (total_cents > 0 and total_cents <= 100000000),
  full_tank   boolean not null default true,
  station     text check (station is null or char_length(station) <= 120),
  notes       text check (notes is null or char_length(notes) <= 500),
  voided_at   timestamptz,
  void_reason text,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null)),
  check (voided_at is null or char_length(trim(void_reason)) >= 5)
);
create index idx_fuel_vehicle on public.fuel_logs(vehicle_id, filled_at desc, km desc);
create index idx_fuel_org_date on public.fuel_logs(org_id, filled_at) where voided_at is null;

create or replace function public.tg_fuel_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev int; v_next int;
begin
  if tg_op = 'INSERT' then
    new.org_id := public.vehicle_org(new.vehicle_id);
    new.created_by := auth.uid();
    new.created_at := now();
    new.voided_at := null; new.void_reason := null;
    if new.filled_at > (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'FUTURE_DATE' using errcode = 'P0001';
    end if;
    -- A km precisa respeitar a ordem dos abastecimentos válidos do veículo.
    select max(km) into v_prev from public.fuel_logs
      where vehicle_id = new.vehicle_id and voided_at is null and filled_at <= new.filled_at;
    select min(km) into v_next from public.fuel_logs
      where vehicle_id = new.vehicle_id and voided_at is null and filled_at > new.filled_at;
    if (v_prev is not null and new.km < v_prev) or (v_next is not null and new.km > v_next) then
      raise exception 'FUEL_KM_ORDER' using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- Atualização: só anulação, uma vez, com motivo.
  if old.voided_at is not null then raise exception 'FUEL_IMMUTABLE' using errcode = 'P0001'; end if;
  if new.voided_at is null
     or (new.vehicle_id, new.org_id, new.filled_at, new.km, new.fuel, new.quantity, new.total_cents, new.full_tank,
         new.station, new.notes, new.created_by, new.created_at)
        is distinct from
        (old.vehicle_id, old.org_id, old.filled_at, old.km, old.fuel, old.quantity, old.total_cents, old.full_tank,
         old.station, old.notes, old.created_by, old.created_at) then
    raise exception 'FUEL_IMMUTABLE' using errcode = 'P0001';
  end if;
  new.voided_at := now();
  return new;
end $$;
create trigger trg_fuel_rules before insert or update on public.fuel_logs
  for each row execute function public.tg_fuel_rules();
create trigger trg_audit_fuel after insert or update on public.fuel_logs
  for each row execute function public.tg_audit();

-- Abastecimento com km acima da atual registra uma leitura do hodômetro.
create or replace function public.tg_fuel_odometer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_current int;
begin
  select current_km into v_current from public.vehicles where id = new.vehicle_id;
  if new.km > coalesce(v_current, 0) then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (new.vehicle_id, new.km,
            case when new.filled_at >= (now() at time zone 'America/Sao_Paulo')::date then now()
                 else (new.filled_at + time '12:00') at time zone 'America/Sao_Paulo' end,
            'manual', new.created_by, 'Abastecimento');
  end if;
  return new;
end $$;
create trigger trg_fuel_odometer after insert on public.fuel_logs
  for each row execute function public.tg_fuel_odometer();

alter table public.fuel_logs enable row level security;
create policy fuel_select on public.fuel_logs for select to authenticated using (public.is_org_member(org_id));
create policy fuel_insert on public.fuel_logs for insert to authenticated with check (public.can_log_vehicle(vehicle_id));
create policy fuel_update on public.fuel_logs for update to authenticated
  using (public.can_manage_vehicle(vehicle_id)) with check (public.can_manage_vehicle(vehicle_id));
-- Sem delete: anulação com motivo preserva o histórico financeiro (regra 6).
grant select, insert, update on public.fuel_logs to authenticated;
