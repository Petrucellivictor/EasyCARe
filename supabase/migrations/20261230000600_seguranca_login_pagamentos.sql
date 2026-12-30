-- =====================================================================
-- EasyCARe — Segurança do login (duas etapas) e das assinaturas pagas
-- =====================================================================

-- ---------- 1. Verificação em duas etapas valendo no banco -------------------
-- Quem ativou um autenticador só acessa dados com a sessão confirmada pelo
-- código (aal2). Sem usuário na sessão (servidor, visitante) não há o que exigir.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is null
      or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke execute on function public.mfa_ok() from public;
grant execute on function public.mfa_ok() to anon, authenticated, service_role;

create or replace function public.is_org_member(p_org uuid, p_roles public.org_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.org_id = p_org and m.user_id = auth.uid()
      and (p_roles is null or m.role = any(p_roles))
  ) and public.mfa_ok();
$$;

-- Equipe da plataforma: duas etapas é obrigatória, mesmo para quem ainda não ativou.
create or replace function public.is_platform_staff(p_roles public.platform_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.deleted_at is null
      and p.platform_role <> 'user'
      and (p_roles is null or p.platform_role = 'super_admin' or p.platform_role = any(p_roles))
  );
$$;

create or replace function public.is_workshop_member(p_ws uuid, p_roles public.workshop_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workshop_employees e
    where e.workshop_id = p_ws and e.user_id = auth.uid() and e.is_active
      and (p_roles is null or e.role = any(p_roles))
  ) and public.mfa_ok();
$$;

create or replace function public.workshop_has_grant(p_vehicle uuid, p_scope public.grant_scope default 'basic')
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.vehicle_access_grants g
    join public.workshop_employees e on e.workshop_id = g.workshop_id and e.user_id = auth.uid() and e.is_active
    where g.vehicle_id = p_vehicle and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
      and (g.scope = p_scope or (p_scope = 'basic') or (p_scope = 'history' and g.scope = 'documents'))
  ) and public.mfa_ok();
$$;

-- Trava única em todas as tabelas: cobre também as políticas que comparam só
-- user_id/created_by com auth.uid(). RESTRICTIVE soma-se às demais (E lógico).
-- Onde há leitura pública (visitante), só a escrita é travada; a leitura de
-- linhas não públicas já passa pelas funções acima.
do $$
declare t text; c text;
begin
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'public' loop
    execute format('drop policy if exists mfa_required on public.%I', t);
    foreach c in array array['insert','update','delete'] loop
      execute format('drop policy if exists mfa_required_%s on public.%I', c, t);
    end loop;
    if exists (select 1 from pg_catalog.pg_policies p where p.schemaname = 'public' and p.tablename = t and 'anon' = any(p.roles)) then
      execute format('create policy mfa_required_insert on public.%I as restrictive for insert to authenticated with check ((select public.mfa_ok()))', t);
      execute format('create policy mfa_required_update on public.%I as restrictive for update to authenticated using ((select public.mfa_ok()))', t);
      execute format('create policy mfa_required_delete on public.%I as restrictive for delete to authenticated using ((select public.mfa_ok()))', t);
    else
      execute format('create policy mfa_required on public.%I as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t);
    end if;
  end loop;
end $$;
drop policy if exists mfa_required on storage.objects;
create policy mfa_required on storage.objects as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Funções que criam conta, vínculo ou oficina ignoram o RLS: a trava vai no gatilho.
create or replace function public.tg_require_mfa() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  return new;
end $$;
revoke execute on function public.tg_require_mfa() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['organizations','organization_members','workshops','workshop_employees'] loop
    execute format('drop trigger if exists trg_require_mfa on public.%I', t);
    execute format('create trigger trg_require_mfa before insert on public.%I for each row execute function public.tg_require_mfa()', t);
  end loop;
end $$;
