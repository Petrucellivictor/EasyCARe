-- Histórico compartilhado: validade, limite, revogação, campos expostos e RLS.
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
select s.id as so, s.workshop_id as ws, v.org_id as org_d from public.service_orders s join public.vehicles v on v.id = s.vehicle_id where v.plate = 'TRK1A23' limit 1 \gset
insert into public.chat_conversations(workshop_id, org_id, vehicle_id, service_order_id)
select s.workshop_id, v.org_id, s.vehicle_id, s.id from public.service_orders s join public.vehicles v on v.id = s.vehicle_id where s.id = :'so'
returning id as conv \gset
insert into public.chat_messages(conversation_id, sender_id, body) values
  (:'conv', '00000000-0000-0000-0000-0000000000d1', 'Oi, o caminhão fica pronto hoje?'),
  (:'conv', '00000000-0000-0000-0000-0000000000d3', 'Fica sim, até as 18h.');

set role authenticated;
-- quem é de fora não marca nada
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect_error(format('select public.mark_conversation_read(%L)', :'so'), 'FORBIDDEN');

-- a oficina lê a mensagem do cliente, não a própria
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select pg_temp.assert(public.mark_conversation_read(:'so') = 1, 'oficina marca 1 mensagem');
select pg_temp.assert(public.mark_conversation_read(:'so') = 0, 'segunda chamada não marca de novo');
select pg_temp.assert((select read_at is null from public.chat_messages where conversation_id = :'conv' and sender_id = auth.uid()), 'mensagem da oficina continua não lida');

-- o cliente lê a resposta da oficina
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.assert(public.mark_conversation_read(:'so') = 1, 'cliente marca a resposta');
select pg_temp.assert((select count(*) from public.chat_messages where conversation_id = :'conv' and read_at is not null) = 2, 'as duas lidas');

-- direto na tabela continua proibido (sem política de update)
update public.chat_messages set read_at = null where conversation_id = :'conv';
select pg_temp.assert((select count(*) from public.chat_messages where conversation_id = :'conv' and read_at is null) = 0, 'update direto não altera');
\echo '  ✓ caixa da oficina: leitura de mensagens por lado da conversa'
