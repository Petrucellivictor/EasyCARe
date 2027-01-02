-- O cliente assume na própria conta o veículo cadastrado pela oficina (migration 20270102000500).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000f20' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role;
select pg_temp.login('');
-- Cadastro com uma OS entregue, uma aberta e um horário. Devolve o cliente; o link é a letra e um 9, repetidos 32 vezes.
create or replace function pg_temp.cadastro(p_ws uuid, p_nome text, p_placa text, p_letra text) returns uuid language plpgsql as $$
declare v uuid; c uuid; o uuid; i uuid;
begin
  v := public.register_walk_in(p_ws, null, p_nome, case when p_nome like 'Paula%' then '(11) 95555-0001' else '(11) 95555-0000' end, null, jsonb_build_object('vehicle_type','car','make_name','Fiat','model_name','Uno','plate',p_placa,'current_km','50000'));
  select w.id into c from public.workshop_customers w join public.vehicles x on x.org_id = w.org_id where x.id = v;
  o := public.open_service_order(p_ws, v, null, 50100, 'Revisão');
  insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (o, 'labor', 'Troca de óleo', 10000) returning id into i;
  perform public.create_order_link(o, repeat(p_letra || '9', 32));
  perform public.record_quote_answer(o, array[i], 'approved_partial', public.quote_fingerprint(o), p_nome || ' aprovou por telefone');
  return c;
end $$;
grant execute on function pg_temp.cadastro(uuid, text, text, text) to authenticated;

reset role; select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
  (pg_temp.uid('01'), 'oficina@posse.local', '{"full_name":"Oficina A"}'), (pg_temp.uid('02'), 'outra@posse.local', '{"full_name":"Oficina B"}'),
  (pg_temp.uid('03'), 'cliente@posse.local', '{"full_name":"Paula Prado"}'), (pg_temp.uid('04'), 'estranho@posse.local', '{"full_name":"Estranho"}'),
  (pg_temp.uid('05'), 'mecanico@posse.local', '{"full_name":"Mecânico"}'), (pg_temp.uid('06'), 'equipe@posse.local', '{"full_name":"Equipe"}'), (pg_temp.uid('07'), 'limite@posse.local', '{"full_name":"Lia Limite"}');
update public.profiles set platform_role = 'admin' where id = pg_temp.uid('06');
insert into public.workshops(name, status, created_by) values ('Posse A', 'approved', pg_temp.uid('01')) returning id as wa \gset
insert into public.workshops(name, status, created_by) values ('Posse B', 'approved', pg_temp.uid('02')) returning id as wb \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'wa', pg_temp.uid('01'), 'owner'), (:'wb', pg_temp.uid('02'), 'owner'), (:'wa', pg_temp.uid('05'), 'mechanic') on conflict do nothing;
select id as garagem from public.organizations where owner_id = pg_temp.uid('03') \gset
select id as garagem7 from public.organizations where owner_id = pg_temp.uid('07') \gset

