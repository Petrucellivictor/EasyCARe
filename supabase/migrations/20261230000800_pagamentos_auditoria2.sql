-- =====================================================================
-- EasyCARe — Segunda auditoria: cobrança, duas etapas nos classificados e push
-- =====================================================================

-- ---------- 1. Intenção de contratação ---------------------------------------
-- Gravada antes de pedir a assinatura ao gateway. O id vai como externalReference:
-- se a resposta não chegar, é por ele que a assinatura é encontrada depois.
--   open    pedido feito, sem confirmação de que a assinatura existe
--   linked  assinatura registrada em gateway_checkouts
--   failed  o gateway recusou, ou nada apareceu lá depois do prazo
create table if not exists public.gateway_checkout_intents (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations(id) on delete cascade,
  plan_id             uuid not null references public.subscription_plans(id),
  billing_cycle       public.billing_cycle not null,
  amount_cents        int not null check (amount_cents > 0),
  gateway_customer_id text not null,
  gateway_subscription_id text unique,
  state               text not null default 'open' check (state in ('open','linked','failed')),
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  resolved_at         timestamptz
);
create index if not exists idx_checkout_intents_open on public.gateway_checkout_intents(created_at) where state = 'open';
create index if not exists idx_checkout_intents_org on public.gateway_checkout_intents(org_id);
alter table public.gateway_checkout_intents enable row level security; -- sem políticas permissivas: só o servidor
revoke all on public.gateway_checkout_intents from anon, authenticated;
grant select, insert, update on public.gateway_checkout_intents to service_role;
drop policy if exists mfa_required on public.gateway_checkout_intents;
create policy mfa_required on public.gateway_checkout_intents as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Registra a assinatura encontrada no gateway para a intenção. Repetir não muda nada.
create or replace function public.link_checkout_intent(p_intent uuid, p_subscription text)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.gateway_checkout_intents;
begin
  select * into i from public.gateway_checkout_intents where id = p_intent for update;
  if not found then raise exception 'CHECKOUT_INTENT_NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.gateway_checkouts(gateway_subscription_id, gateway_customer_id, org_id, plan_id, billing_cycle, amount_cents, created_by, state)
  values (p_subscription, i.gateway_customer_id, i.org_id, i.plan_id, i.billing_cycle, i.amount_cents, i.created_by,
          -- Apareceu tarde, depois de outra contratação já paga: fica na fila de cancelamento.
          case when exists (select 1 from public.gateway_checkouts c where c.org_id = i.org_id and c.state = 'active' and c.created_at > i.created_at) then 'superseded' else 'pending' end)
  on conflict (gateway_subscription_id) do nothing;
  update public.gateway_checkout_intents set state = 'linked', gateway_subscription_id = p_subscription, resolved_at = now()
   where id = p_intent and gateway_subscription_id is null;
end $$;

-- ---------- 2. Cobranças -------------------------------------------------------
-- Quando esta cobrança liberou ou renovou o plano. Vazio: nunca liberou.
alter table public.payments add column if not exists activated_at timestamptz;
update public.payments p set activated_at = p.paid_at from public.gateway_checkouts c
 where c.gateway_subscription_id = p.gateway_subscription_id and p.activated_at is null and p.paid_at is not null
   and p.status in ('confirmed','received','refunded') and p.amount_cents >= c.amount_cents and c.state <> 'pending';

