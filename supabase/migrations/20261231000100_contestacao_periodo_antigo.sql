-- =====================================================================
-- EasyCARe — Estorno do período antigo depois de contratar de novo
-- =====================================================================
-- Quem cancela e contrata de novo tem os dias já pagos somados ao plano novo. Se o
-- pagamento antigo é estornado ou contestado, esses dias ficam sem pagamento. O plano
-- novo está pago, então nada é cortado sozinho: a equipe vê o caso e decide.
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_new in v_def) > 0 then return; end if;
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;

select pg_temp.patch('public.apply_gateway_payment(text,text,text,text,jsonb,text,text,int,public.payment_status,text,date,date,text)',
'    -- A mesma cobrança avisa duas vezes (cartão: confirmado e, semanas depois, recebido). Ela já valeu: não é para devolver.
    if p_effect = ''paid'' and v_pay.activated_at is not null then',
'    -- A conta seguiu com outra assinatura, somada aos dias que esta pagou: os dias sem pagamento vão para a equipe conferir.
    if p_effect = ''reversed'' and v_pay.activated_at is not null and v_old.status is distinct from ''refunded''
       and v_sub.gateway_subscription_id is not null and v_sub.gateway_subscription_id <> p_subscription
       and ((coalesce(v_pay.due_date, (coalesce(v_pay.paid_at, v_pay.activated_at) at time zone ''America/Sao_Paulo'')::date)
             + case v_co.billing_cycle when ''yearly'' then interval ''1 year'' else interval ''1 month'' end)::date)::timestamp at time zone ''America/Sao_Paulo'' > now() then
      update public.payment_webhook_events set error = ''OLD_PERIOD_REVERSED'' where id = v_id;
      return ''old_period_reversed'';
    end if;
    -- O dinheiro voltou (contestação vencida): o aviso acima perde o motivo.
    if p_effect = ''paid'' and v_old.status = ''refunded'' then
      update public.payment_webhook_events w set resolved_at = now()
       where w.error = ''OLD_PERIOD_REVERSED'' and w.resolved_at is null and w.payload->''payment''->>''id'' = p_payment;
    end if;
    -- A mesma cobrança avisa duas vezes (cartão: confirmado e, semanas depois, recebido). Ela já valeu: não é para devolver.
    if p_effect = ''paid'' and v_pay.activated_at is not null then');

select pg_temp.patch('public.admin_billing_alerts()',
  'case when e.error = ''UNKNOWN_SUBSCRIPTION'' then ''unknown_subscription'' else ''failed'' end as kind',
  'case e.error when ''UNKNOWN_SUBSCRIPTION'' then ''unknown_subscription'' when ''OLD_PERIOD_REVERSED'' then ''old_period_reversed'' else ''failed'' end as kind');
