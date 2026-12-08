-- =====================================================================
-- EasyCARe — 0007 Funções de autorização, regras de negócio e gatilhos
-- Todas as funções SECURITY DEFINER fixam search_path vazio.
-- =====================================================================

-- ---------- Autorização -----------------------------------------------
create or replace function public.is_org_member(p_org uuid, p_roles public.org_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.org_id = p_org and m.user_id = auth.uid()
      and (p_roles is null or m.role = any (p_roles))
  );
$$;

create or replace function public.is_platform_staff(p_roles public.platform_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.deleted_at is null
      and p.platform_role <> 'user'
      and (p_roles is null or p.platform_role = any (p_roles) or p.platform_role = 'super_admin')
  );
$$;

create or replace function public.is_workshop_member(p_ws uuid, p_roles public.workshop_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workshop_employees e
    where e.workshop_id = p_ws and e.user_id = auth.uid() and e.is_active
      and (p_roles is null or e.role = any (p_roles))
  );
$$;

create or replace function public.vehicle_org(p_vehicle uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select org_id from public.vehicles where id = p_vehicle;
$$;

-- Oficina com autorização ativa do proprietário para o veículo
create or replace function public.workshop_has_grant(p_vehicle uuid, p_scope public.grant_scope default 'basic')
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.vehicle_access_grants g
    join public.workshop_employees e on e.workshop_id = g.workshop_id and e.user_id = auth.uid() and e.is_active
    where g.vehicle_id = p_vehicle and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
      and (g.scope = p_scope or (p_scope = 'basic') or (p_scope = 'history' and g.scope = 'documents'))
  );
$$;