-- Igual à versão anterior, mais: assinatura achada pela intenção, aviso de pagamento sem
-- conta, cobrança vencida apagada ou adiada e estorno só do que liberou o plano.
create or replace function public.apply_gateway_payment(
  p_event_id text, p_event_type text, p_event_at text, p_effect text, p_payload jsonb,
  p_payment text default null, p_subscription text default null, p_amount_cents int default null, p_status public.payment_status default null,
  p_method text default null, p_due date default null, p_paid date default null, p_invoice_url text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_done timestamptz; v_co public.gateway_checkouts; v_pay public.payments; v_old public.payments; v_sub public.subscriptions; v_plan text; v_err text; v_end date; v_intent uuid; v_due date;
begin
  insert into public.payment_webhook_events(gateway, event_id, event_type, payload) values ('asaas', p_event_id, p_event_type, p_payload)
  on conflict (gateway, event_id) do update set event_type = excluded.event_type
  returning id, processed_at into v_id, v_done;
  if v_done is not null then return 'duplicate'; end if;
  update public.payment_webhook_events set processed_at = now(), error = null where id = v_id;

  if p_payment is null or p_subscription is null then return 'ignored'; end if;
  select * into v_co from public.gateway_checkouts where gateway_subscription_id = p_subscription;
  if not found then
    -- A criação passou do tempo limite antes de registrarmos a assinatura: a intenção gravada antes diz de quem ela é.
    v_intent := public.try_uuid(p_payload->'payment'->>'externalReference');
    if v_intent is not null and exists (select 1 from public.gateway_checkout_intents i where i.id = v_intent and i.gateway_subscription_id is null) then
      perform public.link_checkout_intent(v_intent, p_subscription);
      select * into v_co from public.gateway_checkouts where gateway_subscription_id = p_subscription;
    end if;
    if v_co.gateway_subscription_id is null then
      -- Dinheiro que não sabemos de quem é: aparece para a equipe em admin_billing_alerts().
      if p_effect = 'paid' then update public.payment_webhook_events set error = 'UNKNOWN_SUBSCRIPTION' where id = v_id; end if;
      return 'unknown_subscription';
    end if;
  end if;
  -- Um evento por vez em cada conta.
  perform 1 from public.organizations where id = v_co.org_id for update;
  select * into v_co from public.gateway_checkouts where gateway_subscription_id = p_subscription for update;
  select * into v_sub from public.subscriptions where org_id = v_co.org_id and status in ('trialing','active','past_due') for update;

  select * into v_pay from public.payments where gateway = 'asaas' and gateway_payment_id = p_payment for update;
  -- Evento mais velho que o último aplicado chegou fora de ordem: não volta no tempo.
  if found and v_pay.last_event_at is not null and p_event_at is not null and p_event_at < v_pay.last_event_at then return 'out_of_order'; end if;
  v_old := v_pay;
  insert into public.payments(org_id, subscription_id, gateway_subscription_id, amount_cents, status, method, due_date, paid_at, gateway, gateway_payment_id, invoice_url, last_event_at)
  values (v_co.org_id, v_sub.id, p_subscription, p_amount_cents, coalesce(p_status, v_pay.status, 'pending'), p_method, p_due, p_paid::timestamp at time zone 'America/Sao_Paulo', 'asaas', p_payment, p_invoice_url, p_event_at)
  on conflict (gateway, gateway_payment_id) do update set
    amount_cents = excluded.amount_cents, status = excluded.status, method = coalesce(excluded.method, public.payments.method),
    due_date = coalesce(excluded.due_date, public.payments.due_date), paid_at = coalesce(excluded.paid_at, public.payments.paid_at),
    invoice_url = coalesce(excluded.invoice_url, public.payments.invoice_url), gateway_subscription_id = excluded.gateway_subscription_id,
    last_event_at = coalesce(excluded.last_event_at, public.payments.last_event_at)
  returning * into v_pay;

  if p_effect = 'none' then
    if v_co.state <> 'active' or v_old.id is null then return 'recorded'; end if;
    -- A empresa adiou a cobrança do período atual: o plano acompanha o novo vencimento.
    if p_event_type = 'PAYMENT_UPDATED' and v_pay.status = 'pending' and v_pay.due_date > v_old.due_date then
      update public.subscriptions s set current_period_end = v_pay.due_date::timestamp at time zone 'America/Sao_Paulo'
       where s.gateway_subscription_id = p_subscription and s.status in ('trialing','active','past_due')
         and v_old.due_date::timestamp at time zone 'America/Sao_Paulo' <= s.current_period_end
         and v_pay.due_date::timestamp at time zone 'America/Sao_Paulo' > s.current_period_end;
    end if;
    -- Cobrança vencida que foi apagada ou adiada deixa de segurar a conta no atraso.
    if v_old.status = 'overdue' and not exists (
         select 1 from public.payments r where r.gateway_subscription_id = p_subscription and r.status = 'refunded' and r.activated_at is not null
          and not exists (select 1 from public.payments n where n.gateway_subscription_id = p_subscription and n.activated_at is not null
                           and n.status in ('confirmed','received') and n.due_date > r.due_date)) then
      select min(x.due_date) into v_due from public.payments x where x.gateway_subscription_id = p_subscription and x.status = 'overdue';
      update public.subscriptions s set status = case when v_due is null then 'active' else s.status end,
             grace_until = case when v_due is null then null else public.billing_grace_end(v_due) end
       where s.gateway_subscription_id = p_subscription and s.status = 'past_due';
      if found and v_due is null then return 'settled'; end if;
    end if;
    return 'recorded';
  end if;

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
    update public.payments set activated_at = now() where id = v_pay.id;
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
                        and (x.status = 'overdue' or (x.status = 'refunded' and x.activated_at is not null and x.due_date > coalesce(p_due, x.due_date))));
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
    -- Estorno de cobrança que nunca liberou o plano (valor menor, conta bloqueada) não tira o que outra pagou.
    if v_pay.activated_at is null then return 'recorded'; end if;
    -- Estorno de cobrança antiga não derruba um período pago depois dela.
    if exists (select 1 from public.payments x where x.gateway_subscription_id = p_subscription and x.gateway_payment_id <> p_payment
                and x.activated_at is not null and x.status in ('confirmed','received') and x.due_date > p_due) then return 'recorded'; end if;
    update public.subscriptions set status = 'past_due', grace_until = now()
     where org_id = v_co.org_id and status in ('trialing','active','past_due');
    insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, metadata)
    values (v_sub.id, v_co.org_id, 'payment_reversed', v_sub.plan_id, jsonb_build_object('gateway_payment_id', p_payment, 'gateway_event', p_event_type));
    return 'reversed';
  end if;
  raise exception 'INVALID_EFFECT: %', p_effect;