select pg_temp.login('01'); set role authenticated;
select pg_temp.cadastro(:'wa', 'Paula Balcão', 'POS1A11', 'a') as cli \gset
select org_id as balcao from public.workshop_customers where id = :'cli' \gset
select id as carro from public.vehicles where org_id = :'balcao' \gset
select id as os from public.service_orders where vehicle_id = :'carro' \gset
update public.service_orders set status = 'in_service' where id = :'os';
update public.service_orders set status = 'completed' where id = :'os';
reset role; select public.so_unlinked_requests(:'os', '{}') as soltos \gset
set role authenticated;
select public.deliver_service_order(:'os', 50200, '{}', :'soltos') as registro \gset
select public.book_walk_in(:'wa', :'carro', now() + interval '2 days', null, 'Freio') as ag \gset
select public.book_walk_in(:'wa', :'carro', now() + interval '9 days', null, 'Alinhar') as ag2 \gset
select public.book_walk_in(:'wa', :'carro', now() + interval '10 days', null, 'Suspensão') as ag3 \gset
select public.book_walk_in(:'wa', :'carro', now() + interval '11 days', null, 'Lavagem') as ag4 \gset
update public.appointments set status = 'completed' where id = :'ag4';
select public.open_service_order(:'wa', :'carro', :'ag', 50300, 'Freio') as os2 \gset
insert into public.service_order_items(service_order_id, kind, description, unit_price_cents) values (:'os2', 'part', 'Pastilha', 20000) returning id as i2 \gset
select public.create_order_link(:'os2', repeat('b9', 32));
-- veículo arquivado também é histórico do cliente, e não ocupa vaga no plano
select public.register_walk_in(:'wa', :'cli', null, null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol","plate":"POS9Z99"}') as antigo \gset
reset role; update public.vehicles set archived_at = now() where id = :'antigo';
update public.maintenance_records set voided_at = now(), voided_by = pg_temp.uid('01'), void_reason = 'Lançado errado' where id = :'registro';

-- ===== 1. Quem pode pedir =====
select pg_temp.login(''); set role anon;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('a9', 32))$q$, 'permission denied');
select pg_temp.expect_error($q$select * from public.walk_in_claims$q$, 'permission denied');
select pg_temp.assert(public.order_by_link(repeat('a9', 32)) ->> 'claim' = 'none', 'sem conta, a página não fala de pedido');
reset role; select pg_temp.login('05'); set role authenticated;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('a9', 32))$q$, 'CLAIM_IS_FOR_CUSTOMER');
reset role; select pg_temp.login('04'); set role authenticated;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('f9', 32))$q$, 'LINK_CLOSED');
select pg_temp.expect_error(format($q$insert into public.walk_in_claims(customer_id, workshop_id, user_id) values (%L, %L, auth.uid())$q$, :'cli', :'wa'), 'permission denied');
-- terceiro com o link: pede, mas não leva nada sozinho
select pg_temp.assert((public.request_walk_in_claim(repeat('a9', 32)) ->> 'created')::boolean, 'terceiro consegue pedir');
select pg_temp.assert(not (public.request_walk_in_claim(repeat('b9', 32)) ->> 'created')::boolean, 'pedir de novo não cria outro');
select id as pedido1 from public.walk_in_claims \gset
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'pedido1'), 'FORBIDDEN');
select pg_temp.assert(not exists (select 1 from public.vehicles where id = :'carro') and not exists (select 1 from public.service_orders) and not exists (select 1 from public.pending_walk_in_claim(:'cli')), 'pedido não abre nada');
select pg_temp.expect_error($q$select public.walk_in_claim_state(null)$q$, 'permission denied');
select pg_temp.expect_error($q$select decided_by from public.walk_in_claims$q$, 'permission denied');
reset role; select pg_temp.login('03'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.walk_in_claims), 'uma conta não vê o pedido da outra');
select pg_temp.assert(public.order_by_link(repeat('a9', 32)) ->> 'claim' = 'busy', 'a página avisa que já há um pedido');
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('a9', 32))$q$, 'CLAIM_PENDING');
-- segundo fator pendente não pede
reset role; insert into auth.mfa_factors(user_id, status) values (pg_temp.uid('03'), 'verified'); select set_config('request.jwt.claim.aal', 'aal1', false); set role authenticated;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('a9', 32))$q$, 'MFA_REQUIRED');
reset role; delete from auth.mfa_factors where user_id = pg_temp.uid('03');

