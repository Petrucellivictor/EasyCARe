-- Preços iniciais e limite mensal do assistente de IA por plano (DT-024).
-- Pesquisa e contas em docs/PRECOS.md. Só preenche o que ainda está sem definição:
-- valor já ajustado no Admin não é sobrescrito.
update public.subscription_plans set price_monthly_cents = 1490, price_yearly_cents = 11900
 where code = 'family' and price_monthly_cents = 0 and price_yearly_cents = 0;
update public.subscription_plans set price_monthly_cents = 12900, price_yearly_cents = 129000
 where code = 'fleet' and price_monthly_cents = 0 and price_yearly_cents = 0;
update public.subscription_plans set price_monthly_cents = 39900, price_yearly_cents = 399000
 where code = 'fleet_pro' and price_monthly_cents = 0 and price_yearly_cents = 0;
-- Preço fixo precisa de teto: sem ele, 500 veículos custariam o mesmo que 51.
update public.subscription_plans set max_vehicles = 200, description = 'De 51 a 200 veículos, gestão avançada.'
 where code = 'fleet_pro' and max_vehicles is null;

-- Cada consulta tem custo por uso. O teto diário protege contra abuso; o mensal, a conta do plano.
alter table public.subscription_plans add column if not exists ai_monthly_limit int not null default 3 check (ai_monthly_limit between 0 and 10000);
update public.subscription_plans set ai_monthly_limit = case code when 'family' then 10 when 'fleet' then 30 when 'fleet_pro' then 60 else 3 end;

create or replace function public.ai_month_used(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(used), 0)::int from public.ai_usage_daily where org_id = p_org and day >= date_trunc('month', public.br_today())::date;
$$;

create or replace function public.ai_reserve(p_vehicle uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.vehicle_org_internal(p_vehicle); v_used int; v_mine int; v_month int; v_limit int;
begin
  if not public.can_log_vehicle(p_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public.ai_consented() then raise exception 'CONSENT_REQUIRED' using errcode = 'P0001'; end if;
  -- a linha do dia trava pedidos simultâneos da mesma conta
  insert into public.ai_usage_daily(org_id, day, used) values (v_org, public.br_today(), 1)
  on conflict (org_id, day) do update set used = public.ai_usage_daily.used + 1 returning used into v_used;
  if v_used > public.ai_daily_limit() then raise exception 'AI_DAILY_LIMIT' using errcode = 'P0001'; end if;
  v_limit := (public.org_plan_internal(v_org)).ai_monthly_limit;
  v_month := public.ai_month_used(v_org);
  if v_month > v_limit then raise exception 'AI_MONTHLY_LIMIT' using errcode = 'P0001'; end if;
  insert into public.ai_usage_user_daily(user_id, day, used) values (auth.uid(), public.br_today(), 1)
  on conflict (user_id, day) do update set used = public.ai_usage_user_daily.used + 1 returning used into v_mine;
  if v_mine > public.ai_daily_limit() then raise exception 'AI_USER_DAILY_LIMIT' using errcode = 'P0001'; end if;
  return least(public.ai_daily_limit() - greatest(v_used, v_mine), v_limit - v_month);
end $$;

-- Quanto ainda dá para consultar, para a tela. Nulo para quem não tem acesso ao veículo.
create or replace function public.ai_remaining(p_vehicle uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'month_limit', p.lim, 'month_left', greatest(p.lim - public.ai_month_used(v.org_id), 0),
      'day_left', greatest(public.ai_daily_limit() - greatest(
        coalesce((select used from public.ai_usage_daily where org_id = v.org_id and day = public.br_today()), 0),
        coalesce((select used from public.ai_usage_user_daily where user_id = auth.uid() and day = public.br_today()), 0)), 0))
    from public.vehicles v cross join lateral (select (public.org_plan_internal(v.org_id)).ai_monthly_limit as lim) p
   where v.id = p_vehicle and public.is_org_member(v.org_id);
$$;
revoke execute on function public.ai_month_used(uuid), public.ai_remaining(uuid) from public, anon, authenticated;
grant execute on function public.ai_month_used(uuid) to service_role;
grant execute on function public.ai_remaining(uuid) to authenticated, service_role;
