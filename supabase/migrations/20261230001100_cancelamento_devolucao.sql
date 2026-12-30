-- =====================================================================
-- EasyCARe — Cancelamento no fim do período pago, devoluções e verificação
-- =====================================================================
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_new in v_def) > 0 then return; end if;
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- ---------- 1. Cancelamento no fim do período pago ------------------------------
-- cancel_at_period_end (já existia, sem uso) ligado: a cobrança acabou no gateway e o
-- plano vale até current_period_end, sem carência. gateway_subscription_id fica vazio
-- porque nada mais cobra; ended_gateway_subscription_id diz qual assinatura pagou o
-- período, para o estorno dela ainda valer.
alter table public.subscriptions add column if not exists ended_gateway_subscription_id text;
create index if not exists idx_subscriptions_ending on public.subscriptions(current_period_end) where cancel_at_period_end;

-- Fim do período realmente pago nesta assinatura do gateway. Vazio: nada pago vale agora.
create or replace function public.paid_period_end(p_subscription text) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(((coalesce(p.due_date, (coalesce(p.paid_at, p.activated_at) at time zone 'America/Sao_Paulo')::date)
              + case c.billing_cycle when 'yearly' then interval '1 year' else interval '1 month' end)::date)::timestamp at time zone 'America/Sao_Paulo')
    from public.payments p join public.gateway_checkouts c on c.gateway_subscription_id = p.gateway_subscription_id
   where p.gateway_subscription_id = p_subscription and p.activated_at is not null and p.status in ('confirmed','received');
$$;

-- Plano que vale agora. Igual à anterior, mais: cancelado vale só até o fim do período pago.
create or replace function public.org_plan_internal(p_org uuid)
returns public.subscription_plans language sql stable security definer set search_path = '' as $$
  select p.* from public.subscription_plans p
  where p.id = coalesce(
    (select s.plan_id from public.subscriptions s
      where s.org_id = p_org and s.status in ('trialing','active','past_due')
        and not (s.status = 'past_due' and coalesce(s.grace_until, '-infinity') <= now())
        and not (s.gateway_subscription_id is not null and s.current_period_end is not null and s.current_period_end + interval '8 days' <= now())
        and not (s.cancel_at_period_end and coalesce(s.current_period_end, '-infinity') <= now())
      limit 1),
    (select f.id from public.subscription_plans f where f.code = 'free'));
$$;

-- Registra que o gateway confirmou o cancelamento destas assinaturas. Em dia e com
-- período pago, o plano segue até o fim dele. Em atraso ou sem período pago, acaba agora.
create or replace function public.confirm_gateway_cancellation(p_subs text[])
returns void language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; v_end timestamptz;
begin
  -- Mesma ordem de trava do aviso de pagamento: um de cada vez por conta.
  perform 1 from public.organizations o where o.id in (select c.org_id from public.gateway_checkouts c where c.gateway_subscription_id = any(p_subs)
    union select x.org_id from public.subscriptions x where x.gateway_subscription_id = any(p_subs)) order by o.id for update;
  update public.gateway_checkouts set state = 'canceled', canceled_at = now()
   where gateway_subscription_id = any(p_subs) and state <> 'canceled';
  for s in select * from public.subscriptions where gateway_subscription_id = any(p_subs) for update loop
    v_end := public.paid_period_end(s.gateway_subscription_id);
    -- least e greatest ignoram vazio: sem período pago, v_end continua vazio e o fim é agora.
    v_end := case when s.status = 'active' and v_end is not null then least(v_end, s.current_period_end) end;
    update public.subscriptions set gateway = null, gateway_customer_id = null, gateway_subscription_id = null,
           ended_gateway_subscription_id = s.gateway_subscription_id, cancel_at_period_end = true, canceled_at = now(),
           current_period_end = greatest(v_end, now())
     where id = s.id;
  end loop;
end $$;