-- ===== 2. Quem decide =====
select pg_temp.login('02'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.walk_in_claims) and not exists (select 1 from public.pending_walk_in_claim(:'cli')), 'outra oficina não vê o pedido');
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'pedido1'), 'FORBIDDEN');
reset role; select pg_temp.login('05'); set role authenticated;
select pg_temp.assert((select count(*) = 1 from public.walk_in_claims where status = 'pending') and not exists (select 1 from public.pending_walk_in_claim(:'cli')), 'mecânico vê que há pedido, sem nome nem e-mail');
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'pedido1'), 'FORBIDDEN');
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, false)$q$, :'pedido1'), 'FORBIDDEN');
reset role; update public.workshop_employees set role = 'manager' where workshop_id = :'wa' and user_id = pg_temp.uid('05'); set role authenticated;
select pg_temp.assert((select email = 'estranho@posse.local' and full_name = 'Estranho' from public.pending_walk_in_claim(:'cli')), 'o gerente vê nome e e-mail de quem pediu');
select public.decide_walk_in_claim(:'pedido1', false);
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'pedido1'), 'CLAIM_CLOSED');
select pg_temp.assert((select org_id = :'balcao' from public.vehicles where id = :'carro'), 'recusa não muda nada');
-- limite por link: três pedidos em 24 horas
reset role; select pg_temp.login('04'); set role authenticated;
select pg_temp.assert(public.order_by_link(repeat('a9', 32)) ->> 'claim' = 'refused', 'quem pediu vê a recusa');
do $$ declare k uuid; begin
  for n in 1..2 loop
    perform public.request_walk_in_claim(repeat('a9', 32));
    select id into k from public.walk_in_claims where status = 'pending';
    perform pg_temp.login('01'); perform public.decide_walk_in_claim(k, false); perform pg_temp.login('04');
  end loop; end $$;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('a9', 32))$q$, 'CLAIM_LIMIT');

-- ===== 3. O cliente certo =====
reset role; select pg_temp.login('03'); set role authenticated;
-- o limite do estranho não barra o cliente certo no mesmo link
begin;
select pg_temp.assert((public.request_walk_in_claim(repeat('a9', 32)) ->> 'created')::boolean, 'cliente certo pede pelo link que o estranho esgotou');
rollback;
select public.request_walk_in_claim(repeat('b9', 32));
select id as pedido from public.walk_in_claims \gset
-- placa já ativa na conta: recusa e nada muda
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, plate, created_by) values (:'garagem', 'car', 'Fiat', 'Uno', 'POS1A11', auth.uid()) returning id as repetido \gset
reset role; insert into public.notifications(user_id, kind, title, body, link) values (pg_temp.uid('01'), 'service_order', 'Pedido', 'x', '/app/oficina/clientes/' || :'cli');
select pg_temp.login('01'); set role authenticated;
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'pedido'), 'CLAIM_VEHICLE_EXISTS');
-- limite do plano Gratuito (2 veículos)
reset role; select pg_temp.login(''); update public.vehicles set plate = 'POS7X77' where id = :'repetido';
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, plate, created_by) values (:'garagem', 'car', 'GM', 'Onix', 'POS7X78', pg_temp.uid('03')) returning id as segundo \gset
select pg_temp.login('01'); set role authenticated;
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'pedido'), 'CLAIM_VEHICLE_LIMIT');
select pg_temp.assert((select org_id = :'balcao' from public.vehicles where id = :'carro') and (select org_id = :'balcao' and user_id is null from public.workshop_customers where id = :'cli')
  and (select status = 'pending' from public.walk_in_claims where id = :'pedido') and (select count(*) = 2 from public.service_order_links where revoked_at is null), 'sem espaço, nada muda');
reset role; update public.vehicles set archived_at = now() where id = :'segundo';
select count(*) as trilha from public.audit_logs where org_id = :'balcao' \gset
set role authenticated;
select pg_temp.assert(public.decide_walk_in_claim(:'pedido', true) -> 'vehicles' = jsonb_build_array(:'carro'), 'o responsável confirma');
reset role;
select pg_temp.assert(not exists (select 1 from public.organizations where id = :'balcao'), 'a conta de balcão deixa de existir');
do $$ declare r record; n int; begin -- org antiga sem restos, em qualquer tabela com org_id
  for r in select table_name t from information_schema.columns join information_schema.tables using (table_schema, table_name) where table_schema = 'public' and table_type = 'BASE TABLE' and column_name = 'org_id' loop
    execute format('select count(*) from public.%I x where org_id is not null and not exists (select 1 from public.organizations o where o.id = x.org_id)', r.t) into n;
    if r.t = 'audit_logs' then select count(*) into n from public.audit_logs where org_id = (select (metadata ->> 'from_org')::uuid from public.audit_logs where action = 'customer.claimed' order by id desc limit 1); end if;
    if n > 0 then raise exception 'FALHOU: sobrou linha da conta antiga em %', r.t; end if;
  end loop; end $$;
