-- =====================================================================
-- EasyCARe — 0015 Histórico compartilhado (para venda do veículo)
-- O proprietário gera um link com prazo de validade que mostra o histórico
-- de manutenção a quem ele quiser (comprador, avaliador). Só o hash do token
-- fica no banco. O link pode ser revogado e nunca expõe RENAVAM, chassi,
-- documentos, anexos, nomes de pessoas ou dados da conta.
-- =====================================================================
create table public.vehicle_share_links (
  id             uuid primary key default gen_random_uuid(),
  vehicle_id     uuid not null references public.vehicles(id) on delete cascade,
  org_id         uuid not null references public.organizations(id) on delete cascade,
  token_hash     text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label          text check (label is null or char_length(label) <= 80),
  include_costs  boolean not null default false,
  show_plate     boolean not null default false,
  expires_at     timestamptz not null,
  revoked_at     timestamptz,
  created_by     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  view_count     int not null default 0 check (view_count >= 0),
  last_viewed_at timestamptz
);
create index idx_share_vehicle on public.vehicle_share_links(vehicle_id, created_at desc);

create or replace function public.tg_share_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_active int;
begin
  if tg_op = 'INSERT' then
    new.org_id := public.vehicle_org(new.vehicle_id);
    new.created_by := auth.uid();
    new.created_at := now();
    new.revoked_at := null; new.view_count := 0; new.last_viewed_at := null;
    if new.expires_at <= now() + interval '1 hour' or new.expires_at > now() + interval '180 days' then
      raise exception 'SHARE_EXPIRY_INVALID' using errcode = 'P0001';
    end if;
    select count(*) into v_active from public.vehicle_share_links
      where vehicle_id = new.vehicle_id and revoked_at is null and expires_at > now();
    if v_active >= 5 then raise exception 'SHARE_LIMIT' using errcode = 'P0001'; end if;
    return new;
  end if;
  -- Atualização: o conteúdo do link é fixo; só é possível revogar (uma vez)
  -- e contar visualizações.
  if (new.vehicle_id, new.org_id, new.token_hash, new.label, new.include_costs, new.show_plate,
      new.expires_at, new.created_by, new.created_at)
     is distinct from
     (old.vehicle_id, old.org_id, old.token_hash, old.label, old.include_costs, old.show_plate,
      old.expires_at, old.created_by, old.created_at) then
    raise exception 'SHARE_IMMUTABLE' using errcode = 'P0001';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'SHARE_IMMUTABLE' using errcode = 'P0001';
  end if;
  if old.revoked_at is null and new.revoked_at is not null then new.revoked_at := now(); end if;
  if new.view_count < old.view_count then raise exception 'SHARE_IMMUTABLE' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger trg_share_rules before insert or update on public.vehicle_share_links
  for each row execute function public.tg_share_rules();
create trigger trg_audit_share after insert or update of revoked_at on public.vehicle_share_links
  for each row execute function public.tg_audit();

alter table public.vehicle_share_links enable row level security;
create policy share_select on public.vehicle_share_links for select to authenticated using (public.is_org_member(org_id));
create policy share_insert on public.vehicle_share_links for insert to authenticated with check (public.can_manage_vehicle(vehicle_id));
create policy share_update on public.vehicle_share_links for update to authenticated
  using (public.can_manage_vehicle(vehicle_id)) with check (public.can_manage_vehicle(vehicle_id));
-- Sem delete: o link revogado fica registrado.
grant select, insert, update on public.vehicle_share_links to authenticated;

-- Relatório público. Quem tem o token conhece o hash; o retorno é montado
-- aqui, com uma lista fechada de campos.
create or replace function public.shared_vehicle_report(p_token_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.vehicle_share_links; v public.vehicles; v_records jsonb; v_plate text;
begin
  select * into l from public.vehicle_share_links where token_hash = p_token_hash;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if l.revoked_at is not null then return jsonb_build_object('status', 'revoked'); end if;
  if l.expires_at <= now() then return jsonb_build_object('status', 'expired', 'expires_at', l.expires_at); end if;
  select * into v from public.vehicles where id = l.vehicle_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  update public.vehicle_share_links set view_count = view_count + 1, last_viewed_at = now() where id = l.id;

  v_plate := case when v.plate is null then null
                  when l.show_plate then v.plate
                  else left(v.plate, 3) || '-' || repeat('•', 3) || right(v.plate, 1) end;

  select coalesce(jsonb_agg(jsonb_build_object(
           'performed_at', r.performed_at,
           'km', r.km,
           'title', r.title,
           'performer_type', r.performer_type,
           'provider_name', coalesce(w.name, r.provider_name),
           'via_workshop_order', r.service_order_id is not null,
           'total_cost_cents', case when l.include_costs then r.total_cost_cents end,
           'items', coalesce((select jsonb_agg(c.name order by c.name)
                              from public.maintenance_record_items i
                              join public.maintenance_catalog c on c.id = i.catalog_id
                              where i.record_id = r.id), '[]'::jsonb),
           'parts', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'brand', p.brand) order by p.name)
                              from public.maintenance_record_parts p where p.record_id = r.id), '[]'::jsonb)
         ) order by r.performed_at, r.km), '[]'::jsonb)
    into v_records
    from public.maintenance_records r
    left join public.workshops w on w.id = r.workshop_id
   where r.vehicle_id = v.id and r.voided_at is null;

  return jsonb_build_object(
    'status', 'ok',
    'expires_at', l.expires_at,
    'include_costs', l.include_costs,
    'is_demo', v.is_demo,
    'vehicle', jsonb_build_object(
      'vehicle_type', v.vehicle_type, 'make_name', v.make_name, 'model_name', v.model_name,
      'version_name', v.version_name, 'manufacture_year', v.manufacture_year, 'model_year', v.model_year,
      'fuel', v.fuel, 'transmission', v.transmission, 'current_km', v.current_km,
      'current_km_updated_at', v.current_km_updated_at, 'plate', v_plate),
    'odometer_readings', (select count(*) from public.vehicle_odometer_readings o where o.vehicle_id = v.id),
    'records', v_records);
end $$;
revoke all on function public.shared_vehicle_report(text) from public;
grant execute on function public.shared_vehicle_report(text) to anon, authenticated;
