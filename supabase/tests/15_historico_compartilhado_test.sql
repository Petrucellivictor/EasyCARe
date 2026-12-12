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
select id as v1, org_id as org_a, plate as plate1 from public.vehicles where plate = 'ABC1D23' \gset

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at)
values (:'v1', gen_random_uuid(), repeat('a', 64), now() + interval '30 days') returning id as s1 \gset
select pg_temp.assert((select org_id = :'org_a' and created_by = auth.uid() and view_count = 0 from public.vehicle_share_links where id = :'s1'), 'org e autor pelo banco');

-- validade entre 1 hora e 180 dias; hash no formato certo
select pg_temp.expect_error(format($q$insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at) values (%L, %L, %L, now() + interval '10 minutes')$q$, :'v1', :'org_a', repeat('b', 64)), 'SHARE_EXPIRY_INVALID');
select pg_temp.expect_error(format($q$insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at) values (%L, %L, %L, now() + interval '200 days')$q$, :'v1', :'org_a', repeat('b', 64)), 'SHARE_EXPIRY_INVALID');
select pg_temp.expect_error(format($q$insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at) values (%L, %L, 'curto', now() + interval '2 days')$q$, :'v1', :'org_a'), 'check');

-- no máximo 5 links ativos por veículo
insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at)
select :'v1', :'org_a', repeat(x, 64), now() + interval '7 days' from unnest(array['c','d','e','f']) x;
select pg_temp.expect_error(format($q$insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at) values (%L, %L, %L, now() + interval '2 days')$q$, :'v1', :'org_a', repeat('9', 64)), 'SHARE_LIMIT');

-- conteúdo fixo; revogação uma vez
select pg_temp.expect_error(format($q$update public.vehicle_share_links set include_costs = true where id = %L$q$, :'s1'), 'SHARE_IMMUTABLE');
select pg_temp.expect_error(format($q$update public.vehicle_share_links set expires_at = now() + interval '90 days' where id = %L$q$, :'s1'), 'SHARE_IMMUTABLE');
update public.vehicle_share_links set revoked_at = now() where token_hash = repeat('c', 64);
select pg_temp.expect_error(format($q$update public.vehicle_share_links set revoked_at = null where token_hash = %L$q$, repeat('c', 64)), 'SHARE_IMMUTABLE');
delete from public.vehicle_share_links where id = :'s1';
select pg_temp.assert((select count(*) from public.vehicle_share_links where vehicle_id = :'v1') = 5, 'delete não remove links');

-- outra conta não vê nem cria links
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.assert((select count(*) from public.vehicle_share_links where vehicle_id = :'v1') = 0, 'RLS esconde links');
select pg_temp.expect_error(format($q$insert into public.vehicle_share_links(vehicle_id, org_id, token_hash, expires_at) values (%L, %L, %L, now() + interval '2 days')$q$, :'v1', :'org_a', repeat('8', 64)), 'row-level security');

-- visitante anônimo: relatório só com os campos permitidos
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.assert((public.shared_vehicle_report(repeat('0', 64))->>'status') = 'not_found', 'token desconhecido');
select pg_temp.assert((public.shared_vehicle_report(repeat('c', 64))->>'status') = 'revoked', 'link revogado');
select public.shared_vehicle_report(repeat('a', 64)) as rep \gset
select pg_temp.assert((:'rep'::jsonb->>'status') = 'ok', 'link válido');
select pg_temp.assert((:'rep'::jsonb->'vehicle'->>'plate') <> :'plate1' and (:'rep'::jsonb->'vehicle'->>'plate') like 'ABC-%3', 'placa mascarada por padrão');
select pg_temp.assert(not (:'rep'::jsonb ? 'org_id') and not (:'rep'::jsonb->'vehicle' ? 'renavam_encrypted') and not (:'rep'::jsonb->'vehicle' ? 'org_id'), 'sem dados internos');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements(:'rep'::jsonb->'records') e where e->>'total_cost_cents' is not null), 'sem valores quando include_costs = false');
select pg_temp.assert((select count(*) from public.vehicle_share_links) = 0, 'anônimo não lista links');

reset role;
select pg_temp.assert((select view_count = 1 and last_viewed_at is not null from public.vehicle_share_links where token_hash = repeat('a', 64)), 'visualização contada');
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'vehicle_share_links') >= 2, 'auditoria de links');
\echo '  ✓ histórico compartilhado: validade, limite, revogação, campos expostos, RLS e auditoria'