select pg_temp.assert((select count(*) >= :trilha from public.audit_logs where org_id = :'garagem') and exists (select 1 from public.audit_logs where action = 'customer.claimed' and org_id = :'garagem' and actor_id = pg_temp.uid('01')), 'a trilha segue o veículo');
select pg_temp.assert((select user_id = pg_temp.uid('03') and org_id is null from public.workshop_customers where id = :'cli'), 'o cadastro vira cliente do app');
select pg_temp.assert(not exists (select 1 from public.service_order_links where revoked_at is null and service_order_id in (:'os', :'os2')), 'links encerrados');
select pg_temp.assert((select read_at is not null and link = '/app/oficina/clientes' from public.notifications where user_id = pg_temp.uid('01') and title = 'Pedido'), 'aviso da oficina não leva a uma página que não existe');
-- o novo dono vê tudo
select pg_temp.login('03'); set role authenticated;
select pg_temp.assert((select count(*) = 2 from public.vehicles where id in (:'carro', :'antigo') and org_id = :'garagem') and (select count(*) = 2 from public.service_orders) and (select org_id = :'garagem' and booked_by_workshop from public.appointments where id = :'ag'), 'veículos, OS e horário na conta');
select pg_temp.assert((select org_id = :'garagem' and void_reason = 'Lançado errado' and service_order_id = :'os' from public.maintenance_records where id = :'registro'), 'histórico inteiro, inclusive o anulado');
select pg_temp.assert(public.order_by_link(repeat('b9', 32)) = jsonb_build_object('status', 'claimed', 'order_id', :'os2'), 'o link leva o dono para a OS dele');
select public.decide_quote(:'os2', array[:'i2']::uuid[], 'approved_partial', public.quote_fingerprint(:'os2'));
select pg_temp.assert((select approval_status = 'approved' and approved_by = auth.uid() from public.service_order_items where id = :'i2'), 'responde ao orçamento pela conta');
select pg_temp.assert((select count(*) = 2 from public.appointments where id in (:'ag2', :'ag3') and requested_by = auth.uid() and not booked_by_workshop) and (select requested_by = pg_temp.uid('01') and booked_by_workshop from public.appointments where id = :'ag4'), 'horário em aberto passa a ser do cliente, o concluído guarda quem marcou');
select pg_temp.assert((select metadata -> 'appointments_booked_by' ->> :'ag3' = pg_temp.uid('01')::text from public.audit_logs where action = 'customer.claimed'), 'quem marcou fica na auditoria');
update public.appointments set status = 'canceled' where id = :'ag2';
select pg_temp.assert((select status = 'canceled' from public.appointments where id = :'ag2'), 'o cliente cancela o horário que a oficina tinha marcado');
-- fora da confirmação, a trava do histórico vale como antes
reset role; select pg_temp.expect_error(format($q$update public.maintenance_records set org_id = gen_random_uuid() where id = %L$q$, :'registro'), 'RECORD_ALREADY_VOIDED');
select pg_temp.expect_error(format($q$update public.appointments set requested_by = %L where id = %L$q$, pg_temp.uid('01'), :'ag3'), 'APPOINTMENT_IMMUTABLE');
update public.appointments set booked_by_workshop = true where id = :'ag3';
select pg_temp.assert((select not booked_by_workshop from public.appointments where id = :'ag3'), 'a origem só muda na confirmação');
-- estranho e quem só tem o link, não
select pg_temp.login('04'); set role authenticated;
select pg_temp.assert(not exists (select 1 from public.vehicles where id = :'carro') and not exists (select 1 from public.service_orders) and not exists (select 1 from public.maintenance_records where id = :'registro') and public.order_by_link(repeat('b9', 32)) ->> 'status' = 'revoked', 'estranho não vê nada');
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('b9', 32))$q$, 'LINK_CLOSED');
-- a oficina segue com a OS, e perde o que era do balcão
reset role; select pg_temp.login('01'); set role authenticated;
select pg_temp.assert((select count(*) = 2 from public.service_orders where customer_id = :'cli'), 'as OS continuam na oficina');
select pg_temp.expect_error(format($q$select public.update_walk_in(%L, 'Outro', null, null, %L, '{"vehicle_type":"car","make_name":"X","model_name":"Y"}')$q$, :'cli', :'carro'), 'CUSTOMER_USES_APP');
select pg_temp.expect_error(format($q$select public.record_quote_answer(%L, null, 'rejected', 'x', 'por telefone')$q$, :'os2'), 'APPROVAL_REQUIRES_CUSTOMER');
select pg_temp.expect_error(format($q$select public.create_order_link(%L, repeat('c9', 32))$q$, :'os2'), 'CUSTOMER_USES_APP');
select pg_temp.expect_error(format($q$select public.book_walk_in(%L, %L, now() + interval '5 days')$q$, :'wa', :'carro'), 'CUSTOMER_USES_APP');
select pg_temp.expect_error(format($q$select public.register_walk_in(%L, %L, null, null, null, '{"vehicle_type":"car","make_name":"VW","model_name":"Gol"}')$q$, :'wa', :'cli'), 'CUSTOMER_USES_APP');
reset role; select pg_temp.login(''); set role service_role;
select pg_temp.expect_error(format($q$select public.erase_walk_in(%L, %L)$q$, :'cli', pg_temp.uid('01')), 'CUSTOMER_USES_APP');

