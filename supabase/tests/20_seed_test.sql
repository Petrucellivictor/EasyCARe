-- Dados de demonstração existem e estão marcados.
create or replace function pg_temp.assert(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin if not coalesce(p_cond, false) then raise exception 'FALHOU: %', p_msg; end if; end $$;
select pg_temp.assert((select count(*) from public.vehicles where is_demo) = 2, 'veículos demo');
select pg_temp.assert((select count(*) from public.vehicles v join public.organizations o on o.id = v.org_id where v.is_demo and not o.is_demo) = 0, 'demo isolado em organização demo');
select pg_temp.assert((select count(*) from public.maintenance_records where is_demo) = 3, 'registros demo');
select pg_temp.assert((select current_km from public.vehicles where plate = 'DEM0A01') = 48200, 'km do demo preservada');
select pg_temp.assert((select count(*) from public.workshops where is_demo and status = 'approved') = 1, 'oficina demo');
select pg_temp.assert((select count(*) from public.vehicle_listings where is_demo and status = 'published' and not is_verified) = 2, 'anúncios demo publicados sem selo');
\echo '  ✓ dados de demonstração'