-- Passa ao Gratuito as contas cujo período cancelado terminou. O plano já não valia
-- (org_plan_internal); aqui só o registro acompanha. Nada é apagado.
create or replace function public.finish_canceled_subscriptions(p_org uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; v_free uuid; n int := 0;
begin
  select id into v_free from public.subscription_plans where code = 'free';
  for s in select * from public.subscriptions x where x.cancel_at_period_end and x.current_period_end <= now()
            and x.status in ('trialing','active','past_due') and (p_org is null or x.org_id = p_org) for update skip locked loop
    -- ended_gateway_subscription_id fica: diz a que assinatura pertence um aviso que chegue depois.
    update public.subscriptions set plan_id = v_free, status = 'active', cancel_at_period_end = false, current_period_end = null, grace_until = null where id = s.id;
    insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, to_plan_id) values (s.id, s.org_id, 'ended', s.plan_id, v_free);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Cancelamento pedido pelo titular, depois da confirmação do gateway. Devolve até quando o
-- plano vale, ou vazio quando a conta já passou ao Gratuito. Repetir não muda nada.
-- O limite de veículos do Gratuito não impede parar de pagar: só impede cadastrar mais.
create or replace function public.cancel_subscription_at_period_end(p_org uuid, p_canceled text[], p_actor uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; v_free uuid;
begin
  perform public.confirm_gateway_cancellation(p_canceled);
  perform 1 from public.organizations where id = p_org for update;
  if exists (select 1 from public.gateway_checkouts c where c.org_id = p_org and c.state <> 'canceled')
     or exists (select 1 from public.subscriptions x where x.org_id = p_org and x.gateway_subscription_id is not null and x.status in ('trialing','active','past_due')) then
    raise exception 'GATEWAY_BILLING_ACTIVE' using errcode = 'P0001';
  end if;
  select * into s from public.subscriptions where org_id = p_org and status in ('trialing','active','past_due') for update;
  if not found then return null; end if;
  if s.cancel_at_period_end and s.status = 'active' and s.current_period_end > now() then
    if cardinality(p_canceled) > 0 then
      insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, actor_id, metadata)
      values (s.id, p_org, 'cancel_scheduled', s.plan_id, p_actor, jsonb_build_object('valid_until', s.current_period_end));
    end if;
    return s.current_period_end;
  end if;
  -- Sem período pago (em atraso, ou plano dado pela equipe): Gratuito na hora.
  select id into v_free from public.subscription_plans where code = 'free';
  if s.plan_id <> v_free then
    insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, to_plan_id, actor_id) values (s.id, p_org, 'canceled', s.plan_id, v_free, p_actor);
  end if;
  update public.subscriptions set plan_id = v_free, status = 'active', grace_until = null, cancel_at_period_end = false, current_period_end = null where id = s.id;
  return null;
end $$;

-- Mudança pela equipe vale na hora e encerra o período cancelado que restar.
select pg_temp.patch('public.change_plan_without_billing(uuid,text,text[],uuid)',
  'set status = ''active'', grace_until = null, current_period_end = null where id = v_sub',
  'set status = ''active'', grace_until = null, current_period_end = null, cancel_at_period_end = false where id = v_sub');

-- Quem já cancelou não conta como receita recorrente.
select pg_temp.patch('public.admin_revenue_snapshot()',
  'filter (where status = ''active'' and code <> ''free''), 0)::bigint',
  'filter (where status = ''active'' and code <> ''free'' and not cancel_at_period_end), 0)::bigint');
select pg_temp.patch('public.admin_revenue_snapshot()',
  'and code <> ''free'' and gateway_subscription_id is null)',
  'and code <> ''free'' and gateway_subscription_id is null and not cancel_at_period_end)');

