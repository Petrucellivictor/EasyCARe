-- Histórico compartilhado: validade, limite, revogação, campos expostos e RLS.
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
select id as v1, org_id as org_a, current_km as km0 from public.vehicles where plate = 'ABC1D23' \gset
-- motorista na conta da Ana (sem passar pelo limite do plano, só para o teste)
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000a7', 'davi.motorista@teste.local', '{"full_name":"Davi Motorista"}');
set session_replication_role = replica;
insert into public.organization_members(org_id, user_id, role) values (:'org_a', '00000000-0000-0000-0000-0000000000a7', 'driver');
set session_replication_role = default;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a7', false);
-- tudo certo: resultado ok, sem aviso
insert into public.vehicle_checklists(vehicle_id, org_id, km, items)
values (:'v1', gen_random_uuid(), :km0 + 50, '[{"key":"pneus","label":"Pneus","status":"ok"},{"key":"luzes","label":"Luzes","status":"ok"},{"key":"estepe","label":"Estepe","status":"na"}]')
returning id as c1 \gset
select pg_temp.assert((select result = 'ok' and org_id = :'org_a' and created_by = auth.uid() from public.vehicle_checklists where id = :'c1'), 'resultado ok calculado pelo banco');
select pg_temp.assert((select current_km = :km0 + 50 from public.vehicles where id = :'v1'), 'checklist atualiza a km');

-- resultado é calculado, não aceito do cliente
insert into public.vehicle_checklists(vehicle_id, org_id, result, items)
values (:'v1', :'org_a', 'ok', '[{"key":"freios","label":"Freios","status":"fail","note":"pedal baixo"},{"key":"luzes","label":"Luzes","status":"attention"}]')
returning id as c2 \gset
select pg_temp.assert((select result = 'blocked' from public.vehicle_checklists where id = :'c2'), 'item com problema bloqueia');

-- validações
select pg_temp.expect_error(format($q$insert into public.vehicle_checklists(vehicle_id, org_id, items) values (%L, %L, '[]')$q$, :'v1', :'org_a'), 'CHECKLIST_INVALID');
select pg_temp.expect_error(format($q$insert into public.vehicle_checklists(vehicle_id, org_id, items) values (%L, %L, '[{"key":"a1","label":"X","status":"talvez"}]')$q$, :'v1', :'org_a'), 'CHECKLIST_INVALID');
select pg_temp.expect_error(format($q$insert into public.vehicle_checklists(vehicle_id, org_id, items) values (%L, %L, '[{"key":"pneus","label":"P","status":"ok"},{"key":"pneus","label":"P","status":"ok"}]')$q$, :'v1', :'org_a'), 'CHECKLIST_INVALID');
select pg_temp.expect_error(format($q$insert into public.vehicle_checklists(vehicle_id, org_id, items) values (%L, %L, '[{"key":"pneus","label":"P","status":"na"}]')$q$, :'v1', :'org_a'), 'CHECKLIST_EMPTY');
select pg_temp.expect_error(format($q$insert into public.vehicle_checklists(vehicle_id, org_id, km, items) values (%L, %L, 10, '[{"key":"pneus","label":"P","status":"ok"}]')$q$, :'v1', :'org_a'), 'KM_DECREASE');

-- imutável
select pg_temp.expect_error(format($q$update public.vehicle_checklists set notes = 'x' where id = %L$q$, :'c2'), 'permission denied');
select pg_temp.expect_error(format($q$delete from public.vehicle_checklists where id = %L$q$, :'c2'), 'permission denied');

-- a dona recebe o aviso; o motorista não
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.assert((select count(*) from public.notifications where kind = 'vehicle_check' and vehicle_id = :'v1') = 1, 'gestora avisada do problema');
select pg_temp.assert((select body like 'Davi Motorista apontou: Freios%' from public.notifications where kind = 'vehicle_check' and vehicle_id = :'v1'), 'aviso cita os itens');
select pg_temp.assert((select count(*) from public.vehicle_checklists where vehicle_id = :'v1') = 2, 'dona vê os checklists');

-- outra conta não vê nem registra
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.assert((select count(*) from public.vehicle_checklists where vehicle_id = :'v1') = 0, 'RLS esconde checklists');
select pg_temp.expect_error(format($q$insert into public.vehicle_checklists(vehicle_id, org_id, items) values (%L, %L, '[{"key":"pneus","label":"P","status":"ok"}]')$q$, :'v1', :'org_a'), 'row-level security');

reset role;
-- remove o motorista de teste para não afetar os próximos testes
delete from public.organization_members where user_id = '00000000-0000-0000-0000-0000000000a7';
\echo '  ✓ checklist pré-viagem: resultado calculado, validação, hodômetro, aviso aos gestores, imutabilidade e RLS'