-- ===== 4. União com o cadastro que já existe =====
reset role; select pg_temp.login('01'); set role authenticated;
select pg_temp.cadastro(:'wa', 'Paula de novo', 'POS2B22', 'd') as cli2 \gset
select id as os3 from public.service_orders where customer_id = :'cli2' \gset
update public.service_orders set status = 'canceled' where id = :'os3'; -- OS encerrada também troca de cadastro
reset role; update public.vehicles set archived_at = now() where id = :'repetido';
update public.workshop_customers set phone = null where id = :'cli'; select pg_temp.login('03'); set role authenticated;
select public.request_walk_in_claim(repeat('d9', 32));
select id as pedido2 from public.walk_in_claims where status = 'pending' \gset
reset role; select pg_temp.login('01'); set role authenticated;
select public.decide_walk_in_claim(:'pedido2', true);
select pg_temp.assert((select count(*) = 1 from public.workshop_customers where workshop_id = :'wa' and user_id = pg_temp.uid('03')) and not exists (select 1 from public.workshop_customers where id = :'cli2')
  and (select count(*) = 3 from public.service_orders where customer_id = :'cli') and (select phone = '(11) 95555-0001' and name = 'Paula Balcão' from public.workshop_customers where id = :'cli')
  and (select count(*) = 2 from public.walk_in_claims where customer_id = :'cli' and user_id = pg_temp.uid('03')), 'um cliente só, com todas as OS e o contato que faltava');
select pg_temp.expect_error(format($q$update public.service_orders set customer_id = null where id = %L$q$, :'os3'), 'SO_IMMUTABLE');

-- OS aberta por horário marcado antes da passagem: o cliente é o dono, nunca quem digitou
select public.open_service_order(:'wa', :'carro', :'ag3', 50400, 'Suspensão') as os5 \gset
select public.open_service_order(:'wa', :'carro', :'ag4', 50400, 'Lavagem') as os6 \gset
select pg_temp.assert((select count(*) = 2 from public.service_orders where id in (:'os5', :'os6') and customer_id = :'cli') and (select count(*) = 1 from public.workshop_customers where workshop_id = :'wa' and user_id is not null), 'um cliente só, com o usuário do cliente');

