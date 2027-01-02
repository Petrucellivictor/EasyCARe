-- =====================================================================
-- EasyCARe — Cliente sem o app e arquivos da OS (DT-038, DT-039)
-- 1. Cadastro de balcão: uma conta sem membros, ligada a uma única oficina, guarda os veículos do cliente.
--    Assim OS, entrega, histórico e garantia usam as mesmas regras de sempre.
-- 2. Agendamento marcado pela oficina (telefone ou balcão).
-- 3. Link da OS: o cliente acompanha e responde ao orçamento sem conta. Só o hash do link fica guardado.
-- 4. Resposta dada pessoalmente ou por telefone, registrada pela oficina e identificada assim em toda tela.
-- 5. Arquivos da OS.
-- Cliente que usa o app continua decidindo só pela conta dele.
-- =====================================================================

create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- ############ 1. Cadastro de balcão ############
alter table public.organizations alter column owner_id drop not null;
alter table public.organizations add column walk_in_workshop_id uuid references public.workshops(id) on delete restrict;
alter table public.organizations add constraint organizations_dono_ou_oficina check ((owner_id is null) = (walk_in_workshop_id is not null));
create index idx_organizations_walk_in on public.organizations(walk_in_workshop_id, created_at) where walk_in_workshop_id is not null;
comment on column public.organizations.walk_in_workshop_id is 'Conta sem titular, criada pela oficina para um cliente que não usa o app. Não tem membros.';

alter table public.workshop_customers add column org_id uuid unique references public.organizations(id) on delete restrict;
alter table public.workshop_customers add column erased_at timestamptz;
comment on column public.workshop_customers.erased_at is 'Dados removidos a pedido do cliente: o cadastro não volta a ser usado.';
comment on column public.workshop_customers.org_id is 'Preenchido só em cliente que não usa o app.';

-- Gravação interna: só funções deste arquivo ligam. A API não executa set_config.
create or replace function public.walk_in_writing() returns boolean
language sql stable set search_path = '' as $$ select coalesce(current_setting('easycare.walk_in', true), '') = 'on' $$;
revoke execute on function public.walk_in_writing() from public, anon;
grant execute on function public.walk_in_writing() to authenticated, service_role;

