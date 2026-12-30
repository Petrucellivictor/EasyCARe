-- Preços iniciais e limite mensal do assistente (migration 1200).
\set ON_ERROR_STOP 1
create or replace function pg_temp.expect_error(p_sql text, p_pattern text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_pattern then raise exception 'Erro inesperado. Esperado /%/, obtido: %', p_pattern, sqlerrm; end if;
    return;
  end;
  raise exception 'Era esperado erro /%/ para: %', p_pattern, p_sql;
end $$;
create or replace function pg_temp.assert(p_cond boolean, p_msg text) returns void
language plpgsql as $$
begin if not coalesce(p_cond, false) then raise exception 'FALHOU: %', p_msg; end if; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.assert((select bool_and(price_monthly_cents > 0 and price_yearly_cents between 1 and price_monthly_cents * 12 - 1) from public.subscription_plans where code in ('family','fleet','fleet_pro')), 'planos pagos com preço e anual mais barato');
select pg_temp.assert((select price_monthly_cents = 0 and price_yearly_cents = 0 and ai_monthly_limit = 3 from public.subscription_plans where code = 'free'), 'gratuito continua gratuito');
select pg_temp.assert((select max_vehicles = 200 from public.subscription_plans where code = 'fleet_pro'), 'Frota Pro com teto');

insert into auth.users(id, email) values ('00000000-0000-4000-8000-00000000c001', 'preco1@teste.local'), ('00000000-0000-4000-8000-00000000c002', 'preco2@teste.local');
select org_id as org from public.organization_members where user_id = '00000000-0000-4000-8000-00000000c001' limit 1 \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'car', 'Fiat', 'Uno', 1000, '00000000-0000-4000-8000-00000000c001') returning id as v \gset
insert into public.consents(user_id, kind, version, granted) values ('00000000-0000-4000-8000-00000000c001', 'ai_assistant', 'v1', true);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c001', false);
select pg_temp.assert(public.ai_reserve(:'v') = 2, 'primeira do mês no Gratuito');
select count(public.ai_reserve(:'v')) from generate_series(1, 2);
select pg_temp.expect_error(format('select public.ai_reserve(%L)', :'v'), 'AI_MONTHLY_LIMIT');
select pg_temp.assert(public.ai_remaining(:'v') = '{"month_limit": 3, "month_left": 0, "day_left": 7}'::jsonb, 'tela mostra o limite do mês');
select pg_temp.expect_error(format('select public.ai_month_used(%L)', :'org'), 'permission denied');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c002', false);
select pg_temp.assert(public.ai_remaining(:'v') is null, 'veículo alheio não revela nada');
reset role;
-- consulta do mês passado não conta neste
update public.ai_usage_daily set day = (date_trunc('month', public.br_today()) - interval '1 day')::date where org_id = :'org';
delete from public.ai_usage_user_daily where user_id = '00000000-0000-4000-8000-00000000c001';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c001', false);
select pg_temp.assert(public.ai_reserve(:'v') = 2, 'volta no mês seguinte');
reset role;
select set_config('request.jwt.claim.sub', '', false);
\echo '  ✓ preços iniciais e limite mensal da IA'
