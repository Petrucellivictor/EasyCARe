-- =====================================================================
-- EasyCARe — Recebimentos da oficina (DT-043)
-- A oficina anota o que o cliente pagou e vê o que falta receber. Não é cobrança:
-- nenhum dinheiro passa pelo EasyCARe. Registro não muda nem some: erro se anula com motivo.
-- =====================================================================
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- OS entregues antes desta versão não têm pagamento anotado: não dá para dizer que estão em aberto.
alter table public.service_orders add column payment_tracked boolean not null default false;
alter table public.service_orders disable trigger user;
update public.service_orders set payment_tracked = true where status not in ('delivered','canceled');
alter table public.service_orders enable trigger user;
alter table public.service_orders alter column payment_tracked set default true;
-- A equipe não tira uma OS da lista mudando a marca direto na tabela.
select pg_temp.patch('public.tg_so_rules()', 'new.created_by, new.appointment_id)', 'new.created_by, new.appointment_id, new.payment_tracked)');
select pg_temp.patch('public.tg_so_rules()', 'old.created_by, old.appointment_id)', 'old.created_by, old.appointment_id, old.payment_tracked)');
comment on column public.service_orders.payment_tracked is 'Falso nas OS encerradas antes do controle de recebimentos: só contam como em aberto depois do primeiro registro.';

create table public.service_order_payments (
  id uuid primary key default gen_random_uuid(),
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  -- Devolução é registro próprio: não reabre o saldo nem muda o mês do pagamento.
  kind text not null default 'payment' check (kind in ('payment','refund')),
  amount_cents int not null check (amount_cents > 0),
  method text not null check (method in ('pix','cash','debit','credit','boleto','transfer','other')),
  paid_on date not null,
  request_key uuid not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id) on delete set null,
  -- Lista fechada: texto livre poderia guardar dado do cliente.
  void_reason text check (void_reason in ('wrong_amount','wrong_method','wrong_order','duplicate')),
  constraint so_payments_anulacao check ((voided_at is null) = (void_reason is null))
);
comment on table public.service_order_payments is 'Pagamentos que a oficina recebeu por OS, anotados por ela. Interno da oficina: o cliente não lê.';
create index idx_so_payments_order on public.service_order_payments(service_order_id);
create index idx_so_payments_workshop on public.service_order_payments(workshop_id, paid_on desc);
alter table public.service_order_payments enable row level security;
create policy mfa_required on public.service_order_payments as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy so_payments_select on public.service_order_payments for select to authenticated
  using (public.is_workshop_member(workshop_id, array['owner','manager','attendant']::public.workshop_role[]));
-- Só as funções abaixo gravam.
revoke all on public.service_order_payments from anon, authenticated;
grant select on public.service_order_payments to authenticated;
grant all on public.service_order_payments to service_role;
create trigger trg_audit_so_payments after insert or update on public.service_order_payments for each row execute function public.tg_audit();