-- ---------- 2. Devoluções -----------------------------------------------------------
-- Uma linha por pedido de devolução feito pela equipe. Nada nasce sozinho.
--   sending         pedido registrado; ainda sem resposta do gateway
--   processing      o gateway aceitou; falta a confirmação
--   awaiting_payer  boleto: quem pagou precisa preencher os dados no link do gateway
--   done            o gateway confirmou a devolução
--   failed          o gateway recusou ou cancelou; pode pedir de novo
create table if not exists public.payment_refunds (
  id                 uuid primary key default gen_random_uuid(),
  payment_id         uuid not null references public.payments(id) on delete cascade,
  org_id             uuid not null references public.organizations(id) on delete cascade,
  gateway_payment_id text not null,
  amount_cents       int not null check (amount_cents > 0),
  method             text not null,
  reason             text not null check (char_length(reason) between 5 and 300),
  state              text not null default 'sending' check (state in ('sending','processing','awaiting_payer','done','failed')),
  request_url        text check (request_url ~ '^https://'),
  error              text,
  requested_by       uuid references public.profiles(id) on delete set null,
  requested_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  done_at            timestamptz
);
-- Trava do clique duplo: uma devolução viva por cobrança.
create unique index if not exists uq_payment_refund_live on public.payment_refunds(payment_id) where state <> 'failed';
create index if not exists idx_payment_refunds_org on public.payment_refunds(org_id);
create index if not exists idx_payment_refunds_open on public.payment_refunds(requested_at) where state in ('sending','processing','awaiting_payer');
alter table public.payment_refunds enable row level security; -- sem políticas permissivas: só pelas funções abaixo e pelo servidor
revoke all on public.payment_refunds from anon, authenticated;
revoke insert, update, delete on public.payment_refunds from service_role; -- mudança de situação só por settle_payment_refund
grant select on public.payment_refunds to service_role;
drop policy if exists mfa_required on public.payment_refunds;
create policy mfa_required on public.payment_refunds as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Dinheiro recebido que não corresponde a plano nenhum: chegou em assinatura cancelada ou trocada.
create or replace function public.payment_needs_refund(p public.payments) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.gateway = 'asaas' and p.status in ('confirmed','received') and p.amount_cents > 0 and (
    exists (select 1 from public.subscription_events e where e.org_id = p.org_id and e.event = 'paid_after_cancel' and e.metadata->>'gateway_payment_id' = p.gateway_payment_id)
    or (p.activated_at is null and exists (select 1 from public.gateway_checkouts c where c.gateway_subscription_id = p.gateway_subscription_id and c.state in ('canceled','superseded'))));
$$;

