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

-- ---------- 2. Assinaturas pagas (Asaas) --------------------------------------
-- Uma linha por assinatura criada no gateway:
--   pending     criada, ainda sem pagamento (não muda o plano)
--   active      é a que sustenta o plano da conta (no máximo uma por conta)
--   superseded  trocada por outra; falta o gateway confirmar o cancelamento
--   canceled    cancelamento confirmado pelo gateway
create table if not exists public.gateway_checkouts (
  gateway_subscription_id text primary key,
  gateway             text not null default 'asaas',
  gateway_customer_id text not null,
  org_id              uuid not null references public.organizations(id) on delete cascade,
  plan_id             uuid not null references public.subscription_plans(id),
  billing_cycle       public.billing_cycle not null,
  amount_cents        int not null check (amount_cents > 0),
  state               text not null default 'pending' check (state in ('pending','active','superseded','canceled')),
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  canceled_at         timestamptz
);
create unique index if not exists uq_gateway_checkout_active on public.gateway_checkouts(org_id) where state = 'active';
create index if not exists idx_gateway_checkouts_org on public.gateway_checkouts(org_id, state);
create index if not exists idx_gateway_checkouts_superseded on public.gateway_checkouts(created_at) where state = 'superseded';
alter table public.gateway_checkouts enable row level security; -- sem políticas permissivas: só o servidor
revoke all on public.gateway_checkouts from anon, authenticated;
grant select, insert, update on public.gateway_checkouts to service_role;
drop policy if exists mfa_required on public.gateway_checkouts;
create policy mfa_required on public.gateway_checkouts as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Contratações anteriores a esta tabela ficavam só no evento checkout_started.
insert into public.gateway_checkouts(gateway_subscription_id, gateway_customer_id, org_id, plan_id, billing_cycle, amount_cents, state, created_by, created_at)
select distinct on (e.metadata->>'gateway_subscription_id')
       e.metadata->>'gateway_subscription_id', e.metadata->>'gateway_customer_id', e.org_id, p.id, (e.metadata->>'cycle')::public.billing_cycle,
       case when e.metadata->>'cycle' = 'yearly' then p.price_yearly_cents else p.price_monthly_cents end,
       case when exists (select 1 from public.subscriptions s where s.gateway_subscription_id = e.metadata->>'gateway_subscription_id' and s.status in ('trialing','active','past_due')) then 'active' else 'pending' end,
       e.actor_id, e.created_at
  from public.subscription_events e join public.subscription_plans p on p.code = e.metadata->>'plan_code'
 where e.event = 'checkout_started' and e.metadata->>'gateway_subscription_id' is not null and e.metadata->>'gateway_customer_id' is not null
   and case when e.metadata->>'cycle' = 'yearly' then p.price_yearly_cents else p.price_monthly_cents end > 0
 order by e.metadata->>'gateway_subscription_id', e.created_at desc
on conflict (gateway_subscription_id) do nothing;

-- Carência: até quando o plano pago continua valendo sem pagamento em dia.
alter table public.subscriptions add column if not exists grace_until timestamptz;
update public.subscriptions set grace_until = updated_at + interval '7 days' where status = 'past_due' and grace_until is null;
alter table public.payments add column if not exists gateway_subscription_id text;
alter table public.payments add column if not exists last_event_at text; -- dateCreated do gateway (ordem dos eventos)
create index if not exists idx_payments_gateway_sub on public.payments(gateway_subscription_id) where gateway_subscription_id is not null;

-- Fim do dia D + 7, em Brasília.
create or replace function public.billing_grace_end(p_due date) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_due + 8)::timestamp at time zone 'America/Sao_Paulo';
$$;
revoke execute on function public.billing_grace_end(date) from public, anon, authenticated;
grant execute on function public.billing_grace_end(date) to service_role;

-- Plano que vale agora. O plano pago cai para o gratuito quando a carência acaba,
-- inclusive se nenhum aviso do gateway chegar depois do fim do período. Nada é
-- apagado: ao pagar, o mesmo plano volta sozinho.
create or replace function public.org_plan_internal(p_org uuid)
returns public.subscription_plans language sql stable security definer set search_path = '' as $$
  select p.* from public.subscription_plans p
  where p.id = coalesce(
    (select s.plan_id from public.subscriptions s
      where s.org_id = p_org and s.status in ('trialing','active','past_due')
        and not (s.status = 'past_due' and coalesce(s.grace_until, '-infinity') <= now())
        and not (s.gateway_subscription_id is not null and s.current_period_end is not null and s.current_period_end + interval '8 days' <= now())
      limit 1),
    (select f.id from public.subscription_plans f where f.code = 'free'));
$$;

