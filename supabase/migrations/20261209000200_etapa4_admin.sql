-- =====================================================================
-- EasyCARe — 0012 Etapa 4: administração (usuários, níveis de acesso,
-- assinaturas, moderação, auditoria) e relatórios da oficina.
-- =====================================================================

-- ---------- Usuários --------------------------------------------------------
-- Diretório para a equipe (suporte/admin). E-mail vem de auth.users.
create or replace function public.admin_user_directory(p_search text default null, p_role public.platform_role default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, full_name text, email text, platform_role public.platform_role, created_at timestamptz,
               last_sign_in_at timestamptz, banned_until timestamptz, deleted_at timestamptz, is_demo boolean, org_count int, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['support','admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  with base as (
    select p.id, p.full_name, u.email::text as email, p.platform_role, p.created_at,
           u.last_sign_in_at, u.banned_until, p.deleted_at, p.is_demo,
           (select count(*)::int from public.organization_members m where m.user_id = p.id) as org_count
    from public.profiles p join auth.users u on u.id = p.id
    where (p_role is null or p.platform_role = p_role)
      and (coalesce(trim(p_search), '') = '' or p.full_name ilike '%' || trim(p_search) || '%' or u.email ilike '%' || trim(p_search) || '%')
  )
  select b.*, count(*) over () from base b
  order by b.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

-- Troca de nível de acesso: só super_admin, nunca o próprio, e sempre resta um super_admin.
create or replace function public.admin_set_platform_role(p_user uuid, p_role public.platform_role)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old public.platform_role;
begin
  if not public.is_platform_staff(array['super_admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'CANNOT_CHANGE_OWN_ROLE'; end if;
  select platform_role into v_old from public.profiles where id = p_user for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  if v_old = 'super_admin' and p_role <> 'super_admin'
     and (select count(*) from public.profiles where platform_role = 'super_admin' and deleted_at is null) <= 1 then
    raise exception 'LAST_SUPER_ADMIN';
  end if;
  update public.profiles set platform_role = p_role where id = p_user;
end $$;

-- Contas (organizações) com plano e uso, para a equipe.
create or replace function public.admin_org_overview(p_search text default null, p_status public.subscription_status default null, p_limit int default 50, p_offset int default 0)
returns table (org_id uuid, org_name text, kind public.org_kind, owner_email text, plan_code text, plan_name text,
               sub_status public.subscription_status, sub_id uuid, gateway_subscription_id text, current_period_end timestamptz,
               vehicles int, members int, created_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['admin','finance','support']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  with base as (
    select o.id as org_id, o.name as org_name, o.kind, u.email::text as owner_email,
           pl.code as plan_code, pl.name as plan_name, s.status as sub_status, s.id as sub_id, s.gateway_subscription_id, s.current_period_end,
           public.org_vehicle_count(o.id) as vehicles, public.org_member_count(o.id) as members, o.created_at
    from public.organizations o
    join auth.users u on u.id = o.owner_id
    left join lateral (
      select * from public.subscriptions s2 where s2.org_id = o.id
      order by (s2.status in ('trialing','active','past_due')) desc, s2.created_at desc limit 1
    ) s on true
    left join public.subscription_plans pl on pl.id = coalesce(s.plan_id, (select f.id from public.subscription_plans f where f.code = 'free'))
    where (p_status is null or s.status = p_status)
      and (coalesce(trim(p_search), '') = '' or o.name ilike '%' || trim(p_search) || '%' or u.email ilike '%' || trim(p_search) || '%')
  )
  select b.*, count(*) over () from base b
  order by b.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

-- Mudança de plano também respeita o limite de pessoas.
create or replace function public.change_org_plan(p_org uuid, p_plan_code text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_new public.subscription_plans;
  v_old public.subscription_plans;
  v_sub public.subscriptions;
  v_count int;
  v_members int;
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
  v_members := public.org_member_count(p_org);
  if v_new.max_members is not null and v_members > v_new.max_members then
    raise exception 'PLAN_DOWNGRADE_BLOCKED: a organização tem % pessoas e o plano % permite %', v_members, v_new.name, v_new.max_members;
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

-- ---------- Moderação -------------------------------------------------------
-- Moderador registra quem tratou e quando (não pode forjar).
create or replace function public.tg_stamp_handler() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'listing_reports' and new.status is distinct from old.status then
    if new.status = 'open' then new.handled_by := null; new.handled_at := null;
    else new.handled_by := auth.uid(); new.handled_at := now(); end if;
  elsif tg_table_name = 'data_subject_requests' and new.status is distinct from old.status then
    if new.status in ('completed','rejected') then new.resolved_by := auth.uid(); new.resolved_at := now(); end if;
  end if;
  return new;
end $$;
create trigger trg_reports_stamp before update on public.listing_reports for each row execute function public.tg_stamp_handler();
create trigger trg_dsr_stamp before update on public.data_subject_requests for each row execute function public.tg_stamp_handler();

-- Moderação só muda a visibilidade da avaliação (o texto do cliente não é editado).
create or replace function public.tg_review_moderation() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) - 'is_hidden') is distinct from (to_jsonb(old) - 'is_hidden') then
    raise exception 'REVIEW_IMMUTABLE';
  end if;
  return new;
end $$;
create trigger trg_review_moderation before update on public.reviews for each row execute function public.tg_review_moderation();

-- Auditoria das ações administrativas
create trigger trg_audit_workshops after update of status on public.workshops for each row execute function public.tg_audit();
create trigger trg_audit_reviews after update on public.reviews for each row execute function public.tg_audit();
create trigger trg_audit_reports after update on public.listing_reports for each row execute function public.tg_audit();
create trigger trg_audit_dsr after update on public.data_subject_requests for each row execute function public.tg_audit();
create trigger trg_audit_catalog after insert or update on public.maintenance_catalog for each row execute function public.tg_audit();

-- Registro de ação administrativa feita fora do banco (ex.: bloqueio de login no Auth).
create or replace function public.admin_log_action(p_action text, p_entity text, p_entity_id text, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['support','admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform public.write_audit(p_action, p_entity, p_entity_id, null, p_meta);
end $$;

-- ---------- Relatórios da oficina --------------------------------------------
-- Faturamento por mês (itens aprovados de OS entregues, já com desconto).
create or replace function public.workshop_monthly_report(p_ws uuid, p_months int default 12)
returns table (month date, delivered int, revenue_cents bigint, labor_cents bigint, parts_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_workshop_member(p_ws, array['owner','manager']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  with months as (
    select (date_trunc('month', (now() at time zone 'America/Sao_Paulo')) - make_interval(months => g))::date as month
    from generate_series(0, least(greatest(p_months, 1), 36) - 1) g
  ),
  delivered as (
    select s.id, s.discount_cents,
           date_trunc('month', (h.created_at at time zone 'America/Sao_Paulo'))::date as month
    from public.service_orders s
    join lateral (select created_at from public.service_order_status_history x
                  where x.service_order_id = s.id and x.to_status = 'delivered' order by created_at desc limit 1) h on true
    where s.workshop_id = p_ws and s.status = 'delivered'
  ),
  totals as (
    select d.month, d.id, d.discount_cents,
           coalesce(sum(round(i.quantity * i.unit_price_cents)) filter (where i.kind = 'labor'), 0) as labor,
           coalesce(sum(round(i.quantity * i.unit_price_cents)) filter (where i.kind = 'part'), 0) as parts
    from delivered d left join public.service_order_items i on i.service_order_id = d.id and i.approval_status = 'approved'
    group by d.month, d.id, d.discount_cents
  )
  select m.month, count(t.id)::int,
         coalesce(sum(greatest(t.labor + t.parts - t.discount_cents, 0)), 0)::bigint,
         coalesce(sum(t.labor), 0)::bigint, coalesce(sum(t.parts), 0)::bigint
  from months m left join totals t on t.month = m.month
  group by m.month order by m.month;
end $$;

revoke execute on function public.admin_user_directory(text,public.platform_role,int,int) from anon;
revoke execute on function public.admin_set_platform_role(uuid,public.platform_role) from anon;
revoke execute on function public.admin_org_overview(text,public.subscription_status,int,int) from anon;
revoke execute on function public.admin_log_action(text,text,text,jsonb) from anon;
revoke execute on function public.workshop_monthly_report(uuid,int) from anon;
