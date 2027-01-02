-- =====================================================================
-- EasyCARe — O cliente vê o que a oficina registrou de pagamento na OS (DT-045)
-- Só leitura. Anulado não aparece, nem quem registrou. Sem registro, nada é dito:
-- o app não cobra ninguém por uma anotação que a oficina não fez.
-- =====================================================================
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception 'Trecho não encontrado em %: %', p_fn, p_old; end if;
  execute replace(v_def, p_old, p_new);
end $$;

create or replace function public.order_payment_summary(p_so uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total_cents', public.service_order_total(p_so),
           'entries', jsonb_agg(jsonb_build_object('kind', p.kind, 'amount_cents', p.amount_cents, 'method', p.method, 'paid_on', p.paid_on) order by p.paid_on, p.created_at, p.id))
    from public.service_order_payments p where p.service_order_id = p_so and p.voided_at is null
  having count(*) > 0;
$$;
revoke execute on function public.order_payment_summary(uuid) from public, anon, authenticated;

-- Pela conta: quem já vê o orçamento da OS. Nulo quando não há registro ou acesso.
create or replace function public.my_order_payments(p_so uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.order_payment_summary(s.id) from public.service_orders s
   where s.id = p_so and public.mfa_ok() and public.is_org_member(public.vehicle_org(s.vehicle_id));
$$;
revoke execute on function public.my_order_payments(uuid) from public, anon;
grant execute on function public.my_order_payments(uuid) to authenticated;

-- Para a cópia dos dados do titular (LGPD): o mesmo resumo, de todas as OS dos veículos pedidos.
create or replace function public.my_payments_export(p_vehicles uuid[]) returns table (service_order_id uuid, payment jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, x.payment from public.service_orders s cross join lateral (select public.my_order_payments(s.id) as payment) x
   where s.vehicle_id = any (p_vehicles) and x.payment is not null;
$$;
revoke execute on function public.my_payments_export(uuid[]) from public, anon;
grant execute on function public.my_payments_export(uuid[]) to authenticated;

-- Pelo link, com as mesmas travas de prazo e encerramento.
select pg_temp.patch('public.order_by_link(text)', $p$    'quote', public.quote_fingerprint(s.id),$p$, $p$    'payment', public.order_payment_summary(s.id),
    'quote', public.quote_fingerprint(s.id),$p$);
comment on table public.service_order_payments is 'Pagamentos que a oficina recebeu por OS, anotados por ela. O cliente lê só o resumo de order_payment_summary.';