-- Diz se a mudança de plano passaria pelas regras, sem gravar nada. Usada antes de
-- cancelar a cobrança no gateway. Devolve null quando pode, ou a mensagem do erro.
create or replace function public.plan_change_error(p_org uuid, p_plan_code text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform public.change_org_plan(p_org, p_plan_code);
  raise exception 'PLAN_CHANGE_ALLOWED'; -- desfaz a tentativa acima
exception when others then
  return case when sqlerrm = 'PLAN_CHANGE_ALLOWED' then null else sqlerrm end;
end $$;

-- Registra que o gateway confirmou o cancelamento destas assinaturas.
create or replace function public.confirm_gateway_cancellation(p_subs text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.gateway_checkouts set state = 'canceled', canceled_at = now()
   where gateway_subscription_id = any(p_subs) and state <> 'canceled';
  -- A conta fica sem cobrança; o plano só muda por change_org_plan.
  update public.subscriptions set gateway = null, gateway_customer_id = null, gateway_subscription_id = null, canceled_at = now(),
         current_period_end = null, grace_until = case when status = 'past_due' then coalesce(grace_until, now()) end
   where gateway_subscription_id = any(p_subs);
end $$;

-- Muda o plano fora do pagamento (cancelamento pelo titular ou ajuste da equipe).
-- Recusa enquanto existir cobrança viva no gateway: a ordem é cancelar lá primeiro.
create or replace function public.change_plan_without_billing(p_org uuid, p_plan_code text, p_canceled text[], p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sub uuid;
begin
  perform public.confirm_gateway_cancellation(p_canceled);
  if exists (select 1 from public.gateway_checkouts c where c.org_id = p_org and c.state <> 'canceled')
     or exists (select 1 from public.subscriptions s where s.org_id = p_org and s.gateway_subscription_id is not null and s.status in ('trialing','active','past_due')) then
    raise exception 'GATEWAY_BILLING_ACTIVE' using errcode = 'P0001';
  end if;
  v_sub := public.change_org_plan(p_org, p_plan_code, p_actor);
  update public.subscriptions set status = 'active', grace_until = null, current_period_end = null where id = v_sub;
end $$;

-- Aplica um evento de cobrança já validado pelo servidor. Tudo em uma transação:
-- se algo falhar, nada fica gravado e o gateway reenvia. Repetir o evento não muda nada.
-- p_effect: 'paid' | 'overdue' | 'reversed' | 'none' (só registra a cobrança).
create or replace function public.apply_gateway_payment(
  p_event_id text, p_event_type text, p_event_at text, p_effect text, p_payload jsonb,
  p_payment text default null, p_subscription text default null, p_amount_cents int default null, p_status public.payment_status default null,
  p_method text default null, p_due date default null, p_paid date default null, p_invoice_url text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_done timestamptz; v_co public.gateway_checkouts; v_pay public.payments; v_sub public.subscriptions; v_plan text; v_err text; v_end date;
begin
  insert into public.payment_webhook_events(gateway, event_id, event_type, payload) values ('asaas', p_event_id, p_event_type, p_payload)
  on conflict (gateway, event_id) do update set event_type = excluded.event_type
  returning id, processed_at into v_id, v_done;
  if v_done is not null then return 'duplicate'; end if;
  update public.payment_webhook_events set processed_at = now(), error = null where id = v_id;

  if p_payment is null or p_subscription is null then return 'ignored'; end if;
  select * into v_co from public.gateway_checkouts where gateway_subscription_id = p_subscription;
  if not found then return 'unknown_subscription'; end if;
  -- Um evento por vez em cada conta.
  perform 1 from public.organizations where id = v_co.org_id for update;
  select * into v_co from public.gateway_checkouts where gateway_subscription_id = p_subscription for update;
  select * into v_sub from public.subscriptions where org_id = v_co.org_id and status in ('trialing','active','past_due') for update;

  select * into v_pay from public.payments where gateway = 'asaas' and gateway_payment_id = p_payment for update;
  -- Evento mais velho que o último aplicado chegou fora de ordem: não volta no tempo.
  if found and v_pay.last_event_at is not null and p_event_at is not null and p_event_at < v_pay.last_event_at then return 'out_of_order'; end if;
  insert into public.payments(org_id, subscription_id, gateway_subscription_id, amount_cents, status, method, due_date, paid_at, gateway, gateway_payment_id, invoice_url, last_event_at)
  values (v_co.org_id, v_sub.id, p_subscription, p_amount_cents, coalesce(p_status, v_pay.status, 'pending'), p_method, p_due, p_paid::timestamp at time zone 'America/Sao_Paulo', 'asaas', p_payment, p_invoice_url, p_event_at)
  on conflict (gateway, gateway_payment_id) do update set
    amount_cents = excluded.amount_cents, status = excluded.status, method = coalesce(excluded.method, public.payments.method),
    due_date = coalesce(excluded.due_date, public.payments.due_date), paid_at = coalesce(excluded.paid_at, public.payments.paid_at),
    invoice_url = coalesce(excluded.invoice_url, public.payments.invoice_url), gateway_subscription_id = excluded.gateway_subscription_id,
    last_event_at = coalesce(excluded.last_event_at, public.payments.last_event_at)
  returning * into v_pay;

  if p_effect = 'none' then return 'recorded'; end if;

  if v_co.state in ('superseded', 'canceled') then
    -- Assinatura trocada ou cancelada não mexe no plano. Dinheiro recebido nela precisa de devolução manual.
    if p_effect = 'paid' then
      insert into public.subscription_events(subscription_id, org_id, event, metadata)
      select v_sub.id, v_co.org_id, 'paid_after_cancel', jsonb_build_object('gateway_payment_id', p_payment, 'gateway_subscription_id', p_subscription)
       where v_sub.id is not null and not exists (select 1 from public.subscription_events e where e.org_id = v_co.org_id and e.event = 'paid_after_cancel' and e.metadata->>'gateway_payment_id' = p_payment);
    end if;
    return 'replaced_subscription';
  end if;

  if p_effect = 'paid' then
    if p_amount_cents < v_co.amount_cents then
      insert into public.subscription_events(subscription_id, org_id, event, metadata)
      values (v_sub.id, v_co.org_id, 'amount_mismatch', jsonb_build_object('gateway_payment_id', p_payment, 'expected_cents', v_co.amount_cents, 'paid_cents', p_amount_cents));
      return 'amount_mismatch';
    end if;
    if v_co.state = 'pending' then
      select code into v_plan from public.subscription_plans where id = v_co.plan_id;
      v_err := public.plan_change_error(v_co.org_id, v_plan);
      if v_err is not null then
        -- Pagou, mas a conta não cabe mais no plano. Repetir o aviso não resolveria: fica para a equipe.
        insert into public.subscription_events(subscription_id, org_id, event, to_plan_id, metadata)
        values (v_sub.id, v_co.org_id, 'activation_blocked', v_co.plan_id, jsonb_build_object('gateway_payment_id', p_payment, 'reason', v_err));
        return 'activation_blocked';
      end if;
      update public.gateway_checkouts set state = 'superseded' where org_id = v_co.org_id and state in ('active', 'pending') and gateway_subscription_id <> p_subscription;
      update public.gateway_checkouts set state = 'active' where gateway_subscription_id = p_subscription;
      perform public.change_org_plan(v_co.org_id, v_plan);
    end if;
    v_end := (coalesce(p_due, p_paid, public.br_today()) + case v_co.billing_cycle when 'yearly' then interval '1 year' else interval '1 month' end)::date;
    update public.subscriptions s set
      billing_cycle = v_co.billing_cycle, gateway = 'asaas', gateway_customer_id = v_co.gateway_customer_id, gateway_subscription_id = p_subscription, canceled_at = null,
      -- Aviso atrasado de uma cobrança antiga não encurta o período já pago.
      current_period_start = case when s.gateway_subscription_id = p_subscription and s.current_period_end >= v_end::timestamp at time zone 'America/Sao_Paulo' then s.current_period_start
                                  else coalesce(p_due, p_paid, public.br_today())::timestamp at time zone 'America/Sao_Paulo' end,
      current_period_end = case when s.gateway_subscription_id = p_subscription then greatest(s.current_period_end, v_end::timestamp at time zone 'America/Sao_Paulo')
                                else v_end::timestamp at time zone 'America/Sao_Paulo' end
    where s.org_id = v_co.org_id and s.status in ('trialing','active','past_due');
    -- Só sai do atraso quando não sobra outra cobrança vencida nem um estorno mais novo.
    update public.subscriptions s set status = 'active', grace_until = null
     where s.org_id = v_co.org_id and s.status in ('trialing','active','past_due')
       and not exists (select 1 from public.payments x where x.gateway_subscription_id = p_subscription and x.gateway_payment_id <> p_payment
                        and (x.status = 'overdue' or (x.status = 'refunded' and x.due_date > coalesce(p_due, x.due_date))));
    return 'paid';
  end if;

  if v_co.state <> 'active' then return 'recorded'; end if;

  if p_effect = 'overdue' then
    update public.subscriptions s set status = 'past_due',
           grace_until = least(coalesce(s.grace_until, 'infinity'), public.billing_grace_end(coalesce(p_due, public.br_today())))
     where s.org_id = v_co.org_id and s.status in ('trialing','active','past_due');
    return 'overdue';
  end if;

  if p_effect = 'reversed' then
    -- Estorno de cobrança antiga não derruba um período pago depois dela.
    if exists (select 1 from public.payments x where x.gateway_subscription_id = p_subscription and x.gateway_payment_id <> p_payment
                and x.status in ('confirmed','received') and x.due_date > p_due) then return 'recorded'; end if;
    update public.subscriptions set status = 'past_due', grace_until = now()
     where org_id = v_co.org_id and status in ('trialing','active','past_due');
    insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, metadata)
    values (v_sub.id, v_co.org_id, 'payment_reversed', v_sub.plan_id, jsonb_build_object('gateway_payment_id', p_payment, 'gateway_event', p_event_type));
    return 'reversed';
  end if;
  raise exception 'INVALID_EFFECT: %', p_effect;
end $$;

do $$
declare f text;
begin
  foreach f in array array['plan_change_error(uuid,text)', 'confirm_gateway_cancellation(text[])', 'change_plan_without_billing(uuid,text,text[],uuid)',
    'apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
