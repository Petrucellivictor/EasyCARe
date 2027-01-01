-- Motorista registra só nos próprios e consulta todos; reenvio de e-mail que falhou (migration 20261231000900).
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
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000fb0' || p_n)::uuid $$;
create or replace function pg_temp.uid(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000fc0' || p_n)::uuid $$;
create or replace function pg_temp.login(p_n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when p_n = '' then '' else pg_temp.uid(p_n)::text end, false);
  perform set_config('request.jwt.claim.aal', 'aal2', false);
end $$;
-- O que a pessoa lê do veículo, em todas as tabelas e nos arquivos
create or replace function pg_temp.le(p_v uuid) returns text language sql as $$
  select concat_ws(' ',
    'v' || (select count(*) from public.vehicles where id = p_v),
    'reg' || (select count(*) from public.maintenance_records where vehicle_id = p_v),
    'item' || (select count(*) from public.maintenance_record_items i join public.maintenance_records r on r.id = i.record_id where r.vehicle_id = p_v),
    'peca' || (select count(*) from public.maintenance_record_parts i join public.maintenance_records r on r.id = i.record_id where r.vehicle_id = p_v),
    'comb' || (select count(*) from public.fuel_logs where vehicle_id = p_v),
    'doc' || (select count(*) from public.vehicle_documents where vehicle_id = p_v),
    'arq' || (select count(*) from storage.objects where bucket_id = 'vehicle-files' and name like '%/' || p_v || '/%'),
    'prazo' || (select count(*) from public.vehicle_deadlines where vehicle_id = p_v),
    'check' || (select count(*) from public.vehicle_checklists where vehicle_id = p_v),
    'km' || (select count(*) from public.vehicle_odometer_readings where vehicle_id = p_v),
    'gasto' || (select t.total_cents from public.history_totals((select org_id from public.vehicles where id = p_v), p_v) t))
$$;
-- O que a pessoa consegue registrar no veículo. Cada tentativa é desfeita.
create or replace function pg_temp.registra(p_v uuid, p_org uuid) returns text language plpgsql as $$
declare v text := ''; s text[]; q text[][] := array[
  ['km', format('insert into public.vehicle_odometer_readings(vehicle_id, km, recorded_by) values (%L, 50100, auth.uid())', p_v)],
  ['reg', format('select public.record_maintenance(%L, ''Filtro'', public.br_today(), 50100, ''self'', ''{}'')', p_v)],
  ['comb', format('insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) values (%L, %L, public.br_today(), 50100, ''diesel'', 10, 100)', p_v, p_org)],
  ['check', format('insert into public.vehicle_checklists(vehicle_id, org_id, km, items) values (%L, %L, 50100, ''[{"key":"pneus","label":"Pneus","status":"ok"}]'')', p_v, p_org)],
  ['prazo', format('insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (%L, %L, ''ipva'', ''IPVA'', public.br_today() + 9)', p_v, p_org)]];
begin
  foreach s slice 1 in array q loop
    begin
      execute s[2];
      raise exception 'desfaz' using errcode = 'P0099';
    exception when sqlstate 'P0099' then v := v || s[1] || ' ';
      when insufficient_privilege then null;
      when raise_exception then if sqlerrm !~ 'FORBIDDEN' then raise; end if;
    end;
  end loop;
  return trim(v);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role;
select pg_temp.login('');
insert into auth.users(id, email, raw_user_meta_data) values
 (pg_temp.uid('01'), 'dono@rodada6.local', '{"full_name":"Dono"}'), (pg_temp.uid('02'), 'gestor@rodada6.local', '{"full_name":"Gestor"}'),
 (pg_temp.uid('03'), 'motorista@rodada6.local', '{"full_name":"Motorista"}'), (pg_temp.uid('04'), 'leitura@rodada6.local', '{"full_name":"Leitura"}'),
 (pg_temp.uid('05'), 'fora@rodada6.local', '{"full_name":"Fora"}'), (pg_temp.uid('06'), 'adm@rodada6.local', '{"full_name":"Adm"}'),
 (pg_temp.uid('07'), 'oficina@rodada6.local', '{"full_name":"Oficina"}');
select id as org from public.organizations where owner_id = pg_temp.uid('01') \gset
select public.change_org_plan(:'org', 'fleet');
insert into public.organization_members(org_id, user_id, role) values (:'org', pg_temp.uid('02'), 'manager'), (:'org', pg_temp.uid('03'), 'driver'), (:'org', pg_temp.uid('04'), 'viewer'), (:'org', pg_temp.uid('06'), 'admin');
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'truck', 'Volvo', 'FH', 50000, pg_temp.uid('01')) returning id as dele \gset
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'truck', 'Volvo', 'FH', 50000, pg_temp.uid('01')) returning id as outro \gset
select id as oleo from public.maintenance_catalog where is_active order by sort_order limit 1 \gset
set role authenticated;
select pg_temp.login('01');
select public.assign_vehicle_driver(:'dele', pg_temp.uid('03'), true, public.br_today());
reset role;
insert into public.maintenance_records(vehicle_id, org_id, title, performed_at, km, performer_type, labor_cost_cents, created_by)
select v, :'org', 'Óleo', public.br_today(), 50000, 'self', 12345, pg_temp.uid('01') from unnest(array[:'dele', :'outro']::uuid[]) v;
insert into public.maintenance_record_items(record_id, catalog_id) select id, :'oleo' from public.maintenance_records where org_id = :'org';
insert into public.maintenance_record_parts(record_id, name) select id, 'Filtro' from public.maintenance_records where org_id = :'org';
insert into public.fuel_logs(vehicle_id, org_id, filled_at, km, fuel, quantity, total_cents) select v, :'org', public.br_today(), 50000, 'diesel', 10, 5000 from unnest(array[:'dele', :'outro']::uuid[]) v;
insert into public.vehicle_documents(vehicle_id, org_id, title, storage_path, mime_type, size_bytes) select v, :'org', 'CRLV', :'org' || '/' || v || '/a.pdf', 'application/pdf', 10 from unnest(array[:'dele', :'outro']::uuid[]) v;
insert into storage.objects(bucket_id, name) select 'vehicle-files', :'org' || '/' || v || '/a.pdf' from unnest(array[:'dele', :'outro']::uuid[]) v;
insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) select v, :'org', 'licensing', 'Licenciamento', public.br_today() + 7 from unnest(array[:'dele', :'outro']::uuid[]) v;
insert into public.vehicle_checklists(vehicle_id, org_id, km, items) select v, :'org', 50000, '[{"key":"pneus","label":"Pneus","status":"ok"}]' from unnest(array[:'dele', :'outro']::uuid[]) v;