end $$;

-- Pagamentos que a equipe precisa conferir: sem conta conhecida ou que falharam ao gravar.
alter table public.payment_webhook_events add column if not exists resolved_at timestamptz;
alter table public.payment_webhook_events add column if not exists resolved_by uuid references public.profiles(id) on delete set null;
create index if not exists idx_webhook_events_alert on public.payment_webhook_events(created_at) where error is not null and resolved_at is null;

create or replace function public.admin_billing_alerts()
returns table (id bigint, kind text, event_type text, created_at timestamptz, gateway_payment_id text, gateway_subscription_id text, amount_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select a.id, a.kind, a.event_type, a.created_at, a.pay, a.sub, a.cents from (
    -- O mesmo pagamento avisa mais de uma vez (confirmado, recebido): mostra o último.
    select distinct on (coalesce(e.payload->'payment'->>'id', e.event_id)) e.id, e.event_type, e.created_at,
           case when e.error = 'UNKNOWN_SUBSCRIPTION' then 'unknown_subscription' else 'failed' end as kind,
           e.payload->'payment'->>'id' as pay, e.payload->'payment'->>'subscription' as sub,
           case when jsonb_typeof(e.payload->'payment'->'value') = 'number' then round((e.payload->'payment'->>'value')::numeric * 100)::bigint end as cents
      from public.payment_webhook_events e
     where e.error is not null and e.resolved_at is null
     order by coalesce(e.payload->'payment'->>'id', e.event_id), e.created_at desc, e.id desc) a
  order by a.created_at desc limit 100;
end $$;

create or replace function public.resolve_billing_alert(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.payment_webhook_events;
begin
  if not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into e from public.payment_webhook_events where payment_webhook_events.id = p_id and error is not null for update;
  if not found or e.resolved_at is not null then return; end if;
  update public.payment_webhook_events w set resolved_at = now(), resolved_by = auth.uid()
   where w.error is not null and w.resolved_at is null and w.created_at <= e.created_at
     and (w.id = p_id or w.payload->'payment'->>'id' = e.payload->'payment'->>'id');
  perform public.write_audit('billing.alert_resolved', 'payment_webhook_events', p_id::text, null,
    jsonb_build_object('gateway_payment_id', e.payload->'payment'->>'id', 'error', left(e.error, 200)));
end $$;

do $$
declare f text;
begin
  foreach f in array array['link_checkout_intent(uuid,text)',
    'apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['admin_billing_alerts()', 'resolve_billing_alert(bigint)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- 3. Classificados: contato e mensagem exigem as duas etapas ----------
-- Estas funções ignoram o RLS, então a trava das tabelas não as alcança.
create or replace function public.reveal_listing_contact(p_listing uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); l public.vehicle_listings;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('listing_contact:' || v_user::text, 0));
  select * into l from public.vehicle_listings where id = p_listing and status = 'published';
  if not found then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_org_member(l.org_id)
     and not exists (select 1 from public.listing_contact_reveals where listing_id = p_listing and user_id = v_user and created_at > now() - interval '24 hours') then
    if (select count(*) from public.listing_contact_reveals where user_id = v_user and created_at > now() - interval '24 hours') >= 20 then
      raise exception 'CONTACT_RATE_LIMIT' using errcode = 'P0001';
    end if;
    insert into public.listing_contact_reveals(listing_id, user_id) values (p_listing, v_user);
  end if;
  return jsonb_build_object('name', l.contact_name, 'phone', l.contact_phone, 'whatsapp', l.contact_whatsapp, 'email', l.contact_email);
end $$;

create or replace function public.send_listing_message(p_listing uuid, p_name text, p_reply_contact text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); l public.vehicle_listings; v_id uuid;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('listing_contact:' || v_user::text, 0));
  select * into l from public.vehicle_listings where id = p_listing and status = 'published';
  if not found then raise exception 'LISTING_NOT_FOUND' using errcode = 'P0001'; end if;
  if public.is_org_member(l.org_id) then raise exception 'LISTING_OWN' using errcode = 'P0001'; end if;
  if (select count(*) from public.listing_messages where sender_id = v_user and created_at > now() - interval '24 hours') >= 10
     or (select count(*) from public.listing_messages where sender_id = v_user and listing_id = p_listing and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'MESSAGE_RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.listing_messages(listing_id, sender_id, sender_name, reply_contact, body)
  values (p_listing, v_user, trim(p_name), trim(p_reply_contact), trim(p_body)) returning id into v_id;
  return v_id;
end $$;

-- ---------- 4. Push: só os serviços dos navegadores ------------------------------
-- Mesma lista de src/lib/notifications/push-hosts.ts. O servidor chama este endereço.
delete from public.push_subscriptions
 where endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))/';
alter table public.push_subscriptions drop constraint if exists push_endpoint_host;
alter table public.push_subscriptions add constraint push_endpoint_host
  check (endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))/');
