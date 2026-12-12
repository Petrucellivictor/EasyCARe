-- Abastecimentos: ordem da km, hodômetro, anulação com motivo, RLS e auditoria.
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

reset role;
select set_config('request.jwt.claim.sub', '', false);
select id as v1, org_id as org_a from public.vehicles where plate = 'ABC1D23' \gset
select current_km as km0 from public.vehicles where id = :'v1' \gset

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents, full_tank)
values (:'v1', gen_random_uuid(), (now() at time zone 'America/Sao_Paulo')::date - 10, :km0 + 100, 'gasoline', 40, 24000, true) returning id as f1 \gset
select pg_temp.assert((select org_id = :'org_a' and created_by = auth.uid() from public.fuel_logs where id = :'f1'), 'org e autor pelo banco');
select pg_temp.assert((select current_km = :km0 + 100 from public.vehicles where id = :'v1'), 'abastecimento atualiza a km');

insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents)
values (:'v1', :'org_a', (now() at time zone 'America/Sao_Paulo')::date - 3, :km0 + 520, 'ethanol', 35, 15400) returning id as f2 \gset

-- km fora de ordem e data futura são recusadas
select pg_temp.expect_error(format($q$insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (%L, %L, (now() at time zone 'America/Sao_Paulo')::date, %s, 'gasoline', 10, 6000)$q$, :'v1', :'org_a', :km0 + 300), 'FUEL_KM_ORDER');
select pg_temp.expect_error(format($q$insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (%L, %L, (now() at time zone 'America/Sao_Paulo')::date - 20, %s, 'gasoline', 10, 6000)$q$, :'v1', :'org_a', :km0 + 900), 'FUEL_KM_ORDER');
select pg_temp.expect_error(format($q$insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (%L, %L, (now() at time zone 'America/Sao_Paulo')::date + 2, %s, 'gasoline', 10, 6000)$q$, :'v1', :'org_a', :km0 + 900), 'FUTURE_DATE');
select pg_temp.expect_error(format($q$insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (%L, %L, (now() at time zone 'America/Sao_Paulo')::date, %s, 'gasoline', 0, 6000)$q$, :'v1', :'org_a', :km0 + 900), 'check');

-- Imutável: só anula, com motivo
select pg_temp.expect_error(format($q$update public.fuel_logs set total_cents = 1 where id = %L$q$, :'f2'), 'FUEL_IMMUTABLE');
select pg_temp.expect_error(format($q$update public.fuel_logs set voided_at = now() where id = %L$q$, :'f2'), 'check');
update public.fuel_logs set voided_at = now(), void_reason = 'Valor digitado errado' where id = :'f2';
select pg_temp.expect_error(format($q$update public.fuel_logs set void_reason = 'outro motivo' where id = %L$q$, :'f2'), 'FUEL_IMMUTABLE');
delete from public.fuel_logs where id = :'f1';
select pg_temp.assert((select count(*) from public.fuel_logs where vehicle_id = :'v1') = 2, 'delete não remove abastecimento');
-- Anulado não conta para a ordem da km: relançar o valor certo funciona
insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents)
values (:'v1', :'org_a', (now() at time zone 'America/Sao_Paulo')::date - 3, :km0 + 520, 'ethanol', 35, 14350);

-- Outra conta não vê nem lança
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.assert((select count(*) from public.fuel_logs where vehicle_id = :'v1') = 0, 'RLS esconde abastecimentos');
select pg_temp.expect_error(format($q$insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (%L, %L, (now() at time zone 'America/Sao_Paulo')::date, %s, 'gasoline', 10, 6000)$q$, :'v1', :'org_a', :km0 + 2000), 'row-level security');

reset role;
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'fuel_logs') >= 3, 'auditoria de abastecimentos');
\echo '  ✓ abastecimentos: ordem da km, hodômetro, anulação com motivo, RLS e auditoria'