-- Atendimento de cada veículo: horário proposto com conversa, pedido sem conversa e OS entregue. O pedido 'meu' é do motorista, no veículo do outro.
insert into public.workshops(name, status, created_by) values ('Oficina R6', 'approved', pg_temp.uid('07')) returning id as ws \gset
insert into public.workshop_employees(workshop_id, user_id, role) values (:'ws', pg_temp.uid('07'), 'owner') on conflict do nothing;
create temp table atende(v uuid primary key, proposto uuid, pedido uuid, so uuid, conversa uuid);
create or replace function pg_temp.atendimento(p_v uuid, p_org uuid, p_ws uuid) returns void language plpgsql as $$
declare a uuid; b uuid; s uuid; c uuid;
begin
  set local session_replication_role = replica;
  insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, status, confirmed_start) values (p_v, p_org, p_ws, pg_temp.uid('02'), now() + interval '3 days', 'reschedule_proposed', now() + interval '4 days') returning id into a;
  insert into public.service_orders(workshop_id, vehicle_id, number, status) values (p_ws, p_v, (random() * 1e6)::int + 1, 'delivered') returning id into s;
  set local session_replication_role = default;
  insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start) values (p_v, p_org, p_ws, pg_temp.uid('02'), now() + interval '3 days') returning id into b;
  insert into public.chat_conversations(workshop_id, org_id, vehicle_id, appointment_id) values (p_ws, p_org, p_v, a) returning id into c;
  insert into atende values (p_v, a, b, s, c);