create or replace function public.admin_refunds()
returns table (payment_id uuid, org_name text, owner_email text, gateway_payment_id text, amount_cents int, method text, payment_status public.payment_status, paid_at timestamptz,
               refund_id uuid, state text, reason text, error text, request_url text, requested_at timestamptz, done_at timestamptz, requested_by_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_staff(array['admin','finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select p.id, o.name, u.email::text, p.gateway_payment_id, p.amount_cents, p.method, p.status, coalesce(p.paid_at, p.created_at),
         r.id, r.state, r.reason, r.error, r.request_url, r.requested_at, r.done_at, f.full_name
    from public.payments p
    join public.organizations o on o.id = p.org_id
    left join auth.users u on u.id = o.owner_id
    left join lateral (select * from public.payment_refunds x where x.payment_id = p.id order by x.requested_at desc limit 1) r on true
    left join public.profiles f on f.id = r.requested_by
   where r.state in ('sending','processing','awaiting_payer') or (r.state = 'done' and r.done_at > now() - interval '30 days')
      or public.payment_needs_refund(p)
   order by (r.state is not distinct from 'done'), coalesce(p.paid_at, p.created_at) desc limit 100;
end $$;

-- Registra o pedido antes de chamar o gateway. O valor é o que a pessoa viu na tela.
create or replace function public.request_payment_refund(p_payment uuid, p_amount_cents int, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.payments; v_id uuid;
begin
  -- super_admin sempre passa em is_platform_staff; administrador comum só consulta. Exige as duas etapas.
  if not public.is_platform_staff(array['finance']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'REFUND_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.payment_refunds where payment_id = p.id and state <> 'failed') then raise exception 'REFUND_ALREADY_REQUESTED' using errcode = 'P0001'; end if;
  if not public.payment_needs_refund(p) then raise exception 'REFUND_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p.amount_cents is distinct from p_amount_cents then raise exception 'REFUND_AMOUNT_CHANGED' using errcode = 'P0001'; end if;
  if coalesce(p.method, '') not in ('credit_card','pix','boleto') then raise exception 'REFUND_METHOD_UNSUPPORTED' using errcode = 'P0001'; end if;
  if p.method <> 'credit_card' and p.status <> 'received' then raise exception 'REFUND_NOT_RECEIVED' using errcode = 'P0001'; end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 5 and 300 then raise exception 'REFUND_REASON_REQUIRED' using errcode = 'P0001'; end if;
  insert into public.payment_refunds(payment_id, org_id, gateway_payment_id, amount_cents, method, reason, requested_by)
  values (p.id, p.org_id, p.gateway_payment_id, p.amount_cents, p.method, trim(p_reason), auth.uid()) returning id into v_id;
  perform public.write_audit('billing.refund_requested', 'payment_refunds', v_id::text, p.org_id,
    jsonb_build_object('gateway_payment_id', p.gateway_payment_id, 'amount_cents', p.amount_cents, 'method', p.method, 'reason', trim(p_reason)));
  return v_id;
end $$;

-- Guarda a resposta do gateway. Devolução concluída não volta atrás.
create or replace function public.settle_payment_refund(p_id uuid, p_state text, p_error text default null, p_url text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.payment_refunds;
begin
  -- Mesma ordem de trava do aviso do gateway: primeiro a cobrança.
  perform 1 from public.payments p where p.id = (select x.payment_id from public.payment_refunds x where x.id = p_id) for update;
  select * into r from public.payment_refunds where id = p_id for update;
  if not found then raise exception 'REFUND_NOT_FOUND' using errcode = 'P0001'; end if;
  if r.state in ('done','failed') then return r.state; end if;
  if p_state not in ('processing','awaiting_payer','done','failed') then raise exception 'REFUND_STATE_INVALID' using errcode = 'P0001'; end if;
  update public.payment_refunds set state = p_state, error = left(p_error, 500), request_url = coalesce(p_url, request_url), updated_at = now(),
         done_at = case when p_state = 'done' then now() end where id = p_id;
  if p_state = 'done' then update public.payments set status = 'refunded' where id = r.payment_id and status <> 'refunded'; end if;
  if p_state <> r.state then
    perform public.write_audit('billing.refund_' || p_state, 'payment_refunds', p_id::text, r.org_id,
      jsonb_strip_nulls(jsonb_build_object('gateway_payment_id', r.gateway_payment_id, 'amount_cents', r.amount_cents, 'error', left(p_error, 500))));
  end if;
  return p_state;
end $$;

-- Exclusão de conta (LGPD): valor, situação e datas ficam (registro contábil); o motivo escrito
-- pela equipe sai. O link do boleto só fica enquanto for preciso para devolver o dinheiro.
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)',
  '  -- A trilha de auditoria fica, sem os textos',
  '  update public.payment_refunds set reason = v_removed, error = null, request_url = case when state = ''awaiting_payer'' then request_url end where org_id = any (v_closed);

  -- A trilha de auditoria fica, sem os textos');

-- ---------- 3. Avisos do gateway -------------------------------------------------------
select pg_temp.patch('public.apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)',
  'v_intent uuid; v_due date;', 'v_intent uuid; v_due date; v_until timestamptz;');
-- a) aviso de devolução encerra o pedido correspondente;
select pg_temp.patch('public.apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)',
'  returning * into v_pay;

  if p_effect = ''none'' then',
'  returning * into v_pay;

  -- Devolução pedida pela equipe: só o gateway a dá por concluída, em processamento ou negada.
  if p_event_type in (''PAYMENT_REFUNDED'', ''PAYMENT_REFUND_IN_PROGRESS'', ''PAYMENT_REFUND_DENIED'') then
    perform public.settle_payment_refund(r.id,
      case p_event_type when ''PAYMENT_REFUNDED'' then ''done'' when ''PAYMENT_REFUND_DENIED'' then ''failed'' else ''processing'' end,
      case when p_event_type = ''PAYMENT_REFUND_DENIED'' then coalesce(p_payload->''additionalInfo''->>''denialReason'', p_payload->''payment''->''additionalInfo''->>''denialReason'', ''O Asaas negou a devolução.'') end)
      from public.payment_refunds r where r.payment_id = v_pay.id and r.state in (''sending'',''processing'',''awaiting_payer'');
  end if;

  if p_effect = ''none'' then');
-- b) assinatura cancelada: estorno do período ainda em uso, e pagamento já aplicado que avisa de novo.
select pg_temp.patch('public.apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)',
'    -- Assinatura trocada ou cancelada não mexe no plano. Dinheiro recebido nela precisa de devolução manual.
    if p_effect = ''paid'' then',
'    -- Cancelada com período pago em uso: estorno ou contestação do que sustenta o período o encerra na hora.
    if p_effect = ''reversed'' and v_pay.activated_at is not null and v_sub.cancel_at_period_end and v_sub.ended_gateway_subscription_id = p_subscription and v_sub.current_period_end > now()
       and coalesce(public.paid_period_end(p_subscription), ''-infinity'') < v_sub.current_period_end then
      v_until := public.paid_period_end(p_subscription);
      if v_until > now() then
        update public.subscriptions set current_period_end = v_until where id = v_sub.id;
      else
        update public.subscriptions set current_period_end = now(), status = ''past_due'', grace_until = now() where id = v_sub.id;
      end if;
      insert into public.subscription_events(subscription_id, org_id, event, from_plan_id, metadata)
      values (v_sub.id, v_co.org_id, ''payment_reversed'', v_sub.plan_id, jsonb_build_object(''gateway_payment_id'', p_payment, ''gateway_event'', p_event_type));
      return ''reversed'';
    end if;
    -- A mesma cobrança avisa duas vezes (cartão: confirmado e, semanas depois, recebido). Ela já valeu: não é para devolver.
    if p_effect = ''paid'' and v_pay.activated_at is not null then
      if v_old.status is distinct from ''refunded'' then return ''recorded''; end if;
      -- Contestação vencida: devolve o que restar do período, se a conta ainda não seguiu adiante.
      v_until := public.paid_period_end(p_subscription);
      if v_until is null or v_until <= now() or v_sub.ended_gateway_subscription_id is distinct from p_subscription then return ''recorded''; end if;
      if v_sub.cancel_at_period_end then
        update public.subscriptions set current_period_end = v_until, status = ''active'', grace_until = null where id = v_sub.id;
        return ''paid'';
      end if;
    end if;
    -- Assinatura trocada ou cancelada não mexe no plano. Dinheiro recebido nela precisa de devolução manual.
    if p_effect = ''paid'' then');
-- c) contratação nova paga encerra o cancelamento agendado.
select pg_temp.patch('public.apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)',
  'gateway_subscription_id = p_subscription, canceled_at = null,',
  'gateway_subscription_id = p_subscription, canceled_at = null, cancel_at_period_end = false, ended_gateway_subscription_id = null,');

-- ---------- 4. Verificação da configuração ---------------------------------------------
-- Só leitura e só para a chave secreta, que já lê tudo. Usada por `npm run verificar` e /admin/configuracao.
create or replace function public.setup_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_applied jsonb;
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select jsonb_agg(version order by version) from supabase_migrations.schema_migrations' into v_applied;
  end if;
  return jsonb_build_object(
    'migrations', v_applied,
    'tables', (select count(*) from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')),
    'tables_without_rls', (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') and not c.relrowsecurity),
    'buckets', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'public', coalesce(b.public, false)) order by b.id), '[]') from storage.buckets b),
    'super_admins', (select count(*) from public.profiles where platform_role = 'super_admin' and deleted_at is null),
    'super_admins_mfa', (select count(*) from public.profiles p where p.platform_role = 'super_admin' and p.deleted_at is null
                          and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')),
    'priced_plans', (select count(*) from public.subscription_plans where is_active and is_public and code <> 'free' and (price_monthly_cents > 0 or price_yearly_cents > 0)),
    'demo_data', exists (select 1 from public.organizations where is_demo));
end $$;

-- ---------- 5. Permissões -----------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['paid_period_end(text)', 'org_plan_internal(uuid)', 'confirm_gateway_cancellation(text[])', 'finish_canceled_subscriptions(uuid)',
    'cancel_subscription_at_period_end(uuid,text[],uuid)', 'payment_needs_refund(public.payments)', 'settle_payment_refund(uuid,text,text,text)', 'setup_status()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['admin_refunds()', 'request_payment_refund(uuid,int,text)'] loop
    execute format('revoke execute on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
