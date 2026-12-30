-- Prazos do veículo: regras no banco, RLS, conclusão com renovação, sem apagar.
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

set role authenticated;
-- Dono (Ana) cria prazo; org_id e created_by vêm do banco, não do cliente
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on, created_by)
values (:'v1', gen_random_uuid(), 'licensing', 'Licenciamento 2027', current_date + 20, '00000000-0000-0000-0000-00000000000b')
returning id as d1 \gset
select pg_temp.assert((select org_id = :'org_a' and created_by = auth.uid() from public.vehicle_deadlines where id = :'d1'), 'org e autor definidos pelo banco');

-- Não duplica prazo aberto do mesmo tipo
select pg_temp.expect_error(format($q$insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (%L, %L, 'licensing', 'Outro licenciamento', current_date + 40)$q$, :'v1', :'org_a'), 'uq_deadline_open_kind');
-- "Outro" pode repetir
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (:'v1', :'org_a', 'other', 'Revisão do GNV', current_date + 60);
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (:'v1', :'org_a', 'other', 'Laudo do engate', current_date + 90);

-- Campos de origem são imutáveis
select pg_temp.expect_error(format($q$update public.vehicle_deadlines set kind = 'ipva' where id = %L$q$, :'d1'), 'IMMUTABLE_FIELDS');
-- Data pode ser corrigida enquanto aberto
update public.vehicle_deadlines set due_on = current_date + 25 where id = :'d1';

-- Outra pessoa não vê nem altera
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.assert((select count(*) from public.vehicle_deadlines where vehicle_id = :'v1') = 0, 'RLS esconde prazos de outra conta');
select pg_temp.expect_error(format($q$insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (%L, %L, 'ipva', 'IPVA', current_date)$q$, :'v1', :'org_a'), 'row-level security');
select pg_temp.expect_error(format($q$select public.complete_deadline(%L)$q$, :'d1'), 'NOT_FOUND|FORBIDDEN');

-- Conclusão com renovação: data nova precisa ser posterior
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.expect_error(format($q$select public.complete_deadline(%L, current_date)$q$, :'d1'), 'NEXT_DUE_BEFORE_CURRENT');
select public.complete_deadline(:'d1', current_date + 390) as d2 \gset
select pg_temp.assert((select completed_at is not null and completed_by = auth.uid() from public.vehicle_deadlines where id = :'d1'), 'prazo concluído com autor');
select pg_temp.assert((select renews_id = :'d1' and kind = 'licensing' and completed_at is null from public.vehicle_deadlines where id = :'d2'), 'renovação ligada ao anterior');

-- Prazo fechado fica congelado; não há delete
select pg_temp.expect_error(format($q$update public.vehicle_deadlines set due_on = current_date where id = %L$q$, :'d1'), 'DEADLINE_CLOSED');
delete from public.vehicle_deadlines where id = :'d2';
select pg_temp.assert((select count(*) from public.vehicle_deadlines where id = :'d2') = 1, 'delete não remove prazo');

-- Cancelamento exige motivo
select pg_temp.expect_error(format($q$update public.vehicle_deadlines set canceled_at = now() where id = %L$q$, :'d2'), 'check');
update public.vehicle_deadlines set canceled_at = now(), cancel_reason = 'Veículo vendido' where id = :'d2';
select pg_temp.expect_error(format($q$select public.complete_deadline(%L)$q$, :'d2'), 'DEADLINE_CLOSED');
-- Renovação só a partir de prazo concluído do mesmo veículo
select pg_temp.expect_error(format($q$insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on, renews_id) values (%L, %L, 'ipva', 'IPVA', current_date + 5, %L)$q$, :'v1', :'org_a', :'d2'), 'RENEWAL_INVALID');

-- Auditoria registra
reset role;
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'vehicle_deadlines') >= 3, 'auditoria de prazos');
\echo '  ✓ prazos do veículo: regras, RLS, renovação, cancelamento e auditoria'