end $$;
select pg_temp.atendimento(:'dele', :'org', :'ws');
select pg_temp.atendimento(:'outro', :'org', :'ws');
set session_replication_role = replica;
insert into public.appointments(vehicle_id, org_id, workshop_id, requested_by, requested_start, status, confirmed_start) values (:'outro', :'org', :'ws', pg_temp.uid('03'), now() + interval '3 days', 'reschedule_proposed', now() + interval '5 days') returning id as meu \gset
set session_replication_role = default;
grant select on atende to authenticated;
-- O que a pessoa responde à oficina pelo veículo. "!" é a recusa que diz o motivo. Cada tentativa é desfeita.
create or replace function pg_temp.responde(p_v uuid) returns text language plpgsql as $$
declare v text := ''; s text[]; n int; t atende; q text[][];
begin
  select * into t from atende where atende.v = p_v;
  q := array[
    ['cancela', format('update public.appointments set status = ''canceled'' where id = %L', t.proposto)],
    ['aceita', format('update public.appointments set status = ''confirmed'' where id = %L', t.proposto)],
    ['abre', format('select public.open_conversation(null, %L)', t.pedido)],
    ['abreos', format('select public.open_conversation(%L, null)', t.so)],
    ['escreve', format('insert into public.chat_messages(conversation_id, sender_id, sender_side, kind, body) values (%L, auth.uid(), ''customer'', ''text'', ''oi'')', t.conversa)],
    ['anexa', format('select 1 / public.workshop_file_access(%L, true)::int', 'chat/' || t.conversa || '/a.png')],
    ['avalia', format('insert into public.reviews(workshop_id, author_id, service_order_id, rating) select workshop_id, auth.uid(), id, 5 from public.service_orders where id = %L', t.so)]];
  foreach s slice 1 in array q loop
    begin
      execute s[2];
      get diagnostics n = row_count;
      if n > 0 then raise exception 'desfaz' using errcode = 'P0099'; end if;
    exception when sqlstate 'P0099' then v := v || s[1] || ' ';
      when division_by_zero then null;
      when insufficient_privilege then if sqlerrm = 'VEHICLE_NOT_ASSIGNED' then v := v || '!' || s[1] || ' '; end if;
    end;
  end loop;
  -- consulta: a conversa que já existe abre e é lida
  if t.conversa is not null and exists (select 1 from public.chat_conversations c where c.id = t.conversa) then
    v := v || case when public.open_conversation(null, t.proposto) = t.conversa then 'lê' else '' end;
  end if;
  return trim(v);
end $$;

-- ===== 1. Matriz de acesso: a regra limita o registro e nunca a consulta =====
create temp table matriz(fase text, pessoa text, veiculo text, le text, registra text, responde text);
grant all on matriz to authenticated;
create or replace function pg_temp.mede(p_fase text, p_dele uuid, p_outro uuid, p_org uuid) returns void language plpgsql as $$
declare u text;
begin
  foreach u in array array['01','02','03','04','05','06'] loop
    perform pg_temp.login(u);
    insert into matriz values (p_fase, u, 'dele', pg_temp.le(p_dele), pg_temp.registra(p_dele, p_org), pg_temp.responde(p_dele)), (p_fase, u, 'outro', pg_temp.le(p_outro), pg_temp.registra(p_outro, p_org), pg_temp.responde(p_outro));
  end loop;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
select pg_temp.mede('desligada', :'dele', :'outro', :'org');
select pg_temp.login('01');
select public.set_drivers_only_assigned(:'org', true);
select pg_temp.mede('ligada', :'dele', :'outro', :'org');
-- o próprio pedido: cancela, mas não aceita o novo horário. Telas recebem a mesma lista do banco.
select pg_temp.login('03');
select pg_temp.assert(public.my_blocked_vehicles(:'org') = array[:'outro']::uuid[], 'lista de veículos só de consulta');
select pg_temp.expect_error(format('update public.appointments set status = ''confirmed'' where id = %L', :'meu'), 'VEHICLE_NOT_ASSIGNED');
update public.appointments set status = 'canceled' where id = :'meu';
select pg_temp.assert((select status = 'canceled' from public.appointments where id = :'meu'), 'cancela o próprio pedido');
select pg_temp.expect_error(format('select public.driver_blocked(%L, %L)', :'org', :'outro'), 'permission denied');
select pg_temp.login('02');
select pg_temp.assert(public.my_blocked_vehicles(:'org') = '{}', 'gestor sem veículo bloqueado');
-- a oficina continua respondendo pelos dois veículos
select pg_temp.login('07');
select pg_temp.assert((select count(*) = 2 from atende a where public.workshop_file_access('chat/' || a.conversa || '/a.png', true) and public.open_conversation(null, a.proposto) = a.conversa), 'oficina na conversa');
do $$ declare t record; begin
  for t in select * from atende loop
    begin
      insert into public.chat_messages(conversation_id, sender_id, sender_side, kind, body) values (t.conversa, auth.uid(), 'workshop', 'text', 'oi');
      update public.appointments set status = 'canceled', response_note = 'Sem peça disponível' where id = t.proposto;
      raise exception 'desfaz' using errcode = 'P0099';
    exception when sqlstate 'P0099' then null; end;
  end loop;