-- Pedido esquecido e desistência
select pg_temp.cadastro(:'wa', 'Caio Balcão', 'POS5E55', '3') as cli5 \gset
reset role; select pg_temp.login('04'); set role authenticated;
select public.request_walk_in_claim(repeat('39', 32));
select id as velho from public.walk_in_claims where status = 'pending' \gset
reset role; update public.walk_in_claims set created_at = now() - interval '8 days' where id = :'velho';
select pg_temp.login('03'); set role authenticated;
select pg_temp.assert(public.order_by_link(repeat('39', 32)) ->> 'claim' = 'none', 'pedido de 8 dias não segura o cadastro');
select pg_temp.expect_error($q$select public.cancel_walk_in_claim(repeat('39', 32))$q$, 'CLAIM_CLOSED');
select pg_temp.assert((public.request_walk_in_claim(repeat('39', 32)) ->> 'created')::boolean, 'outro pedido toma o lugar');
select id as novo from public.walk_in_claims where status = 'pending' \gset
select pg_temp.assert(public.order_by_link(repeat('39', 32)) ->> 'claim' = 'pending', 'quem pediu vê o pedido');
select public.cancel_walk_in_claim(repeat('39', 32));
select pg_temp.assert(public.order_by_link(repeat('39', 32)) ->> 'claim' = 'none', 'quem desistiu pode pedir de novo');
reset role; select pg_temp.login('01'); set role authenticated;
select pg_temp.assert((select status = 'expired' from public.walk_in_claims where id = :'velho') and (select status = 'canceled' from public.walk_in_claims where id = :'novo'), 'vencido e desistência ficam registrados');
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'velho'), 'CLAIM_CLOSED');
select pg_temp.expect_error(format($q$select public.decide_walk_in_claim(%L, true)$q$, :'novo'), 'CLAIM_CLOSED');

-- ===== 5. Cadastro removido e conta excluída =====
select pg_temp.cadastro(:'wa', 'Lia Balcão', 'POS3C33', 'e') as cli3 \gset
select id as os4 from public.service_orders where customer_id = :'cli3' \gset
select public.revoke_order_links(:'os4');
select public.create_order_link(:'os4', repeat('19', 32));
reset role; select pg_temp.login('07'); set role authenticated;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('e9', 32))$q$, 'LINK_CLOSED');
select public.request_walk_in_claim(repeat('19', 32));
select id as pedido3 from public.walk_in_claims \gset
reset role; select pg_temp.login('01'); set role authenticated;
update public.service_orders set status = 'canceled' where id = :'os4';
reset role; select pg_temp.login(''); set role service_role;
select public.erase_walk_in(:'cli3', pg_temp.uid('01'));
reset role;
select pg_temp.assert(not exists (select 1 from public.walk_in_claims where id = :'pedido3'), 'remover o cadastro apaga o pedido');
update public.service_order_links set revoked_at = null where token_hash = repeat('19', 32);
select pg_temp.login('07'); set role authenticated;
select pg_temp.expect_error($q$select public.request_walk_in_claim(repeat('19', 32))$q$, 'CUSTOMER_ERASED');
-- pedido pendente de quem exclui a conta
reset role; select pg_temp.login('01'); set role authenticated;
select pg_temp.cadastro(:'wa', 'Lia Outra', 'POS4D44', '2') as cli4 \gset
reset role; select pg_temp.login('07'); set role authenticated;
select public.request_walk_in_claim(repeat('29', 32));
reset role; select pg_temp.login('');
select public.anonymize_user(pg_temp.uid('07'), pg_temp.uid('06'));
select pg_temp.assert(not exists (select 1 from public.walk_in_claims where user_id = pg_temp.uid('07')) and exists (select 1 from public.workshop_customers where id = :'cli4' and org_id is not null and name = 'Lia Outra'), 'o pedido some e o cadastro da oficina fica');
-- quem assumiu e exclui a conta leva o que foi escrito sobre ele no balcão
insert into public.notifications(user_id, kind, title, body, link) values (pg_temp.uid('01'), 'service_order', 'Aprovado', 'Respondido pelo link, por Paula Balcão.', '/app/oficina/os/' || :'os2');
select public.anonymize_user(pg_temp.uid('03'), pg_temp.uid('06'));
select pg_temp.assert((select plate is null and archived_at is not null from public.vehicles where id = :'carro') and not exists (select 1 from public.quote_approvals where service_order_id in (:'os', :'os3') and (signer_name is not null or note is not null)), 'assinatura e nota do balcão saem');
do $$ declare r record; n int; begin
  for r in select table_name t, column_name c from information_schema.columns join information_schema.tables using (table_schema, table_name) where table_schema = 'public' and table_type = 'BASE TABLE' and data_type in ('text', 'jsonb') loop
    execute format('select count(*) from public.%I where %I::text ~ ''Paula|95555-0001|POS1A11|POS2B22''', r.t, r.c) into n;
    if n > 0 then raise exception 'FALHOU: sobrou dado do titular em %.%', r.t, r.c; end if;
  end loop; end $$;