create or replace function public.tg_customer_org_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or public.walk_in_writing() then return new; end if;
  if tg_op = 'UPDATE' and old.erased_at is not null then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
  -- Cadastro não muda de oficina: mover o cliente passaria o controle dele para outra equipe.
  if tg_op = 'UPDATE' and (new.workshop_id is distinct from old.workshop_id or old.org_id is not null and new.user_id is distinct from old.user_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if new.erased_at is distinct from (case when tg_op = 'UPDATE' then old.erased_at end) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if new.org_id is distinct from (case when tg_op = 'UPDATE' then old.org_id end) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return new;
end $$;
create trigger trg_customer_org_guard before insert or update on public.workshop_customers for each row execute function public.tg_customer_org_guard();
-- Apagar o cliente deixaria o veículo sem contato e a conta órfã: a saída é erase_walk_in.
create or replace function public.tg_customer_keep() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and old.org_id is not null then raise exception 'CUSTOMER_IN_USE'; end if;
  return old;
end $$;
create trigger trg_customer_keep before delete on public.workshop_customers for each row execute function public.tg_customer_keep();

create or replace function public.walk_in_shop(p_vehicle uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select o.walk_in_workshop_id from public.vehicles v join public.organizations o on o.id = v.org_id where v.id = p_vehicle;
$$;
revoke execute on function public.walk_in_shop(uuid) from public, anon, authenticated;

-- Cliente de balcão utilizável: da mesma oficina nos dois registros e sem remoção de dados.
create or replace function public.walk_in_customer_ok(p_customer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workshop_customers c join public.organizations o on o.id = c.org_id
                  where c.id = p_customer and o.walk_in_workshop_id = c.workshop_id and c.erased_at is null);
$$;
revoke execute on function public.walk_in_customer_ok(uuid) from public, anon, authenticated;

-- O limite do plano é do dono da conta. Aqui quem limita é register_walk_in.
select pg_temp.patch('public.tg_enforce_vehicle_limit()', '  -- não revelar dados do plano de outra organização',
$p$  if public.walk_in_writing() and exists (select 1 from public.organizations o where o.id = new.org_id and o.walk_in_workshop_id is not null) then
    return new;
  end if;
  -- não revelar dados do plano de outra organização$p$);

/* p_vehicle: vehicle_type, make_name, model_name, model_year, plate, hull_registration, fuel, color, current_km */
create or replace function public.register_walk_in(p_ws uuid, p_customer uuid, p_name text, p_phone text, p_email text, p_vehicle jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid; v_plate text := nullif(upper(regexp_replace(coalesce(p_vehicle ->> 'plate', ''), '[^A-Za-z0-9]', '', 'g')), '');
  v_hull text := nullif(upper(btrim(p_vehicle ->> 'hull_registration')), '');
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.workshops where id = p_ws and status = 'approved' for update;
  if not found then raise exception 'WORKSHOP_NOT_AVAILABLE'; end if;
  if (select count(*) from public.vehicles v join public.organizations o on o.id = v.org_id
       where o.walk_in_workshop_id = p_ws and v.created_at > now() - interval '24 hours') >= 150 then
    raise exception 'WALK_IN_DAILY_LIMIT' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.vehicles v join public.organizations o on o.id = v.org_id
              where o.walk_in_workshop_id = p_ws and v.archived_at is null and (v.plate = v_plate or v.hull_registration = v_hull)) then
    raise exception 'WALK_IN_VEHICLE_EXISTS' using errcode = 'P0001';
  end if;
  perform set_config('easycare.walk_in', 'on', true);
  if p_customer is null then
    if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'NAME_REQUIRED'; end if;
    insert into public.organizations(kind, name, walk_in_workshop_id) values ('personal', btrim(p_name), p_ws) returning id into v_org;
    insert into public.workshop_customers(workshop_id, name, phone, email, org_id)
    values (p_ws, btrim(p_name), nullif(left(btrim(p_phone), 30), ''), nullif(lower(btrim(p_email)), ''), v_org);
  else
    select org_id into v_org from public.workshop_customers where id = p_customer and workshop_id = p_ws;
    if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
    if v_org is null then raise exception 'CUSTOMER_USES_APP' using errcode = 'P0001'; end if;
    if not public.walk_in_customer_ok(p_customer) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
    if (select count(*) from public.vehicles where org_id = v_org and archived_at is null) >= 50 then raise exception 'WALK_IN_VEHICLE_LIMIT' using errcode = 'P0001'; end if;
  end if;
  insert into public.vehicles(org_id, created_by, vehicle_type, make_name, model_name, model_year, plate, hull_registration, fuel, color, current_km)
  values (v_org, auth.uid(), (p_vehicle ->> 'vehicle_type')::public.vehicle_type, btrim(p_vehicle ->> 'make_name'), btrim(p_vehicle ->> 'model_name'),
          (p_vehicle ->> 'model_year')::int, v_plate, v_hull, (p_vehicle ->> 'fuel')::public.fuel_type, nullif(btrim(p_vehicle ->> 'color'), ''), coalesce((p_vehicle ->> 'current_km')::int, 0))
  returning id into v_id;
  insert into public.vehicle_access_grants(vehicle_id, workshop_id, scope, granted_by) values (v_id, p_ws, 'history', auth.uid());
  perform set_config('easycare.walk_in', 'off', true);
  return v_id;
end $$;
revoke execute on function public.register_walk_in(uuid, uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.register_walk_in(uuid, uuid, text, text, text, jsonb) to authenticated;

-- Corrige o cadastro. A leitura (km ou horas) não muda por aqui: ela vem das OS.
create or replace function public.update_walk_in(p_customer uuid, p_name text, p_phone text, p_email text, p_vehicle uuid default null, p_data jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.workshop_customers;
begin
  select * into c from public.workshop_customers where id = p_customer for update;
  if not found or not public.is_workshop_member(c.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if c.org_id is null then raise exception 'CUSTOMER_USES_APP' using errcode = 'P0001'; end if;
  if not public.walk_in_customer_ok(c.id) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'NAME_REQUIRED'; end if;
  update public.workshop_customers set name = btrim(p_name), phone = nullif(left(btrim(p_phone), 30), ''), email = nullif(lower(btrim(p_email)), '') where id = c.id;
  update public.organizations set name = btrim(p_name) where id = c.org_id;
  if p_vehicle is not null then
    update public.vehicles set vehicle_type = (p_data ->> 'vehicle_type')::public.vehicle_type, make_name = btrim(p_data ->> 'make_name'), model_name = btrim(p_data ->> 'model_name'),
           model_year = (p_data ->> 'model_year')::int, plate = nullif(upper(regexp_replace(coalesce(p_data ->> 'plate', ''), '[^A-Za-z0-9]', '', 'g')), ''),
           hull_registration = nullif(upper(btrim(p_data ->> 'hull_registration')), ''), fuel = (p_data ->> 'fuel')::public.fuel_type, color = nullif(btrim(p_data ->> 'color'), '')
     where id = p_vehicle and org_id = c.org_id;
    if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  end if;
end $$;
revoke execute on function public.update_walk_in(uuid, text, text, text, uuid, jsonb) from public, anon;
grant execute on function public.update_walk_in(uuid, text, text, text, uuid, jsonb) to authenticated;

-- A OS aberta para veículo de balcão fica no cliente do cadastro, não em quem digitou.
select pg_temp.patch('public.open_service_order(uuid,uuid,uuid,integer,text)', '  select coalesce(a.requested_by, o.owner_id), a.contact_name, a.contact_phone',
$p$  if public.walk_in_shop(p_vehicle) is not null then
    select id into v_customer from public.workshop_customers where workshop_id = p_ws and org_id = v_org;
    if v_customer is null then raise exception 'NO_VEHICLE_GRANT' using errcode = '42501'; end if;
    if not public.walk_in_customer_ok(v_customer) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
  end if;
  select coalesce(a.requested_by, o.owner_id), a.contact_name, a.contact_phone$p$);
select pg_temp.patch('public.open_service_order(uuid,uuid,uuid,integer,text)', '  select id into v_customer from public.workshop_customers where workshop_id = p_ws and user_id = v_owner;',
'  if v_customer is null then
    select id into v_customer from public.workshop_customers where workshop_id = p_ws and user_id = v_owner;
  end if;');

-- ############ 2. Agendamento marcado pela oficina ############
alter table public.appointments add column booked_by_workshop boolean not null default false;
create or replace function public.tg_appointment_origin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.booked_by_workshop := old.booked_by_workshop;
  elsif not public.walk_in_writing() then new.booked_by_workshop := false; end if;
  return new;
end $$;
create trigger trg_appointment_origin before insert or update on public.appointments for each row execute function public.tg_appointment_origin();

-- Usa as vagas e a capacidade de sempre. Nasce confirmado: a conversa já aconteceu.
create or replace function public.book_walk_in(p_ws uuid, p_vehicle uuid, p_start timestamptz, p_services uuid[] default '{}', p_description text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; c public.workshop_customers; v_id uuid;
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if public.walk_in_shop(p_vehicle) is distinct from p_ws then raise exception 'CUSTOMER_USES_APP' using errcode = 'P0001'; end if;
  select org_id into v_org from public.vehicles where id = p_vehicle and archived_at is null;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.workshop_customers where workshop_id = p_ws and org_id = v_org;
  perform set_config('easycare.walk_in', 'on', true);
  insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, service_ids, catalog_ids, description, contact_name, contact_phone, booked_by_workshop)
  values (p_vehicle, v_org, p_ws, auth.uid(), p_start, coalesce(p_services, '{}'),
          array(select distinct s.catalog_id from public.workshop_services s where s.id = any (coalesce(p_services, '{}')) and s.workshop_id = p_ws and s.catalog_id is not null),
          nullif(btrim(p_description), ''), c.name, c.phone, true) returning id into v_id;
  update public.appointments set status = 'confirmed' where id = v_id;
  perform set_config('easycare.walk_in', 'off', true);
  return v_id;
end $$;
revoke execute on function public.book_walk_in(uuid, uuid, timestamptz, uuid[], text) from public, anon;
grant execute on function public.book_walk_in(uuid, uuid, timestamptz, uuid[], text) to authenticated;

-- ############ 3 e 4. Resposta do cliente ao orçamento ############
alter table public.quote_approvals alter column decided_by drop not null;
alter table public.quote_approvals
  add column channel text not null default 'app' check (channel in ('app','link','workshop')),
  add column signer_name text check (char_length(signer_name) between 2 and 120),
  add constraint quote_approvals_autor check (case channel when 'link' then decided_by is null else decided_by is not null end);
comment on column public.quote_approvals.channel is 'app: conta do cliente. link: endereço da OS, sem conta. workshop: a oficina registrou o que o cliente disse.';

-- Aprovação pelo link não tem usuário: a hora continua obrigatória, e quem respondeu está em quote_approvals.
alter table public.service_order_items drop constraint service_order_items_check;
alter table public.service_order_items add constraint service_order_items_aprovacao check (approval_status <> 'approved' or approved_at is not null);
select pg_temp.patch('public.tg_item_approval_guard()', '    if auth.uid() is null or not',
$p$    if coalesce(current_setting('easycare.quote_channel', true), '') in ('link','workshop') and public.walk_in_shop(v_vehicle) is not null then
      new.approved_by := case when current_setting('easycare.quote_channel', true) = 'workshop' then auth.uid() end;
      new.approved_at := now();
      return new;
    end if;
    if auth.uid() is null or not$p$);

-- O corpo de decide_quote vira função interna: app, link e balcão seguem a mesma conta, a mesma trava e a mesma conferência do que foi visto.
do $do$
declare v_def text := pg_get_functiondef('public.decide_quote(uuid,uuid[],quote_decision,text,text)'::regprocedure); v_new text;
begin
  v_new := replace(v_def, 'FUNCTION public.decide_quote(p_so uuid, p_approved uuid[], p_decision quote_decision, p_fingerprint text, p_note text DEFAULT NULL::text)',
                          'FUNCTION public.apply_quote_decision(p_so uuid, p_approved uuid[], p_decision quote_decision, p_fingerprint text, p_note text, p_channel text, p_signer text)');
  v_new := replace(v_new, 'if not found or not public.can_manage_vehicle(v_so.vehicle_id) then', 'if not found then');
  v_new := replace(v_new, 'decided_by, items, discount_cents, total_cents)', 'decided_by, items, discount_cents, total_cents, channel, signer_name)');
  v_new := replace(v_new, 'auth.uid(), v_items, v_so.discount_cents, v_total);', 'case when p_channel <> ''link'' then auth.uid() end, v_items, v_so.discount_cents, v_total, p_channel, p_signer);');
  if v_new not like '%apply_quote_decision%' or v_new like '%can_manage_vehicle%' or v_new not like '%channel, signer_name)%' or v_new not like '%v_total, p_channel, p_signer);%' then
    raise exception 'decide_quote mudou: reveja esta migration';
  end if;
  execute v_new;
end $do$;
revoke execute on function public.apply_quote_decision(uuid, uuid[], public.quote_decision, text, text, text, text) from public, anon, authenticated;

create or replace function public.decide_quote(p_so uuid, p_approved uuid[], p_decision public.quote_decision, p_fingerprint text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.service_orders s where s.id = p_so and public.can_manage_vehicle(s.vehicle_id)) then
    raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501';
  end if;
  perform public.apply_quote_decision(p_so, p_approved, p_decision, p_fingerprint, p_note, 'app', null);
end $$;

-- A oficina registra a resposta dada no balcão ou por telefone. Fica no nome de quem registrou.
create or replace function public.record_quote_answer(p_so uuid, p_approved uuid[], p_decision public.quote_decision, p_fingerprint text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_name text;
begin
  select * into v_so from public.service_orders where id = p_so;
  if not found or not public.is_workshop_member(v_so.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if public.walk_in_shop(v_so.vehicle_id) is distinct from v_so.workshop_id then raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501'; end if;
  if p_decision = 'clarification_requested' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'ANSWER_NOTE_REQUIRED' using errcode = 'P0001'; end if;
  select name into v_name from public.workshop_customers where id = v_so.customer_id;
  perform set_config('easycare.quote_channel', 'workshop', true);
  perform public.apply_quote_decision(p_so, p_approved, p_decision, p_fingerprint, left(p_note, 1000), 'workshop', v_name);
  perform set_config('easycare.quote_channel', '', true);
end $$;
revoke execute on function public.record_quote_answer(uuid, uuid[], public.quote_decision, text, text) from public, anon;
grant execute on function public.record_quote_answer(uuid, uuid[], public.quote_decision, text, text) to authenticated;

-- ############ Arquivos da OS ############
create table public.service_order_files (
  id uuid primary key default gen_random_uuid(),
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  kind text not null check (kind in ('before','during','after','invoice','report','other')),
  path text not null unique,
  name text not null check (char_length(name) between 1 and 160),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','image/heic','application/pdf')),
  note text check (char_length(note) <= 300),
  visible_to_customer boolean not null default true,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_so_files on public.service_order_files(service_order_id, created_at);
alter table public.service_order_files enable row level security;
create policy mfa_required on public.service_order_files as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy so_files_select on public.service_order_files for select to authenticated using (exists (
  select 1 from public.service_orders s where s.id = service_order_id
     and (public.is_workshop_member(s.workshop_id) or visible_to_customer and public.is_org_member(public.vehicle_org(s.vehicle_id)))));
create policy so_files_insert on public.service_order_files for insert to authenticated with check (created_by = auth.uid() and exists (
  select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)));
create policy so_files_update on public.service_order_files for update to authenticated using (exists (
  select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)));
create policy so_files_delete on public.service_order_files for delete to authenticated using (exists (
  select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)));
revoke all on public.service_order_files from anon, authenticated;
grant select, delete on public.service_order_files to authenticated;
grant insert (service_order_id, kind, path, name, mime_type, note, visible_to_customer, created_by) on public.service_order_files to authenticated;
grant update (visible_to_customer) on public.service_order_files to authenticated;
grant all on public.service_order_files to service_role;

create or replace function public.tg_so_file_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status public.service_order_status;
begin
  if public.anonymizing() then return coalesce(new, old); end if;
  select status into v_status from public.service_orders where id = coalesce(new.service_order_id, old.service_order_id) for update;
  if tg_op = 'INSERT' then
    -- Nota fiscal costuma sair depois da entrega: só a OS cancelada não recebe arquivo.
    if v_status = 'canceled' then raise exception 'SO_CLOSED'; end if;
    if exists (select 1 from public.service_orders s join public.workshop_customers c on c.id = s.customer_id where s.id = new.service_order_id and c.erased_at is not null) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
    if new.path not like 'order/' || new.service_order_id || '/%' or new.path like '%..%' then raise exception 'FILE_PATH_INVALID'; end if;
    if (select count(*) from public.service_order_files where service_order_id = new.service_order_id) >= 60 then raise exception 'SO_FILE_LIMIT' using errcode = 'P0001'; end if;
    return new;
  end if;
  -- OS encerrada é registro: nada some nem é escondido do cliente. Mostrar um arquivo interno continua possível.
  if v_status in ('delivered','canceled') and (tg_op = 'DELETE' or not new.visible_to_customer) then raise exception 'SO_CLOSED'; end if;
  return coalesce(new, old);
end $$;
create trigger trg_so_file_rules before insert or update or delete on public.service_order_files for each row execute function public.tg_so_file_rules();
create trigger trg_queue_file_removal after update or delete on public.service_order_files for each row execute function public.tg_queue_file_removal('workshop-files', 'path');

select pg_temp.patch('public.workshop_file_access(text,boolean)', $p$    when 'signature' then$p$, $p$    when 'order' then
      return exists (select 1 from public.service_orders s where s.id = v_id
                     and case when p_write then public.is_workshop_member(s.workshop_id) and s.status <> 'canceled'
                              else public.is_workshop_member(s.workshop_id)
                                or public.is_org_member(public.vehicle_org_internal(s.vehicle_id))
                                   and exists (select 1 from public.service_order_files f where f.path = p_name and f.visible_to_customer) end);
    when 'signature' then$p$);
select pg_temp.patch('public.storage_path_in_use(text,text)', 'or exists (select 1 from public.warranty_files where path = p_path)',
  'or exists (select 1 from public.warranty_files where path = p_path) or exists (select 1 from public.service_order_files where path = p_path)');

-- ############ 3. Link da OS ############
create table public.service_order_links (
  id uuid primary key default gen_random_uuid(),
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  view_count int not null default 0 check (view_count >= 0),
  last_viewed_at timestamptz
);
create index idx_so_links on public.service_order_links(service_order_id);
alter table public.service_order_links enable row level security;
create policy mfa_required on public.service_order_links as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy so_links_select on public.service_order_links for select to authenticated using (exists (
  select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)));
revoke all on public.service_order_links from anon, authenticated;
grant select (id, service_order_id, expires_at, revoked_at, created_by, created_at, view_count, last_viewed_at) on public.service_order_links to authenticated;
grant all on public.service_order_links to service_role;
create trigger trg_audit_so_links after insert on public.service_order_links for each row execute function public.tg_audit();

create or replace function public.create_order_link(p_so uuid, p_token_hash text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_until timestamptz := now() + interval '60 days';
begin
  select * into v_so from public.service_orders where id = p_so for update;
  if not found or not public.is_workshop_member(v_so.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if public.walk_in_shop(v_so.vehicle_id) is distinct from v_so.workshop_id then raise exception 'CUSTOMER_USES_APP' using errcode = 'P0001'; end if;
  if v_so.status = 'canceled' then raise exception 'SO_CLOSED'; end if;
  if not public.walk_in_customer_ok(v_so.customer_id) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
  if (select count(*) from public.service_order_links where service_order_id = p_so and created_at > now() - interval '24 hours') >= 20 then raise exception 'LINK_LIMIT' using errcode = 'P0001'; end if;
  insert into public.service_order_links(service_order_id, token_hash, expires_at, created_by) values (p_so, p_token_hash, v_until, auth.uid());
  return v_until;
end $$;
create or replace function public.revoke_order_links(p_so uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not exists (select 1 from public.service_orders s where s.id = p_so and public.is_workshop_member(s.workshop_id)) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.service_order_links set revoked_at = now() where service_order_id = p_so and revoked_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.create_order_link(uuid, text), public.revoke_order_links(uuid) from public, anon;
grant execute on function public.create_order_link(uuid, text), public.revoke_order_links(uuid) to authenticated;

-- Link válido, ou nulo. A oficina suspensa continua acessível: o veículo do cliente está lá.
create or replace function public.order_link(p_token_hash text) returns public.service_order_links
language sql stable security definer set search_path = '' as $$
  select l.* from public.service_order_links l where l.token_hash = p_token_hash;
$$;
revoke execute on function public.order_link(text) from public, anon, authenticated;

create or replace function public.order_by_link(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.service_order_links; s public.service_orders; v public.vehicles; w public.workshops;
begin
  l := public.order_link(p_token_hash);
  if l.id is null then return jsonb_build_object('status', 'not_found'); end if;
  if l.revoked_at is not null then return jsonb_build_object('status', 'revoked'); end if;
  if l.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  select * into s from public.service_orders where id = l.service_order_id;
  select * into v from public.vehicles where id = s.vehicle_id;
  select * into w from public.workshops where id = s.workshop_id;
  -- A conferência da própria oficina não conta como abertura do cliente.
  if auth.uid() is null or not public.is_workshop_member(s.workshop_id) then
    update public.service_order_links set view_count = view_count + 1, last_viewed_at = now() where id = l.id;
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'staff', auth.uid() is not null and public.is_workshop_member(s.workshop_id),
    'workshop', jsonb_build_object('name', w.name, 'phone', w.phone, 'suspended', w.status = 'suspended'),
    'order', jsonb_build_object('number', s.number, 'status', s.status, 'created_at', s.created_at, 'estimated_completion', s.estimated_completion,
      'requested_services', s.requested_services, 'diagnosis', s.diagnosis, 'recommended_services', s.recommended_services, 'discount_cents', s.discount_cents),
    'vehicle', jsonb_build_object('vehicle_type', v.vehicle_type, 'make_name', v.make_name, 'model_name', v.model_name, 'model_year', v.model_year,
      'plate', case when v.plate is not null then left(v.plate, 3) || '-' || repeat('•', 3) || right(v.plate, 1) end),
    'quote', public.quote_fingerprint(s.id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'description', i.description, 'part_brand', i.part_brand, 'part_reference', i.part_reference,
        'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents, 'is_additional', i.is_additional, 'approval_status', i.approval_status) order by i.created_at, i.id)
      from public.service_order_items i where i.service_order_id = s.id), '[]'::jsonb),
    'answers', coalesce((select jsonb_agg(jsonb_build_object('decision', q.decision, 'note', q.note, 'channel', q.channel, 'decided_at', q.decided_at, 'signer_name', q.signer_name) order by q.decided_at desc)
      from public.quote_approvals q where q.service_order_id = s.id), '[]'::jsonb),
    'warranties', coalesce((select jsonb_agg(jsonb_build_object('part_name', g.part_name, 'warranty_until', g.warranty_until, 'km_limit', g.km_limit) order by g.warranty_until)
      from public.warranties g where g.service_order_id = s.id), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'name', f.name, 'mime_type', f.mime_type, 'note', f.note) order by f.created_at, f.id)
      from public.service_order_files f where f.service_order_id = s.id and f.visible_to_customer), '[]'::jsonb));
end $$;

create or replace function public.order_link_file(p_token_hash text, p_file uuid) returns text
language sql stable security definer set search_path = '' as $$
  select f.path from public.service_order_links l join public.service_order_files f on f.service_order_id = l.service_order_id
   where l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now() and f.id = p_file and f.visible_to_customer;
$$;

create or replace function public.answer_by_link(p_token_hash text, p_approved uuid[], p_decision public.quote_decision, p_fingerprint text, p_note text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.service_order_links; s public.service_orders;
begin
  l := public.order_link(p_token_hash);
  if l.id is null or l.revoked_at is not null or l.expires_at <= now() then raise exception 'LINK_CLOSED' using errcode = 'P0001'; end if;
  select * into s from public.service_orders where id = l.service_order_id for update;
  -- Não prova quem está do outro lado, mas impede a oficina de responder por engano com a própria conta aberta.
  if auth.uid() is not null and public.is_workshop_member(s.workshop_id) then raise exception 'LINK_IS_FOR_CUSTOMER' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'SIGNER_REQUIRED' using errcode = 'P0001'; end if;
  if char_length(p_note) > 1000 then raise exception 'NOTE_TOO_LONG' using errcode = 'P0001'; end if;
  if (select count(*) from public.quote_approvals q where q.service_order_id = s.id and q.channel = 'link' and q.decided_at > now() - interval '24 hours') >= 20 then
    raise exception 'ANSWER_LIMIT' using errcode = 'P0001';
  end if;
  perform set_config('easycare.quote_channel', 'link', true);
  perform public.apply_quote_decision(s.id, p_approved, p_decision, p_fingerprint, p_note, 'link', btrim(p_name));
  perform set_config('easycare.quote_channel', '', true);
  return jsonb_build_object('order_id', s.id, 'workshop_id', s.workshop_id, 'number', s.number);
end $$;
revoke execute on function public.order_by_link(text), public.order_link_file(text, uuid), public.answer_by_link(text, uuid[], public.quote_decision, text, text, text) from public;
grant execute on function public.order_by_link(text), public.order_link_file(text, uuid), public.answer_by_link(text, uuid[], public.quote_decision, text, text, text) to anon, authenticated, service_role;

-- ############ Remoção dos dados do cliente de balcão (LGPD) ############
-- Ficam datas, leitura, itens e valores; sai o que identifica a pessoa. A oficina é quem recebe o pedido dela.
create or replace function public.scrub_walk_in(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.workshop_customers; v_vehicles uuid[]; v_orders uuid[];
  v_personal constant text[] := array['plate','hull_registration','name','phone','email','notes','note','signer_name','contact_name','contact_phone','description','diagnosis','recommended_services','requested_services','conditions','response_note','void_reason','photo_path'];
begin
  select * into c from public.workshop_customers where id = p_customer and org_id is not null for update;
  if not found then return; end if;
  v_vehicles := array(select id from public.vehicles where org_id = c.org_id);
  v_orders := array(select id from public.service_orders where vehicle_id = any (v_vehicles));
  update public.service_order_links set revoked_at = coalesce(revoked_at, now()) where service_order_id = any (v_orders);
  update public.appointments set contact_name = null, contact_phone = null, description = null, response_note = null where org_id = c.org_id;
  update public.appointment_events set note = null where note is not null and appointment_id in (select id from public.appointments where org_id = c.org_id);
  -- Texto livre pode citar a pessoa: sai inteiro. Itens, peças, datas e valores ficam.
  update public.service_orders set requested_services = null, diagnosis = null, recommended_services = null where id = any (v_orders);
  update public.service_order_status_history set note = null where service_order_id = any (v_orders) and note is not null;
  update public.maintenance_records set description = null, notes = null, void_reason = case when void_reason is not null then 'Texto removido a pedido do titular.' end where org_id = c.org_id;
  update public.vehicle_odometer_readings set note = null where vehicle_id = any (v_vehicles) and note is not null;
  update public.warranties set conditions = null where vehicle_id = any (v_vehicles) and conditions is not null;
  delete from public.notifications n where n.org_id = c.org_id or n.vehicle_id = any (v_vehicles) or exists (select 1 from unnest(v_orders) o where n.link like '/app/oficina/os/' || o || '%');
  update public.quote_approvals set signer_name = null, note = null where service_order_id = any (v_orders);
  delete from public.service_order_files where service_order_id = any (v_orders);
  delete from public.checklist_photos where checklist_id in (select id from public.checklists where service_order_id = any (v_orders));
  update public.checklist_items set note = null, photo_path = null where (note is not null or photo_path is not null) and checklist_id in (select id from public.checklists where service_order_id = any (v_orders));
  update public.checklists set notes = null where service_order_id = any (v_orders) and notes is not null;
  delete from public.warranty_files where warranty_id in (select id from public.warranties where service_order_id = any (v_orders));
  update public.vehicles set plate = null, hull_registration = null, notes = null, photo_path = null, archived_at = coalesce(archived_at, now()) where id = any (v_vehicles);
  update public.organizations set name = 'Cliente removido' where id = c.org_id;
  update public.workshop_customers set name = 'Cliente removido', phone = null, email = null, erased_at = coalesce(erased_at, now()) where id = c.id;
  update public.audit_logs set metadata = case when jsonb_typeof(metadata -> 'changed') = 'object'
           then jsonb_set(metadata - v_personal, '{changed}', (metadata -> 'changed') - v_personal) else metadata - v_personal end
   where org_id = c.org_id and jsonb_typeof(metadata) = 'object';
end $$;
revoke execute on function public.scrub_walk_in(uuid) from public, anon, authenticated;

-- Chamada pelo servidor, como anonymize_user: a marca que libera registros encerrados não vale para a API comum.
create or replace function public.erase_walk_in(p_customer uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.workshop_customers;
begin
  select * into c from public.workshop_customers where id = p_customer;
  if not found or not exists (select 1 from public.workshop_employees e where e.workshop_id = c.workshop_id and e.user_id = p_actor and e.is_active and e.role in ('owner','manager')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if c.org_id is null then raise exception 'CUSTOMER_USES_APP' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.organizations o where o.id = c.org_id and o.walk_in_workshop_id = c.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if exists (select 1 from public.service_orders s where s.customer_id = c.id and s.status not in ('delivered','canceled'))
     or exists (select 1 from public.appointments a where a.org_id = c.org_id and a.status in ('requested','reschedule_proposed','confirmed')) then
    raise exception 'CUSTOMER_HAS_OPEN_ORDER' using errcode = 'P0001';
  end if;
  perform set_config('easycare.anonymize', 'on', true);
  perform public.scrub_walk_in(c.id);
  perform set_config('easycare.anonymize', 'off', true);
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, org_id) values (p_actor, 'customer.erased', 'workshop_customers', c.id::text, c.org_id);
end $$;
revoke execute on function public.erase_walk_in(uuid, uuid) from public, anon, authenticated;
grant execute on function public.erase_walk_in(uuid, uuid) to service_role;

-- Oficina de uma pessoa só que é encerrada: os clientes de balcão só existiam nela.
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', '  delete from public.workshop_photos where workshop_id = any (v_shops);',
'  perform public.scrub_walk_in(c.id) from public.workshop_customers c where c.workshop_id = any (v_shops) and c.org_id is not null;
  delete from public.workshop_photos where workshop_id = any (v_shops);');
-- Cliente de balcão não lê a conversa do app: abrir uma só guardaria texto que ninguém do outro lado vê.
create or replace function public.tg_no_walk_in_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.organizations where id = new.org_id and walk_in_workshop_id is not null) then raise exception 'CHAT_CLOSED'; end if;
  return new;
end $$;
revoke execute on function public.tg_no_walk_in_chat() from public, anon, authenticated;
create trigger trg_no_walk_in_chat before insert on public.chat_conversations for each row execute function public.tg_no_walk_in_chat();
-- Veículo e horário lançados pela oficina não são crescimento do app: ficam fora do relatório.
select pg_temp.patch('public.admin_growth_report(int)', 'from public.vehicles where not is_demo', 'from public.vehicles where not is_demo and org_id not in (select id from public.organizations where walk_in_workshop_id is not null)');
select pg_temp.patch('public.admin_growth_report(int)', 'where not v.is_demo', 'where not v.is_demo and not a.booked_by_workshop');
-- Funcionário que exclui a conta não leva o que anotou em nome do cliente de balcão: o contato do horário e a justificativa da resposta são do cliente e da oficina.
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'union all select contact_name from public.appointments where requested_by = p_user', 'union all select contact_name from public.appointments where requested_by = p_user and not booked_by_workshop');
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'union all select contact_phone from public.appointments where requested_by = p_user', 'union all select contact_phone from public.appointments where requested_by = p_user and not booked_by_workshop');
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'where decided_by = p_user and note is not null)', 'where decided_by = p_user and channel <> ''workshop'' and note is not null)');
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'description = null where requested_by = p_user or org_id = any (v_closed);', 'description = null where requested_by = p_user and not booked_by_workshop or org_id = any (v_closed);');
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'update public.quote_approvals set note = null where decided_by = p_user;', 'update public.quote_approvals set note = null where decided_by = p_user and channel <> ''workshop'';');
-- Cliente do app que exclui a conta leva os arquivos das OS dele.
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', '  delete from public.vehicle_specifications where vehicle_id = any (v_vehicles);',
'  delete from public.service_order_files where service_order_id in (select id from public.service_orders where vehicle_id = any (v_vehicles));
  delete from public.vehicle_specifications where vehicle_id = any (v_vehicles);');

-- Gatilho não é chamado pela API.
revoke execute on function public.tg_customer_org_guard(), public.tg_customer_keep(), public.tg_appointment_origin(), public.tg_so_file_rules() from public, anon, authenticated;