end $$;
reset role;
select pg_temp.login('');
select public.change_org_plan(:'org', 'family');
set role authenticated;
select pg_temp.mede('sem recurso', :'dele', :'outro', :'org');
reset role;
select pg_temp.assert((select count(*) = 36 from matriz), 'matriz completa');
select pg_temp.assert((select count(distinct le) = 1 and min(le) ~ '^v1 reg1 item1 peca1 comb1 doc1 arq1 prazo1 check1 km[1-9]\d* gasto12345$' from matriz where pessoa <> '05'), 'todos os papéis leem os dois veículos por inteiro, com ou sem a regra');
select pg_temp.assert((select bool_and(le = 'v0 reg0 item0 peca0 comb0 doc0 arq0 prazo0 check0 km0 gasto0' and registra = '' and responde = '') from matriz where pessoa = '05'), 'estranho não lê, não registra nem responde');
select pg_temp.assert((select bool_and(registra = 'km reg comb check prazo') from matriz where pessoa in ('01','02','06')), 'titular, administrador e gestor registram em tudo');
select pg_temp.assert((select bool_and(registra = '') from matriz where pessoa = '04'), 'leitura não registra');
select pg_temp.assert((select bool_and(registra = case when fase = 'ligada' and veiculo = 'outro' then '' else 'km reg comb check' end) from matriz where pessoa = '03'), 'motorista: só a regra ligada, com o recurso no plano, limita o registro ao veículo dele');
select pg_temp.login('');
select public.change_org_plan(:'org', 'fleet');

select pg_temp.assert((select bool_and(responde = 'cancela aceita abre abreos escreve anexa avalia lê') from matriz where pessoa in ('01','02','06')), 'gestores respondem à oficina em tudo');
select pg_temp.assert((select bool_and(responde = case when fase = 'ligada' and veiculo = 'outro' then '!cancela !aceita !abre !abreos !escreve !avalia lê' else 'cancela aceita abre abreos escreve anexa avalia lê' end) from matriz where pessoa = '03'), 'motorista: no veículo dos outros só lê, e a recusa diz o motivo');
select pg_temp.assert((select count(distinct responde) = 1 from matriz where pessoa = '04'), 'leitura: a regra não muda nada');

-- ===== 2. Reenvio de e-mail =====
delete from public.notifications;
create temp table casos(nome text primary key, n uuid, d uuid);
-- Aviso de prazo próprio de cada caso, com o e-mail do jeito que o envio deixou.
create or replace function pg_temp.caso(p_nome text, p_n text, p_org uuid, p_v uuid, p_status public.delivery_status default 'failed', p_attempts int default 1, p_age interval default '1 day') returns void
language plpgsql as $$
declare dl uuid; n uuid; d uuid;
begin
  insert into public.vehicle_deadlines(vehicle_id, org_id, kind, title, due_on) values (p_v, p_org, 'other', p_nome, public.br_today() + 7) returning id into dl;
  insert into public.notifications(user_id, org_id, vehicle_id, deadline_id, kind, title, body, dedupe_key, created_at)
  values (pg_temp.uid(p_n), p_org, p_v, dl, 'document_expiring', p_nome, 'x', format('deadline:%s:%s:%s:d7', pg_temp.uid(p_n), dl, public.br_today() + 7), now() - p_age) returning id into n;
  insert into public.notification_deliveries(notification_id, channel, status, attempts, last_attempt_at, created_at) values (n, 'email', p_status, p_attempts, now() - p_age, now() - p_age) returning id into d;
  insert into casos values (p_nome, n, d);