-- Total aprovado, já com desconto: a mesma conta do orçamento.
create or replace function public.service_order_total(p_so uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(coalesce((select sum(round(i.quantity * i.unit_price_cents)) from public.service_order_items i
                             where i.service_order_id = s.id and i.approval_status = 'approved'), 0) - s.discount_cents, 0)::bigint
    from public.service_orders s where s.id = p_so;
$$;
revoke execute on function public.service_order_total(uuid) from public, anon, authenticated;

create or replace function public.add_order_payment(p_so uuid, p_amount_cents int, p_method text, p_paid_on date, p_key uuid, p_kind text default 'payment') returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.service_orders; v_total bigint; v_paid bigint; v_back bigint; v_id uuid;
begin
  select * into s from public.service_orders where id = p_so for update;
  if not found or not public.is_workshop_member(s.workshop_id, array['owner','manager','attendant']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_kind = 'refund' and not public.is_workshop_member(s.workshop_id, array['owner','manager']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if s.status = 'canceled' and p_kind <> 'refund' then raise exception 'PAYMENT_ORDER_CANCELED' using errcode = 'P0001'; end if;
  if exists (select 1 from public.service_order_payments where request_key = p_key) then raise exception 'PAYMENT_REPEATED' using errcode = 'P0001'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'PAYMENT_AMOUNT' using errcode = 'P0001'; end if;
  if p_paid_on is null or p_paid_on > (now() at time zone 'America/Sao_Paulo')::date or p_paid_on < (s.created_at at time zone 'America/Sao_Paulo')::date - 30 then
    raise exception 'PAYMENT_DATE' using errcode = 'P0001';
  end if;
  select coalesce(sum(amount_cents) filter (where kind = 'payment'), 0), coalesce(sum(amount_cents) filter (where kind = 'refund'), 0)
    into v_paid, v_back from public.service_order_payments where service_order_id = p_so and voided_at is null;
  if p_kind = 'refund' then
    if v_back + p_amount_cents > v_paid then raise exception 'REFUND_OVER_PAID' using errcode = 'P0001'; end if;
  else
    v_total := public.service_order_total(p_so);
    if v_total = 0 then raise exception 'PAYMENT_NOTHING_APPROVED' using errcode = 'P0001'; end if;
    -- O devolvido pode ser pago de novo (estorno no cartão e Pix no lugar).
    if v_paid - v_back + p_amount_cents > v_total then raise exception 'PAYMENT_OVER_BALANCE' using errcode = 'P0001'; end if;
  end if;
  insert into public.service_order_payments(service_order_id, workshop_id, kind, amount_cents, method, paid_on, request_key, created_by)
  values (p_so, s.workshop_id, p_kind, p_amount_cents, p_method, p_paid_on, p_key, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.void_order_payment(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.service_order_payments;
begin
  select * into p from public.service_order_payments where id = p_payment;
  if not found or not public.is_workshop_member(p.workshop_id, array['owner','manager']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Mesma trava de quem registra: a soma abaixo não muda no meio.
  perform 1 from public.service_orders where id = p.service_order_id for update;
  select * into p from public.service_order_payments where id = p_payment;
  if p.voided_at is not null then raise exception 'PAYMENT_ALREADY_VOIDED' using errcode = 'P0001'; end if;
  if p_reason is null then raise exception 'PAYMENT_VOID_REASON' using errcode = 'P0001'; end if;
  if p.kind = 'payment' and (select coalesce(sum(case kind when 'payment' then amount_cents else -amount_cents end), 0) from public.service_order_payments
                              where service_order_id = p.service_order_id and voided_at is null) < p.amount_cents then
    raise exception 'PAYMENT_HAS_REFUND' using errcode = 'P0001';
  end if;
  update public.service_order_payments set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason where id = p_payment;
end $$;

-- Serviço pronto ou entregue com saldo. Em andamento ainda não está na hora de cobrar.
create or replace function public.workshop_receivables(p_ws uuid)
returns table (id uuid, number int, status public.service_order_status, since timestamptz, customer_name text, customer_phone text,
  make_name text, model_name text, plate text, hull_registration text, vehicle_type public.vehicle_type, total_cents bigint, paid_cents bigint, balance_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_workshop_member(p_ws, array['owner','manager','attendant']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  select s.id, s.number, s.status, h.at, c.name, c.phone, v.make_name, v.model_name, v.plate, v.hull_registration, v.vehicle_type, t.total, p.paid, t.total - p.paid
    from public.service_orders s
    -- Cliente que retirou o acesso deixa de mostrar o veículo; a dívida continua.
    left join public.vehicles v on v.id = s.vehicle_id and public.workshop_has_grant(s.vehicle_id)
    left join public.workshop_customers c on c.id = s.customer_id
    cross join lateral (select public.service_order_total(s.id) as total) t
    cross join lateral (select coalesce(sum(x.amount_cents), 0)::bigint as paid, count(*) as n from public.service_order_payments x where x.service_order_id = s.id and x.kind = 'payment' and x.voided_at is null) p
    cross join lateral (select coalesce(min(x.created_at), s.updated_at) as at from public.service_order_status_history x
                         where x.service_order_id = s.id and x.to_status in ('completed','ready_for_pickup','delivered')) h
   where s.workshop_id = p_ws and s.status in ('completed','ready_for_pickup','delivered')
     and (s.payment_tracked or p.n > 0) and t.total > p.paid;
end $$;

revoke execute on function public.add_order_payment(uuid, int, text, date, uuid, text), public.void_order_payment(uuid, text), public.workshop_receivables(uuid) from public, anon;
grant execute on function public.add_order_payment(uuid, int, text, date, uuid, text), public.void_order_payment(uuid, text), public.workshop_receivables(uuid) to authenticated;
