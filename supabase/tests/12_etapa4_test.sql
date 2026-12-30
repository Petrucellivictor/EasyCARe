-- Etapa 4: administração, níveis de acesso, moderação, auditoria e relatório da oficina.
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
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1', 'root@teste.local',    '{"full_name":"Root"}'),
 ('00000000-0000-0000-0000-0000000000e2', 'suporte@teste.local', '{"full_name":"Suporte"}'),
 ('00000000-0000-0000-0000-0000000000e3', 'xavier@teste.local',  '{"full_name":"Xavier"}');
update public.profiles set platform_role = 'super_admin' where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set platform_role = 'support' where id = '00000000-0000-0000-0000-0000000000e2';
select id as org_d from public.organizations where owner_id = '00000000-0000-0000-0000-0000000000d1' \gset
select id as l1 from public.vehicle_listings limit 1 \gset
select id as ws from public.workshops where name = 'Auto Fábio' \gset

set role authenticated;
-- ===== Usuários e níveis de acesso ========================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e3', false);
select pg_temp.expect_error($q$select * from public.admin_user_directory()$q$, 'FORBIDDEN');
select pg_temp.expect_error($q$select * from public.admin_org_overview()$q$, 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', false);
select pg_temp.assert((select count(*) from public.admin_user_directory('xavier')) = 1, 'suporte busca usuário por e-mail');
select pg_temp.assert((select total from public.admin_user_directory(null, 'super_admin') limit 1) = 1, 'filtro por nível');
select pg_temp.expect_error($q$select public.admin_set_platform_role('00000000-0000-0000-0000-0000000000e3', 'admin')$q$, 'FORBIDDEN');
select pg_temp.assert((select count(*) from public.admin_org_overview()) > 0, 'suporte vê contas');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pg_temp.expect_error($q$select public.admin_set_platform_role('00000000-0000-0000-0000-0000000000e1', 'admin')$q$, 'CANNOT_CHANGE_OWN_ROLE');
select public.admin_set_platform_role('00000000-0000-0000-0000-0000000000e3', 'moderator');
select pg_temp.assert((select platform_role from public.profiles where id = '00000000-0000-0000-0000-0000000000e3') = 'moderator', 'super_admin define nível');
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'profiles' and entity_id = '00000000-0000-0000-0000-0000000000e3') >= 1, 'troca de nível auditada');
select pg_temp.assert((select plan_code from public.admin_org_overview() where org_id = :'org_d') = 'family', 'visão de contas com plano');

-- ===== Assinaturas: downgrade respeita limite de pessoas ==================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', false); -- admin
select pg_temp.expect_error(format($q$select public.change_org_plan(%L, 'free')$q$, :'org_d'), 'PLAN_DOWNGRADE_BLOCKED.*pessoas');

-- ===== Moderação ===========================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.listing_reports(listing_id, reporter_id, reason) values (:'l1', auth.uid(), 'Preço suspeito') returning id as rep \gset
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e3', false); -- moderador
update public.listing_reports set status = 'dismissed', handled_by = '00000000-0000-0000-0000-00000000000b' where id = :'rep';
select pg_temp.assert((select handled_by from public.listing_reports where id = :'rep') = '00000000-0000-0000-0000-0000000000e3', 'quem tratou é registrado pelo banco');
update public.reviews set is_hidden = true where workshop_id = :'ws';
select pg_temp.assert((select count(*) from public.reviews where workshop_id = :'ws' and is_hidden) = 1, 'moderador oculta avaliação');
select pg_temp.expect_error(format($q$update public.reviews set rating = 1 where workshop_id = %L$q$, :'ws'), 'REVIEW_IMMUTABLE');
select pg_temp.assert((select count(*) from public.workshop_ratings() where workshop_id = :'ws') = 0, 'avaliação oculta sai da média');
update public.reviews set is_hidden = false where workshop_id = :'ws';

-- Pedido LGPD
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.data_subject_requests(user_id, kind, details) values (auth.uid(), 'access', 'Quero meus dados') returning id as dsr \gset
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', false); -- suporte
update public.data_subject_requests set status = 'completed', response = 'Exportação enviada' where id = :'dsr';
select pg_temp.assert((select resolved_by from public.data_subject_requests where id = :'dsr') = '00000000-0000-0000-0000-0000000000e2', 'resolução LGPD registrada');
select public.admin_log_action('auth_ban', 'user', '00000000-0000-0000-0000-00000000000b', '{"until":"2099-01-01"}');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect_error($q$select public.admin_log_action('x', 'user', '1')$q$, 'FORBIDDEN');

-- ===== Relatório da oficina ================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d5', false); -- mecânico
select pg_temp.expect_error(format($q$select * from public.workshop_monthly_report(%L)$q$, :'ws'), 'FORBIDDEN');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false); -- dono
select pg_temp.assert((select count(*) from public.workshop_monthly_report(:'ws', 6)) = 6, '6 meses no relatório');
select pg_temp.assert((select delivered = 1 and revenue_cents = 225000 and labor_cents = 30000 and parts_cents = 200000
                       from public.workshop_monthly_report(:'ws', 1)), 'faturamento do mês com desconto');

reset role;
select pg_temp.assert((select count(*) from public.audit_logs where entity_type = 'workshops') >= 1, 'aprovação de oficina auditada');
select pg_temp.assert((select count(*) from public.audit_logs where action = 'auth_ban') = 1, 'ação externa auditada');
\echo '  ✓ etapa 4: usuários, níveis de acesso, assinaturas, moderação, auditoria e relatório da oficina'