end $$;
insert into public.vehicles(org_id, vehicle_type, make_name, model_name, current_km, created_by) values (:'org', 'car', 'Fiat', 'Uno', 1000, pg_temp.uid('01')) returning id as arquivado \gset
select pg_temp.caso('vale', '01', :'org', :'dele'), pg_temp.caso('motorista', '03', :'org', :'outro'),
  pg_temp.caso('lido', '01', :'org', :'dele'), pg_temp.caso('concluído', '01', :'org', :'dele'), pg_temp.caso('sem e-mail', '02', :'org', :'dele'),
  pg_temp.caso('saiu', '01', :'org', :'dele', 'sent'), pg_temp.caso('sem provedor', '01', :'org', :'dele', 'skipped'), pg_temp.caso('sem resposta', '01', :'org', :'dele', 'pending', 2),
  pg_temp.caso('esgotado', '01', :'org', :'dele', 'failed', 3), pg_temp.caso('antigo', '01', :'org', :'dele', 'failed', 1, '5 days'),
  pg_temp.caso('arquivado', '01', :'org', :'arquivado'), pg_temp.caso('saiu da conta', '06', :'org', :'dele'), pg_temp.caso('só leitura', '04', :'org', :'dele');
update public.notifications set read_at = now() where id = (select n from casos where nome = 'lido');
update public.vehicle_deadlines set completed_at = now() where title = 'concluído';
insert into public.notification_preferences(user_id, email) values (pg_temp.uid('02'), false) on conflict (user_id) do update set email = false;
update public.vehicles set archived_at = now() where id = :'arquivado';
delete from public.organization_members where org_id = :'org' and user_id = pg_temp.uid('06');
-- lembrete de horário e push não são reenviados
insert into public.notifications(user_id, org_id, kind, title, body, dedupe_key) values (pg_temp.uid('01'), :'org', 'appointment', 'Amanhã', 'x', 'appt-reminder:r6') returning id as lembrete \gset
insert into public.notification_deliveries(notification_id, channel, status, attempts, created_at) values (:'lembrete', 'email', 'failed', 1, now() - interval '1 day');
insert into public.notification_deliveries(notification_id, channel, status, attempts, created_at) select n, 'push', 'failed', 1, now() - interval '1 day' from casos where nome = 'vale';

set role service_role;
select now() as inicio \gset
select pg_temp.assert(not exists (select 1 from public.claim_email_retry(now() - interval '2 days')), 'falha desta execução espera a próxima');
create temp table saiu as select t.* from generate_series(1, 6) g cross join lateral (select * from public.claim_email_retry(:'inicio'::timestamptz + g * interval '0')) t;
reset role;
select pg_temp.assert((select array_agg(title order by title) = array['motorista','vale'] from saiu), 'só o que ainda vale, uma vez cada');
select pg_temp.assert((select bool_and(attempt = 2 and noticed_at < now()) from saiu), 'conta a tentativa e devolve o dia do aviso');
select pg_temp.assert((select bool_and(status = 'pending' and attempts = 2) from public.notification_deliveries where id in (select delivery_id from saiu)), 'reservado antes do envio');
-- a tarefa caiu depois da reserva: não repete
select pg_temp.assert(not exists (select 1 from public.claim_email_retry(now() + interval '1 day')), 'reservado sem resposta não sai de novo');
-- falhou de novo: mais uma vez na próxima, e acabou
update public.notification_deliveries set status = 'failed' where id in (select d from casos where nome = 'vale');
select pg_temp.assert(not exists (select 1 from public.claim_email_retry(:'inicio')), 'na mesma execução não tenta outra vez');
select pg_temp.assert((select attempt = 3 from public.claim_email_retry(now() + interval '1 day')), 'terceira e última');
update public.notification_deliveries set status = 'failed' where id in (select d from casos where nome = 'vale');
select pg_temp.assert(not exists (select 1 from public.claim_email_retry(now() + interval '2 days')), 'limite de 3 tentativas');
select pg_temp.assert((select count(*) = 1 from public.notification_deliveries d join casos c on c.d = d.id where c.nome = 'saiu' and d.status = 'sent' and d.attempts = 1), 'enviado intacto');
set role authenticated;
select pg_temp.login('01');
select pg_temp.expect_error('select * from public.claim_email_retry(now())', 'permission denied');
set role anon;
select pg_temp.expect_error('select * from public.claim_email_retry(now())', 'permission denied');
reset role;
select pg_temp.login('');
\echo '  ✓ rodada 6: motorista consulta tudo e registra só no veículo dele, e e-mail que falhou sai uma vez'
