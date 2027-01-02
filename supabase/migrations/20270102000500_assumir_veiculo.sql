-- =====================================================================
-- EasyCARe — O cliente assume na própria conta o veículo cadastrado pela oficina (DT-041)
-- 1. Quem tem o link da OS e entra na conta pede. O link não prova quem é: a oficina confirma.
-- 2. Ao confirmar, tudo o que é do cadastro de balcão muda de conta em uma transação, e a conta vazia deixa de existir.
-- 3. Registro encerrado não é reescrito: os gatilhos só deixam trocar o dono da linha, e nada mais.
-- =====================================================================

create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- ############ Pedido ############
create table public.walk_in_claims (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.workshop_customers(id) on delete cascade,
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  link_id uuid references public.service_order_links(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','confirmed','refused','canceled','expired')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  constraint walk_in_claims_decisao check ((status = 'pending') = (decided_at is null))
);
comment on table public.walk_in_claims is 'Pedido de quem abriu o link da OS para levar o cadastro de balcão para a própria conta. Nome e e-mail não são copiados: vêm da conta na hora de mostrar.';
create unique index uq_walk_in_claims_pending on public.walk_in_claims(customer_id) where status = 'pending';
create index idx_walk_in_claims_customer on public.walk_in_claims(customer_id, created_at desc);
create index idx_walk_in_claims_user on public.walk_in_claims(user_id, created_at desc);
create index idx_walk_in_claims_link on public.walk_in_claims(link_id, created_at desc);
create index idx_walk_in_claims_workshop on public.walk_in_claims(workshop_id) where status = 'pending';
alter table public.walk_in_claims enable row level security;
create policy mfa_required on public.walk_in_claims as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy walk_in_claims_select on public.walk_in_claims for select to authenticated using (user_id = (select auth.uid()) or public.is_workshop_member(workshop_id));
-- Só as funções abaixo gravam. A pessoa não vê quem da oficina decidiu.
revoke all on public.walk_in_claims from anon, authenticated;
grant select (id, customer_id, workshop_id, user_id, status, created_at, decided_at) on public.walk_in_claims to authenticated;
grant all on public.walk_in_claims to service_role;
create trigger trg_audit_walk_in_claims after insert or update on public.walk_in_claims for each row execute function public.tg_audit();

-- Pedido sem resposta há 7 dias não segura o cadastro: a oficina ainda pode responder, até outro pedido tomar o lugar.
create or replace function public.walk_in_claim_holds(p_created timestamptz) returns boolean
language sql stable set search_path = '' as $$ select p_created > now() - interval '7 days' $$;
revoke execute on function public.walk_in_claim_holds(timestamptz) from public, anon, authenticated;

-- Situação do pedido para quem está vendo o link. 'busy': há um pedido de outra conta.
create or replace function public.walk_in_claim_state(p_customer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then 'none'
    when exists (select 1 from public.walk_in_claims where customer_id = p_customer and status = 'pending' and user_id = auth.uid() and public.walk_in_claim_holds(created_at)) then 'pending'
    when exists (select 1 from public.walk_in_claims where customer_id = p_customer and status = 'pending' and public.walk_in_claim_holds(created_at)) then 'busy'
    else coalesce((select case status when 'refused' then 'refused' end from public.walk_in_claims where customer_id = p_customer and user_id = auth.uid() order by created_at desc limit 1), 'none') end;
$$;
revoke execute on function public.walk_in_claim_state(uuid) from public, anon, authenticated;

-- Repetir o pedido pendente não cria outro: `created` diz se a oficina precisa ser avisada.
create or replace function public.request_walk_in_claim(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.service_order_links; s public.service_orders; v_pending uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  l := public.order_link(p_token_hash);
  if l.id is null or l.revoked_at is not null or l.expires_at <= now() then raise exception 'LINK_CLOSED' using errcode = 'P0001'; end if;
  select * into s from public.service_orders where id = l.service_order_id;
  if public.is_workshop_member(s.workshop_id) then raise exception 'CLAIM_IS_FOR_CUSTOMER' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('walk-in-claim:' || auth.uid(), 0));
  perform 1 from public.workshop_customers where id = s.customer_id for update;
  -- A espera pela trava pode ter durado até a remoção ou a passagem do cadastro.
  if public.walk_in_shop(s.vehicle_id) is distinct from s.workshop_id then raise exception 'LINK_CLOSED' using errcode = 'P0001'; end if;
  if not public.walk_in_customer_ok(s.customer_id) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
  -- O antigo fica registrado como vencido, e o lugar dele fica livre.
  update public.walk_in_claims set status = 'expired', decided_at = now() where customer_id = s.customer_id and status = 'pending' and not public.walk_in_claim_holds(created_at);
  select user_id into v_pending from public.walk_in_claims where customer_id = s.customer_id and status = 'pending';
  if v_pending = auth.uid() then return jsonb_build_object('created', false, 'workshop_id', s.workshop_id, 'customer_id', s.customer_id); end if;
  if v_pending is not null then raise exception 'CLAIM_PENDING' using errcode = 'P0001'; end if;
  if (select count(*) from public.walk_in_claims where link_id = l.id and user_id = auth.uid() and created_at > now() - interval '24 hours') >= 3
     -- teto por link, somando contas: folgado para um estranho que pede e desiste não barrar o cliente certo
     or (select count(*) from public.walk_in_claims where link_id = l.id and created_at > now() - interval '24 hours') >= 10
     or (select count(*) from public.walk_in_claims where user_id = auth.uid() and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'CLAIM_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.walk_in_claims(customer_id, workshop_id, user_id, link_id) values (s.customer_id, s.workshop_id, auth.uid(), l.id);
  return jsonb_build_object('created', true, 'workshop_id', s.workshop_id, 'customer_id', s.customer_id);
end $$;
revoke execute on function public.request_walk_in_claim(text) from public, anon;
grant execute on function public.request_walk_in_claim(text) to authenticated;

-- Quem pediu desiste pelo mesmo link. O pedido fica registrado e continua contando nos limites.
create or replace function public.cancel_walk_in_claim(p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  select o.customer_id into v_customer from public.service_orders o where o.id = (public.order_link(p_token_hash)).service_order_id;
  perform 1 from public.workshop_customers where id = v_customer for update;
  update public.walk_in_claims set status = 'canceled', decided_at = now() where customer_id = v_customer and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'CLAIM_CLOSED' using errcode = 'P0001'; end if;
  update public.notifications set read_at = now() where link = '/app/oficina/clientes/' || v_customer and read_at is null;
end $$;
revoke execute on function public.cancel_walk_in_claim(text) from public, anon;
grant execute on function public.cancel_walk_in_claim(text) to authenticated;

-- Quem pediu, para o responsável ou o gerente conferir. Só enquanto o pedido espera resposta. O resto da equipe vê apenas que há um pedido.
create or replace function public.pending_walk_in_claim(p_customer uuid) returns table (id uuid, full_name text, email text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.id, p.full_name, u.email::text, k.created_at from public.walk_in_claims k
    join public.profiles p on p.id = k.user_id join auth.users u on u.id = k.user_id
   where k.customer_id = p_customer and k.status = 'pending' and public.is_workshop_member(k.workshop_id, array['owner','manager']::public.workshop_role[]);
$$;
revoke execute on function public.pending_walk_in_claim(uuid) from public, anon;
grant execute on function public.pending_walk_in_claim(uuid) to authenticated;

-- ############ Troca de conta ############
-- Ligada só por decide_walk_in_claim. Cada gatilho confere que nada além do dono da linha mudou.
create or replace function public.walk_in_moving() returns boolean
language sql stable set search_path = '' as $$ select coalesce(current_setting('easycare.walk_in_move', true), '') = 'on' $$;
revoke execute on function public.walk_in_moving() from public, anon;
grant execute on function public.walk_in_moving() to authenticated, service_role;

-- O limite do plano continua valendo; só a exigência de quem grava ser da conta sai, porque quem confirma é a oficina.
select pg_temp.patch('public.tg_enforce_vehicle_limit()', 'if auth.uid() is not null and not public.is_org_member(', 'if auth.uid() is not null and not public.walk_in_moving() and not public.is_org_member(');
select pg_temp.patch('public.tg_appointment_rules()', '  if new.vehicle_id <> old.vehicle_id or new.org_id <> old.org_id',
$p$  if public.walk_in_moving() and (to_jsonb(new) - array['org_id','requested_by','booked_by_workshop','updated_at']) = (to_jsonb(old) - array['org_id','requested_by','booked_by_workshop','updated_at']) then return new; end if;
  if new.vehicle_id <> old.vehicle_id or new.org_id <> old.org_id$p$);
select pg_temp.patch('public.tg_appointment_origin()', $p$if tg_op = 'UPDATE' then new.booked_by_workshop := old.booked_by_workshop;$p$,
$p$if tg_op = 'UPDATE' then
    if not public.walk_in_moving() then new.booked_by_workshop := old.booked_by_workshop; end if;$p$);
-- Horário já concluído guarda quem marcou. Uma OS aberta por ele é do dono do veículo, não do funcionário.
select pg_temp.patch('public.open_service_order(uuid,uuid,uuid,integer,text)', 'select coalesce(a.requested_by, o.owner_id),', 'select coalesce(case when not a.booked_by_workshop then a.requested_by end, o.owner_id),');
select pg_temp.patch('public.tg_records_immutable()', '  if old.voided_at is not null then',
$p$  -- total_cost_cents é calculado pelo banco e ainda não tem valor aqui.
  if public.walk_in_moving() and (to_jsonb(new) - array['org_id','total_cost_cents']) = (to_jsonb(old) - array['org_id','total_cost_cents']) then return new; end if;
  if old.voided_at is not null then$p$);
select pg_temp.patch('public.tg_so_rules()', '  if (new.workshop_id, new.vehicle_id, new.number',
$p$  if public.walk_in_moving() and (to_jsonb(new) - array['customer_id','updated_at']) = (to_jsonb(old) - array['customer_id','updated_at']) then return new; end if;
  if (new.workshop_id, new.vehicle_id, new.number$p$);

create or replace function public.decide_walk_in_claim(p_claim uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.walk_in_claims; c public.workshop_customers; v_from uuid; v_to uuid; v_known uuid; v_active int; v_max int; v_vehicles uuid[]; v_booked jsonb; v_page text; v_left boolean; r record;
begin
  select * into k from public.walk_in_claims where id = p_claim;
  -- Mesmo papel que remove os dados do cliente: entregar o histórico à pessoa errada não tem volta.
  if not found or not public.is_workshop_member(k.workshop_id, array['owner','manager']::public.workshop_role[]) or k.user_id = auth.uid() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_accept is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  -- Mesma ordem da exclusão de conta (perfil primeiro): uma espera a outra em vez de deixar veículo em conta encerrada.
  perform 1 from public.profiles where id = k.user_id and deleted_at is null for share;
  if not found then raise exception 'CLAIM_CLOSED' using errcode = 'P0001'; end if;
  select * into c from public.workshop_customers where id = k.customer_id for update;
  if not found then raise exception 'CLAIM_CLOSED' using errcode = 'P0001'; end if;
  select * into k from public.walk_in_claims where id = p_claim and status = 'pending' for update;
  if not found then raise exception 'CLAIM_CLOSED' using errcode = 'P0001'; end if;
  v_page := '/app/oficina/clientes/' || c.id;

  if not p_accept then
    update public.walk_in_claims set status = 'refused', decided_at = now(), decided_by = auth.uid() where id = k.id;
    update public.notifications set read_at = now() where link = v_page and read_at is null;
    return jsonb_build_object('user_id', k.user_id, 'vehicles', '[]'::jsonb);
  end if;

  if not public.walk_in_customer_ok(c.id) then raise exception 'CUSTOMER_ERASED' using errcode = 'P0001'; end if;
  v_from := c.org_id;
  select id into v_to from public.organizations where owner_id = k.user_id and kind = 'personal' order by created_at limit 1;
  if v_to is null then raise exception 'CLAIM_NO_GARAGE' using errcode = 'P0001'; end if;
  -- Mesma ordem da entrega (OS antes da conta), para as duas não se travarem.
  perform 1 from public.service_orders where vehicle_id in (select id from public.vehicles where org_id = v_from) order by id for update;
  -- Travar a conta antiga segura veículo ou horário que outra pessoa da oficina esteja gravando nela agora.
  perform 1 from public.organizations where id = v_from for update;
  perform 1 from public.organizations where id = v_to for update;
  -- Um link criado ao mesmo tempo ou termina antes, e é encerrado abaixo, ou espera e é recusado.
  perform 1 from public.service_orders where vehicle_id in (select id from public.vehicles where org_id = v_from) order by id for update;
  if exists (select 1 from public.vehicles a join public.vehicles b on b.org_id = v_to and b.archived_at is null and (b.plate = a.plate or b.hull_registration = a.hull_registration)
              where a.org_id = v_from and a.archived_at is null) then
    raise exception 'CLAIM_VEHICLE_EXISTS' using errcode = 'P0001';
  end if;
  select count(*) into v_active from public.vehicles where org_id = v_from and archived_at is null;
  v_max := (public.org_plan_internal(v_to)).max_vehicles;
  if v_active > 0 and v_max is not null and v_active + (select count(*) from public.vehicles where org_id = v_to and archived_at is null) > v_max then
    raise exception 'CLAIM_VEHICLE_LIMIT' using errcode = 'P0001';
  end if;

  v_vehicles := array(select id from public.vehicles where org_id = v_from);
  perform set_config('easycare.walk_in_move', 'on', true);
  perform set_config('easycare.walk_in', 'on', true);
  update public.vehicles set org_id = v_to where org_id = v_from;
  -- Horário em aberto passa a ser do cliente: avisos, lembrete, conversa e OS o tratam como qualquer outro do app. Quem marcou fica na auditoria.
  select coalesce(jsonb_object_agg(id, requested_by), '{}') into v_booked from public.appointments where org_id = v_from and status in ('requested','reschedule_proposed','confirmed');
  update public.appointments set org_id = v_to, requested_by = k.user_id, booked_by_workshop = false where org_id = v_from and status in ('requested','reschedule_proposed','confirmed');
  update public.appointments set org_id = v_to where org_id = v_from;
  update public.maintenance_records set org_id = v_to where org_id = v_from;
  update public.notifications set org_id = v_to where org_id = v_from;
  -- A trilha segue o veículo: o novo dono a consulta, e a exclusão da conta dele também a alcança.
  update public.audit_logs set org_id = v_to where org_id = v_from;

  select id into v_known from public.workshop_customers where workshop_id = c.workshop_id and user_id = k.user_id and id <> c.id order by created_at limit 1 for update;
  if v_known is null then
    update public.workshop_customers set user_id = k.user_id, org_id = null where id = c.id;
  else
    update public.workshop_customers set org_id = null where id = c.id;
    update public.workshop_customers set phone = coalesce(phone, c.phone), email = coalesce(email, c.email), created_at = least(created_at, c.created_at) where id = v_known;
    update public.service_orders set customer_id = v_known where customer_id = c.id;
    update public.walk_in_claims set customer_id = v_known where customer_id = c.id;
    delete from public.workshop_customers where id = c.id;
  end if;
  perform set_config('easycare.walk_in', 'off', true);
  perform set_config('easycare.walk_in_move', 'off', true);

  update public.service_order_links set revoked_at = now() where revoked_at is null and service_order_id in (select id from public.service_orders where vehicle_id = any (v_vehicles));
  update public.walk_in_claims set status = 'confirmed', decided_at = now(), decided_by = auth.uid() where id = k.id;
  update public.notifications set read_at = coalesce(read_at, now()), link = '/app/oficina/clientes' where link = v_page;

  -- Apagar a conta levaria junto o que tivesse ficado nela. Tabela nova que alguém esqueça de mover interrompe tudo aqui.
  for r in select f.conrelid::regclass as t, a.attname as col from pg_catalog.pg_constraint f
             join pg_catalog.pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1]
            where f.contype = 'f' and f.confrelid = 'public.organizations'::regclass loop
    execute format('select exists (select 1 from %s where %I = $1)', r.t, r.col) into v_left using v_from;
    if v_left then raise exception 'CLAIM_LEFTOVER: %', r.t using errcode = 'P0001'; end if;
  end loop;
  delete from public.organizations where id = v_from;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, org_id, metadata)
  values (auth.uid(), 'customer.claimed', 'workshop_customers', coalesce(v_known, c.id)::text, v_to, jsonb_build_object('from_org', v_from, 'from_customer', c.id, 'claim', k.id, 'vehicles', to_jsonb(v_vehicles), 'appointments_booked_by', v_booked));
  -- O servidor calcula o plano de manutenção dos ativos: cadastro de balcão não tem um.
  return jsonb_build_object('user_id', k.user_id, 'vehicles', array(select id from public.vehicles where id = any (v_vehicles) and archived_at is null));
end $$;
revoke execute on function public.decide_walk_in_claim(uuid, boolean) from public, anon;
grant execute on function public.decide_walk_in_claim(uuid, boolean) to authenticated;

-- ############ Link da OS ############
-- Encerrado porque o veículo mudou de conta: o dono segue para a OS dele. Para os demais é só um link encerrado.
select pg_temp.patch('public.order_by_link(text)', $p$  if l.revoked_at is not null then return jsonb_build_object('status', 'revoked'); end if;$p$,
$p$  if l.revoked_at is not null and auth.uid() is not null and exists (select 1 from public.service_orders o where o.id = l.service_order_id and public.is_org_member(public.vehicle_org_internal(o.vehicle_id))) then
    return jsonb_build_object('status', 'claimed', 'order_id', l.service_order_id);
  end if;
  if l.revoked_at is not null then return jsonb_build_object('status', 'revoked'); end if;$p$);
select pg_temp.patch('public.order_by_link(text)', $p$    'quote', public.quote_fingerprint(s.id),$p$, $p$    'claim', public.walk_in_claim_state(s.customer_id),
    'quote', public.quote_fingerprint(s.id),$p$);

-- ############ LGPD ############
-- Cadastro removido ou conta excluída: o pedido sai junto, porque liga uma pessoa ao cadastro.
select pg_temp.patch('public.scrub_walk_in(uuid)', '  update public.service_order_links set revoked_at = coalesce(revoked_at, now())',
$p$  delete from public.walk_in_claims where customer_id = c.id;
  delete from public.notifications where link = '/app/oficina/clientes/' || c.id;
  update public.service_order_links set revoked_at = coalesce(revoked_at, now())$p$);
-- A remoção espera uma confirmação em andamento e enxerga o resultado dela.
select pg_temp.patch('public.erase_walk_in(uuid,uuid)', '  select * into c from public.workshop_customers where id = p_customer;', '  select * into c from public.workshop_customers where id = p_customer for update;');
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', '  delete from public.driver_licenses where user_id = p_user;', '  delete from public.walk_in_claims where user_id = p_user;
  delete from public.driver_licenses where user_id = p_user;');
-- O que foi respondido pelo link ou no balcão, antes de o cliente assumir o veículo, também é texto dele.
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', 'union all select sender_name from public.listing_messages where sender_id = p_user) n',
$p$union all select sender_name from public.listing_messages where sender_id = p_user
      union all select name from public.workshop_customers where user_id = p_user
      union all select phone from public.workshop_customers where user_id = p_user
      union all select contact_name from public.appointments where booked_by_workshop and org_id = any (v_closed)
      union all select contact_phone from public.appointments where booked_by_workshop and org_id = any (v_closed)
      union all select q.signer_name from public.quote_approvals q join public.service_orders s on s.id = q.service_order_id
                 where q.channel <> 'app' and (s.vehicle_id = any (v_vehicles) or s.customer_id in (select id from public.workshop_customers where user_id = p_user))) n$p$);
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', $p$where decided_by = p_user and channel <> 'workshop' and note is not null);$p$,
$p$where decided_by = p_user and channel <> 'workshop' and note is not null
                   union select q.note from public.quote_approvals q join public.service_orders s on s.id = q.service_order_id
                    where q.channel <> 'app' and q.note is not null and (s.vehicle_id = any (v_vehicles) or s.customer_id in (select id from public.workshop_customers where user_id = p_user)));$p$);
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', $p$update public.quote_approvals set note = null where decided_by = p_user and channel <> 'workshop';$p$,
$p$update public.quote_approvals set note = null where decided_by = p_user and channel <> 'workshop';
  update public.quote_approvals set signer_name = null, note = null where channel <> 'app' and service_order_id in (
    select id from public.service_orders where vehicle_id = any (v_vehicles) or customer_id in (select id from public.workshop_customers where user_id = p_user));$p$);