create or replace function public.can_read_vehicle(p_vehicle uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_org_member(public.vehicle_org(p_vehicle)) or public.workshop_has_grant(p_vehicle, 'basic');
$$;

-- Editar cadastro do veículo
create or replace function public.can_manage_vehicle(p_vehicle uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_org_member(public.vehicle_org(p_vehicle), array['owner','admin','manager']::public.org_role[]);
$$;

-- Registrar km e serviços (inclui motoristas)
create or replace function public.can_log_vehicle(p_vehicle uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_org_member(public.vehicle_org(p_vehicle), array['owner','admin','manager','driver']::public.org_role[]);
$$;

-- ---------- Auditoria -----------------------------------------------------
create or replace function public.write_audit(p_action text, p_entity text, p_entity_id text, p_org uuid, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, org_id, metadata)
  values (auth.uid(), p_action, p_entity, p_entity_id, p_org, coalesce(p_meta, '{}'::jsonb));
end $$;
revoke execute on function public.write_audit(text,text,text,uuid,jsonb) from public, anon, authenticated;

create or replace function public.tg_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_org uuid;
  v_meta jsonb := '{}'::jsonb;
begin
  v_org := nullif(coalesce(v_row->>'org_id', ''), '')::uuid;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb) into v_meta
    from jsonb_each(to_jsonb(new)) n
    where n.value is distinct from (to_jsonb(old) -> n.key)
      and n.key not in ('updated_at','renavam_cipher','chassis_cipher');
    v_meta := jsonb_build_object('changed', v_meta);
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, org_id, metadata)
  values (auth.uid(), lower(tg_op), tg_table_name, v_row->>'id', v_org, v_meta);
  return coalesce(new, old);
end $$;

create trigger trg_audit_vehicles after insert or update or delete on public.vehicles for each row execute function public.tg_audit();
create trigger trg_audit_records after insert or update on public.maintenance_records for each row execute function public.tg_audit();
create trigger trg_audit_subscriptions after insert or update on public.subscriptions for each row execute function public.tg_audit();
create trigger trg_audit_plans after insert or update on public.subscription_plans for each row execute function public.tg_audit();
create trigger trg_audit_payments after insert or update on public.payments for each row execute function public.tg_audit();
create trigger trg_audit_members after insert or update or delete on public.organization_members for each row execute function public.tg_audit();
create trigger trg_audit_verifications after insert or update on public.listing_verifications for each row execute function public.tg_audit();
create trigger trg_audit_intervals after insert or update on public.maintenance_intervals for each row execute function public.tg_audit();
create trigger trg_audit_profiles_role after update of platform_role on public.profiles for each row execute function public.tg_audit();
create trigger trg_audit_quotes after insert on public.quote_approvals for each row execute function public.tg_audit();

-- ---------- Planos ------------------------------------------------------
create or replace function public.org_current_plan(p_org uuid)
returns public.subscription_plans language sql stable security definer set search_path = '' as $$
  select p.* from public.subscription_plans p
  where p.id = coalesce(
    (select s.plan_id from public.subscriptions s
      where s.org_id = p_org and s.status in ('trialing','active','past_due') limit 1),
    (select f.id from public.subscription_plans f where f.code = 'free'));
$$;

create or replace function public.org_vehicle_count(p_org uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.vehicles where org_id = p_org and archived_at is null;
$$;

-- Validação de limite de veículos NO BANCO (não só na interface).
create or replace function public.tg_enforce_vehicle_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.subscription_plans;
  v_count int;
begin
  if new.archived_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.archived_at is null and old.org_id = new.org_id then
    return new; -- não é uma nova ocupação de vaga
  end if;
  -- não revelar dados do plano de outra organização (o RLS rejeitaria depois)
  if auth.uid() is not null and not public.is_org_member(new.org_id, array['owner','admin','manager']::public.org_role[]) then
    raise exception 'new row violates row-level security policy for table "vehicles"' using errcode = '42501';
  end if;
  -- serializa inserções concorrentes da mesma organização
  perform 1 from public.organizations where id = new.org_id for update;
  v_plan := public.org_current_plan(new.org_id);
  select count(*) into v_count from public.vehicles
   where org_id = new.org_id and archived_at is null and id <> new.id;
  if v_plan.max_vehicles is not null and v_count >= v_plan.max_vehicles then
    raise exception 'PLAN_VEHICLE_LIMIT: o plano % permite até % veículo(s) ativos', v_plan.name, v_plan.max_vehicles
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_vehicle_limit before insert or update of archived_at, org_id on public.vehicles
  for each row execute function public.tg_enforce_vehicle_limit();

-- Cota de armazenamento por plano
create or replace function public.org_storage_used_bytes(p_org uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(size_bytes) from public.vehicle_documents where org_id = p_org), 0)
       + coalesce((select sum(size_bytes) from public.maintenance_attachments where org_id = p_org), 0);
$$;

create or replace function public.tg_enforce_storage_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.subscription_plans;
begin
  v_plan := public.org_current_plan(new.org_id);
  if public.org_storage_used_bytes(new.org_id) + new.size_bytes > v_plan.storage_quota_mb::bigint * 1024 * 1024 then
    raise exception 'PLAN_STORAGE_LIMIT: cota de armazenamento do plano % excedida (% MB)', v_plan.name, v_plan.storage_quota_mb
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_docs_quota before insert on public.vehicle_documents for each row execute function public.tg_enforce_storage_quota();
create trigger trg_attachments_quota before insert on public.maintenance_attachments for each row execute function public.tg_enforce_storage_quota();

-- Mudança de plano (upgrade imediato; downgrade exige caber no limite).
-- Executada pelo backend com service role (após pagamento) ou por admin.
create or replace function public.change_org_plan(p_org uuid, p_plan_code text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_new public.subscription_plans;
  v_old public.subscription_plans;
  v_sub public.subscriptions;
  v_count int;
begin
  if auth.uid() is not null and not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_new from public.subscription_plans where code = p_plan_code and is_active;
  if not found then raise exception 'PLAN_NOT_FOUND'; end if;
  v_old := public.org_current_plan(p_org);
  v_count := public.org_vehicle_count(p_org);
  if v_new.max_vehicles is not null and v_count > v_new.max_vehicles then
    raise exception 'PLAN_DOWNGRADE_BLOCKED: a organização tem % veículos ativos e o plano % permite %', v_count, v_new.name, v_new.max_vehicles;
  end if;
  select * into v_sub from public.subscriptions where org_id = p_org and status in ('trialing','active','past_due') for update;
  if found then
    update public.subscriptions set plan_id = v_new.id where id = v_sub.id returning * into v_sub;
  else
    insert into public.subscriptions(org_id, plan_id, status) values (p_org, v_new.id, 'active') returning * into v_sub;
  end if;
  insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, to_plan_id, actor_id)
  values (v_sub.id, p_org,
          case when v_old.sort_order < v_new.sort_order then 'upgraded' when v_old.sort_order > v_new.sort_order then 'downgraded' else 'changed' end,
          v_old.id, v_new.id, coalesce(p_actor, auth.uid()));
  return v_sub.id;
end $$;
revoke execute on function public.change_org_plan(uuid,text,uuid) from public, anon;

-- ---------- Cadastro de usuário -----------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_name text := nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  v_free uuid;
begin
  insert into public.profiles(id, full_name) values (new.id, v_name);
  insert into public.organizations(kind, name, owner_id)
    values ('personal', coalesce('Garagem de ' || split_part(v_name, ' ', 1), 'Minha garagem'), new.id)
    returning id into v_org;
  insert into public.organization_members(org_id, user_id, role) values (v_org, new.id, 'owner');
  select id into v_free from public.subscription_plans where code = 'free';
  if v_free is not null then
    insert into public.subscriptions(org_id, plan_id, status) values (v_org, v_free, 'active');
  end if;
  insert into public.notification_preferences(user_id) values (new.id);
  -- consentimentos aceitos no formulário de cadastro (versões enviadas no metadata)
  if new.raw_user_meta_data ? 'terms_version' then
    insert into public.consents(user_id, kind, version, granted)
    values (new.id, 'terms', new.raw_user_meta_data->>'terms_version', true),
           (new.id, 'privacy', coalesce(new.raw_user_meta_data->>'privacy_version', new.raw_user_meta_data->>'terms_version'), true);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ao criar organização adicional (família/empresa), criador vira owner + plano grátis
create or replace function public.create_organization(p_name text, p_kind public.org_kind)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_free uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_kind = 'personal' then raise exception 'INVALID_KIND'; end if;
  insert into public.organizations(kind, name, owner_id) values (p_kind, p_name, auth.uid()) returning id into v_org;
  insert into public.organization_members(org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  select id into v_free from public.subscription_plans where code = 'free';
  insert into public.subscriptions(org_id, plan_id, status) values (v_org, v_free, 'active');
  return v_org;
end $$;

-- ---------- Quilometragem -------------------------------------------------
-- O km do veículo só muda através de leituras registradas.
create or replace function public.tg_guard_vehicle_km() returns trigger
language plpgsql as $$
begin
  if new.current_km is distinct from old.current_km
     and coalesce(current_setting('easycare.odometer_write', true), '') <> 'on' then
    raise exception 'KM_DIRECT_UPDATE_FORBIDDEN: registre uma leitura de quilometragem' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_guard_vehicle_km before update of current_km on public.vehicles
  for each row execute function public.tg_guard_vehicle_km();

create or replace function public.tg_apply_odometer_reading() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_current int; v_updated timestamptz;
begin
  select current_km, current_km_updated_at into v_current, v_updated from public.vehicles where id = new.vehicle_id for update;
  if new.km < v_current and new.read_at >= v_updated then
    raise exception 'KM_DECREASE: a nova leitura (% km) é menor que a atual (% km)', new.km, v_current using errcode = 'P0001';
  end if;
  if new.km >= v_current then
    perform set_config('easycare.odometer_write', 'on', true);
    update public.vehicles set current_km = new.km, current_km_updated_at = greatest(new.read_at, v_updated)
     where id = new.vehicle_id;
    perform set_config('easycare.odometer_write', 'off', true);
  end if;
  return new;
end $$;
create trigger trg_apply_odometer after insert on public.vehicle_odometer_readings
  for each row execute function public.tg_apply_odometer_reading();

-- Leitura inicial quando o veículo é cadastrado
create or replace function public.tg_initial_odometer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
  values (new.id, new.current_km, new.current_km_updated_at, 'manual', new.created_by, 'Cadastro do veículo');
  return new;
end $$;
create trigger trg_initial_odometer after insert on public.vehicles
  for each row execute function public.tg_initial_odometer();

-- ---------- Registros de manutenção imutáveis ---------------------------
create or replace function public.tg_records_immutable() returns trigger
language plpgsql as $$
begin
  if old.voided_at is not null then
    raise exception 'RECORD_ALREADY_VOIDED' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - array['voided_at','voided_by','void_reason']) is distinct from
     (to_jsonb(old) - array['voided_at','voided_by','void_reason']) then
    raise exception 'RECORD_IMMUTABLE: registros não podem ser alterados; anule e registre novamente' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_records_immutable before update on public.maintenance_records
  for each row execute function public.tg_records_immutable();

-- Registro de manutenção atômico: serviço + itens + peças + km.
create or replace function public.record_maintenance(
  p_vehicle uuid,
  p_title text,
  p_performed_at date,
  p_km int,
  p_performer public.performer_type,
  p_catalog_ids uuid[],
  p_provider_name text default null,
  p_labor_cents int default 0,
  p_parts_cents int default 0,
  p_description text default null,
  p_notes text default null,
  p_parts jsonb default '[]'::jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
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
  if p_performed_at > current_date then raise exception 'FUTURE_DATE'; end if;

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

  -- serviço mais recente que a leitura atual atualiza a quilometragem
  if p_km > (select current_km from public.vehicles where id = p_vehicle) then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (p_vehicle, p_km, p_performed_at::timestamptz, 'maintenance', auth.uid(), 'Registrado com manutenção');
  end if;
  return v_id;
end $$;

create or replace function public.void_maintenance_record(p_record uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_vehicle uuid;
begin
  select vehicle_id into v_vehicle from public.maintenance_records where id = p_record;
  if v_vehicle is null or not public.can_manage_vehicle(v_vehicle) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  update public.maintenance_records set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
   where id = p_record;
end $$;

-- ---------- Classificados: selo só por verificação aprovada -------------
create or replace function public.tg_listing_verified_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_verified and not coalesce(old.is_verified, false) then
    if not exists (select 1 from public.listing_verifications v where v.listing_id = new.id and v.status = 'approved') then
      raise exception 'VERIFICATION_REQUIRED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger trg_listing_verified before insert or update of is_verified on public.vehicle_listings
  for each row execute function public.tg_listing_verified_guard();

-- ---------- Oficinas: histórico de agenda/OS e aprovação do cliente -----
create or replace function public.tg_appointment_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.confirmed_start is distinct from old.confirmed_start then
    insert into public.appointment_events(appointment_id, actor_id, from_status, to_status, proposed_start)
    values (new.id, auth.uid(), case when tg_op = 'UPDATE' then old.status end, new.status, new.confirmed_start);
  end if;
  return new;
end $$;
create trigger trg_appointment_history after insert or update on public.appointments
  for each row execute function public.tg_appointment_history();

create or replace function public.tg_so_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.workshops where id = new.workshop_id for update;
  select coalesce(max(number), 0) + 1 into new.number from public.service_orders where workshop_id = new.workshop_id;
  return new;
end $$;
create trigger trg_so_number before insert on public.service_orders
  for each row execute function public.tg_so_number();

create or replace function public.tg_so_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.service_order_status_history(service_order_id, from_status, to_status, actor_id)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger trg_so_history after insert or update on public.service_orders
  for each row execute function public.tg_so_history();

-- Só o cliente (membro da organização dona do veículo) aprova itens de orçamento.
create or replace function public.tg_item_approval_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_vehicle uuid;
begin
  if new.approval_status is distinct from old.approval_status then
    select vehicle_id into v_vehicle from public.service_orders where id = new.service_order_id;
    if auth.uid() is null or not public.is_org_member(public.vehicle_org(v_vehicle), array['owner','admin','manager']::public.org_role[]) then
      raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501';
    end if;
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;
create trigger trg_item_approval before update of approval_status on public.service_order_items
  for each row execute function public.tg_item_approval_guard();
