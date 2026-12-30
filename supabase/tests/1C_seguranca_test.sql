-- Segurança: duas etapas valendo no RLS e assinaturas pagas.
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
create or replace function pg_temp.login(p_user text, p_aal text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_user, false); perform set_config('request.jwt.claim.aal', p_aal, false); end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

reset role;
select pg_temp.login('', '');
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000c0001', 'mfa@teste.local',   '{"full_name":"Com Duas Etapas"}'),
 ('00000000-0000-0000-0000-0000000c0002', 'sem@teste.local',   '{"full_name":"Sem Duas Etapas"}'),
 ('00000000-0000-0000-0000-0000000c0003', 'equipe@teste.local','{"full_name":"Equipe Nova"}');
update public.profiles set platform_role = 'admin' where id = '00000000-0000-0000-0000-0000000c0003';
insert into auth.mfa_factors(user_id, status) values
 ('00000000-0000-0000-0000-0000000c0001', 'verified'), ('00000000-0000-0000-0000-0000000c0002', 'unverified');
select id as org_m from public.organizations where owner_id = '00000000-0000-0000-0000-0000000c0001' \gset
select id as org_s from public.organizations where owner_id = '00000000-0000-0000-0000-0000000c0002' \gset
insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, current_km)
 values (:'org_m', '00000000-0000-0000-0000-0000000c0001', 'car', 'Fiat', 'Uno', 1000) returning id as veh \gset
insert into public.notifications(user_id, kind, title, body) values ('00000000-0000-0000-0000-0000000c0001', 'system', 'Aviso', 'Texto');

-- ===== Toda tabela pública e o Storage têm a trava ==========================
select pg_temp.assert(not exists (
  select 1 from pg_tables t where t.schemaname = 'public'
   and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename and p.permissive = 'RESTRICTIVE' and p.policyname like 'mfa_required%')
     <> case when exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename and 'anon' = any(p.roles)) then 3 else 1 end
), 'toda tabela nova precisa da política mfa_required');
select pg_temp.assert(exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'mfa_required'), 'Storage com trava');

-- ===== Só com a senha (aal1), quem tem duas etapas não lê nem escreve ========
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000c0001', 'aal1');
select pg_temp.assert(not public.mfa_ok(), 'sessão só com senha não vale');
select pg_temp.assert((select count(*) from public.vehicles) = 0, 'não lê veículos');
select pg_temp.assert((select count(*) from public.profiles) = 0, 'não lê o próprio perfil');
select pg_temp.assert((select count(*) from public.notifications) = 0, 'não lê as próprias notificações');
select pg_temp.assert((select count(*) from public.organization_members) = 0, 'não lê vínculos');
select pg_temp.assert((select count(*) from public.subscription_plans) > 0, 'planos continuam públicos');
select pg_temp.assert(not public.can_manage_vehicle(:'veh'), 'não administra veículo');
select pg_temp.expect_error($q$insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://fcm.googleapis.com/x', 'a', 'b')$q$, 'row-level security');
select pg_temp.expect_error($q$select public.create_organization('Burla', 'family')$q$, 'MFA_REQUIRED');
select pg_temp.expect_error(format($q$select public.record_maintenance(%L, 'Troca', current_date, 1000, 'self', '{}'::uuid[])$q$, :'veh'), 'FORBIDDEN');
-- Com o código (aal2), tudo volta.
select pg_temp.login('00000000-0000-0000-0000-0000000c0001', 'aal2');
select pg_temp.assert((select count(*) from public.vehicles) = 1 and (select count(*) from public.notifications) = 1 and public.can_manage_vehicle(:'veh'), 'com o código acessa os dados');
-- Quem não terminou de ativar não fica trancado.
select pg_temp.login('00000000-0000-0000-0000-0000000c0002', 'aal1');
select pg_temp.assert((select count(*) from public.profiles) = 1 and public.is_org_member(:'org_s'), 'sem autenticador ativo, a senha basta');

-- ===== Equipe da plataforma: duas etapas é obrigatória ========================
select pg_temp.login('00000000-0000-0000-0000-0000000c0003', 'aal1');
select pg_temp.assert(not public.is_platform_staff(), 'equipe sem duas etapas não tem poderes');
select pg_temp.assert((select platform_role from public.profiles where id = auth.uid()) = 'admin', 'mas lê o próprio perfil para poder ativar');
select pg_temp.expect_error($q$select * from public.admin_org_overview()$q$, 'FORBIDDEN');
select pg_temp.login('00000000-0000-0000-0000-0000000c0003', 'aal2');
select pg_temp.assert(public.is_platform_staff(array['admin']::public.platform_role[]), 'com o código, a equipe trabalha');
reset role;
select pg_temp.login('', '');
