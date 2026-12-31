-- =====================================================================
-- EasyCARe — Rodada 5: um aviso não lido por item e totais do histórico calculados no banco
-- =====================================================================

-- ############ 1. Alertas ############
-- item_key identifica o assunto do aviso para uma pessoa, sem o ciclo nem o gatilho. Sai da chave antiduplicação:
--   maint:<pessoa>:<item do plano>:...   deadline:<pessoa>:<prazo>:...   warranty:<pessoa>:<garantia>:...   cnh:<pessoa>:<conta>:<motorista>:...
create or replace function public.notification_item_key(p_dedupe text) returns text
language sql immutable set search_path = '' as $$
  select case split_part(p_dedupe, ':', 1)
    when 'maint' then array_to_string((string_to_array(p_dedupe, ':'))[1:3], ':')
    when 'deadline' then array_to_string((string_to_array(p_dedupe, ':'))[1:3], ':')
    when 'warranty' then array_to_string((string_to_array(p_dedupe, ':'))[1:3], ':')
    when 'cnh' then array_to_string((string_to_array(p_dedupe, ':'))[1:4], ':')
  end;
$$;
revoke execute on function public.notification_item_key(text) from public, anon, authenticated;

alter table public.notifications add column item_key text;
comment on column public.notifications.item_key is 'Item ou prazo do aviso, por pessoa. Definido pelo banco: no máximo um aviso não lido por item.';
update public.notifications set item_key = public.notification_item_key(dedupe_key) where public.notification_item_key(dedupe_key) is not null;

-- Avisos já acumulados: fica não lido só o mais recente de cada item, e nenhum quando o item já foi resolvido.
update public.notifications n set read_at = now()
 where n.read_at is null and n.item_key is not null and exists (
   select 1 from public.notifications x where x.item_key = n.item_key and (x.created_at, x.id) > (n.created_at, n.id));
update public.notifications n set read_at = now()
 where n.read_at is null and n.item_key like 'maint:%' and not exists (
   select 1 from public.maintenance_schedules s
    where s.id = n.schedule_id and s.is_enabled and starts_with(n.dedupe_key, n.item_key || ':' || s.cycle_key || ':'));
update public.notifications n set read_at = now()
 where n.read_at is null and n.item_key like 'deadline:%' and not exists (
   select 1 from public.vehicle_deadlines d
    where d.id = n.deadline_id and d.completed_at is null and d.canceled_at is null and starts_with(n.dedupe_key, n.item_key || ':' || d.due_on || ':'));
update public.notifications n set read_at = now()
 where n.read_at is null and n.item_key like 'cnh:%' and not exists (
   select 1 from public.driver_licenses l
    where l.org_id = n.org_id and l.user_id::text = n.data ->> 'driver_id' and starts_with(n.dedupe_key, n.item_key || ':' || l.expires_on || ':'));

create unique index uq_notifications_unread_item on public.notifications(item_key) where read_at is null and item_key is not null;
create index idx_notifications_item on public.notifications(item_key, created_at desc) where item_key is not null;
create index idx_notifications_unread_schedule on public.notifications(schedule_id) where read_at is null and schedule_id is not null;
create index idx_notifications_unread_deadline on public.notifications(deadline_id) where read_at is null and deadline_id is not null;

-- O aviso novo substitui o não lido anterior da mesma pessoa e do mesmo item. O anterior continua na lista, como lido.
-- Aviso repetido (dedupe_key) falha na inserção e desfaz também esta marcação.
-- Aviso de um ciclo que já passou (serviço, prazo ou CNH mudou enquanto a tarefa diária rodava) não é gravado: o INSERT
-- não devolve linha e nada é enviado. O "for share" faz a mudança do ciclo esperar, e ela resolve o que entrou antes.
create or replace function public.tg_notification_replace() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_cycle text; s public.maintenance_schedules;
begin
  new.item_key := public.notification_item_key(new.dedupe_key);
  if new.item_key is null then return new; end if;
  -- Uma inserção por item de cada vez: a segunda enxerga a primeira e a substitui.
  perform pg_advisory_xact_lock(hashtextextended(new.item_key, 0));
  if new.schedule_id is not null then
    select * into s from public.maintenance_schedules where id = new.schedule_id for share;
    if s.is_enabled and not exists (
      select 1 from public.maintenance_records r join public.maintenance_record_items i on i.record_id = r.id
       where r.vehicle_id = s.vehicle_id and i.catalog_id = s.catalog_id and r.voided_at is null and (r.performed_at, r.km) > (s.baseline_date, s.baseline_km)) then
      v_cycle := s.cycle_key;
    end if;
  elsif new.deadline_id is not null then
    select d.due_on::text into v_cycle from public.vehicle_deadlines d where d.id = new.deadline_id and d.completed_at is null and d.canceled_at is null for share;
  elsif new.item_key like 'cnh:%' then
    select l.expires_on::text into v_cycle from public.driver_licenses l where l.org_id = new.org_id and l.user_id::text = new.data ->> 'driver_id' for share;
  else
    v_cycle := split_part(new.dedupe_key, ':', 4); -- garantia: a data não muda
  end if;
  if v_cycle is null or not starts_with(new.dedupe_key || ':', new.item_key || ':' || v_cycle || ':') then return null; end if;
  if new.read_at is null then
    update public.notifications set read_at = now() where item_key = new.item_key and user_id = new.user_id and read_at is null;
  end if;
  return new;
end $$;
create trigger trg_notification_replace before insert on public.notifications
  for each row execute function public.tg_notification_replace();

-- A pessoa só marca como lido. Texto, destinatário e chaves do aviso são do sistema.
revoke update on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

-- O ciclo voltou ao que era (serviço anulado, data corrigida de volta, item religado): o último aviso dele volta a ficar
-- não lido, se ainda valer, para quem continua na conta. É a mesma linha: nada é reenviado por e-mail ou push.
-- p_subject completa a item_key depois da pessoa; o gatilho do aviso está no fim da dedupe_key (d15, km500, overdue:2).
create or replace function public.reopen_alerts(p_kind text, p_subject text, p_org uuid, p_cycle text, p_days int, p_km int, p_overdue boolean) returns void
language sql security definer set search_path = '' as $$
  update public.notifications n set read_at = null
    from public.organization_members m
   cross join lateral (
     select x.id, x.item_key, substr(x.dedupe_key, length(x.item_key || ':' || p_cycle || ':') + 1) as code
       from public.notifications x
      where x.item_key = p_kind || ':' || m.user_id || ':' || p_subject and x.user_id = m.user_id
        and starts_with(x.dedupe_key, x.item_key || ':' || p_cycle || ':')
      order by x.created_at desc, x.id desc limit 1) l
   where m.org_id = p_org and n.id = l.id
     and (m.role in ('owner','admin','manager') or (p_kind <> 'cnh' and m.role = 'driver') or (p_kind = 'cnh' and split_part(p_subject, ':', 2) = m.user_id::text))
     and case when l.code like 'overdue:%' then p_overdue
              when l.code ~ '^d[0-9]+$' then p_days <= substr(l.code, 2)::int
              when l.code ~ '^km[0-9]+$' then p_km <= substr(l.code, 3)::int end
     and not exists (select 1 from public.notifications u where u.item_key = l.item_key and u.read_at is null);
$$;
create or replace function public.reopen_schedule_alerts(p_schedule uuid) returns void
language sql security definer set search_path = '' as $$
  select public.reopen_alerts('maint', s.id::text, v.org_id, s.cycle_key, s.remaining_days, s.remaining_km, s.status = 'overdue')
    from public.maintenance_schedules s join public.vehicles v on v.id = s.vehicle_id
   where s.id = p_schedule and s.is_enabled and s.cycle_key is not null and v.archived_at is null;
$$;

-- Serviço registrado (pela pessoa ou pela oficina) resolve os avisos do item para todos da conta.
-- Se já houver outro igual ou mais novo, a última realização não muda e nada é resolvido.
create or replace function public.tg_record_item_resolves() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.maintenance_records;
begin
  select * into r from public.maintenance_records where id = new.record_id;
  if r.voided_at is not null or exists (
    select 1 from public.maintenance_records o join public.maintenance_record_items i on i.record_id = o.id
     where o.vehicle_id = r.vehicle_id and i.catalog_id = new.catalog_id and o.id <> r.id and o.voided_at is null
       and (o.performed_at, o.km) >= (r.performed_at, r.km)) then
    return null;
  end if;
  update public.notifications n set read_at = now()
    from public.maintenance_schedules s
   where s.vehicle_id = r.vehicle_id and s.catalog_id = new.catalog_id and n.schedule_id = s.id and n.read_at is null;
  return null;
end $$;
create trigger trg_record_item_resolves after insert on public.maintenance_record_items
  for each row execute function public.tg_record_item_resolves();

-- Anulado antes de a previsão ser recalculada: o ciclo gravado nunca mudou, então o aviso volta aqui.
-- No caso comum o recálculo devolve o ciclo antigo e tg_schedule_resolves cuida disso.
create or replace function public.tg_record_void_reopens() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.reopen_schedule_alerts(s.id)
    from public.maintenance_record_items i join public.maintenance_schedules s on s.vehicle_id = new.vehicle_id and s.catalog_id = i.catalog_id
   where i.record_id = new.id and (new.performed_at, new.km) > (s.baseline_date, s.baseline_km) and s.baseline_record_id is distinct from new.id
     and not exists (
       select 1 from public.maintenance_records o join public.maintenance_record_items oi on oi.record_id = o.id
        where o.vehicle_id = new.vehicle_id and oi.catalog_id = i.catalog_id and o.voided_at is null and (o.performed_at, o.km) > (s.baseline_date, s.baseline_km));
  return null;
end $$;
create trigger trg_record_void_reopens after update on public.maintenance_records
  for each row when (old.voided_at is null and new.voided_at is not null) execute function public.tg_record_void_reopens();

-- O ciclo muda ao registrar, anular ou trocar o intervalo: o aviso do ciclo anterior perde o sentido, e o do ciclo restaurado volta.
create or replace function public.tg_schedule_resolves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications set read_at = now() where schedule_id = new.id and read_at is null;
  perform public.reopen_schedule_alerts(new.id);
  return null;
end $$;
create trigger trg_schedule_resolves after update on public.maintenance_schedules
  for each row when (old.cycle_key is distinct from new.cycle_key or old.is_enabled <> new.is_enabled)
  execute function public.tg_schedule_resolves();

-- Prazo concluído, renovado, cancelado ou com a data corrigida. Prazo fechado não reabre; a data pode voltar à anterior.
create or replace function public.tg_deadline_resolves() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_days int := new.due_on - public.br_today();
begin
  update public.notifications set read_at = now() where deadline_id = new.id and read_at is null;
  if new.completed_at is null and new.canceled_at is null then
    perform public.reopen_alerts('deadline', new.id::text, new.org_id, new.due_on::text, v_days, null, v_days < 0);
  end if;
  return null;
end $$;
create trigger trg_deadline_resolves after update on public.vehicle_deadlines
  for each row when (new.completed_at is not null or new.canceled_at is not null or old.due_on <> new.due_on)
  execute function public.tg_deadline_resolves();

-- CNH renovada ou retirada: resolve o aviso do motorista e o dos gestores.
create or replace function public.tg_license_resolves() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_days int;
begin
  if tg_op = 'UPDATE' and new.expires_on = old.expires_on then return null; end if;
  update public.notifications set read_at = now()
   where org_id = old.org_id and read_at is null and item_key like 'cnh:%' and data ->> 'driver_id' = old.user_id::text;
  if tg_op = 'UPDATE' then
    v_days := new.expires_on - public.br_today();
    perform public.reopen_alerts('cnh', new.org_id || ':' || new.user_id, new.org_id, new.expires_on::text, v_days, null, v_days < 0);
  end if;
  return null;
end $$;
create trigger trg_license_resolves after update or delete on public.driver_licenses
  for each row execute function public.tg_license_resolves();

revoke execute on function public.tg_notification_replace(), public.tg_record_item_resolves(), public.tg_schedule_resolves(),
  public.tg_deadline_resolves(), public.tg_license_resolves(), public.tg_record_void_reopens(), public.reopen_schedule_alerts(uuid),
  public.reopen_alerts(text,text,uuid,text,int,int,boolean) from public, anon, authenticated;

-- ############ 3. Totais do histórico ############
-- Mesmos filtros da tela e do CSV. Roda com as permissões de quem chama: o RLS decide o que entra na soma.
create or replace function public.history_totals(
  p_org uuid, p_vehicle uuid default null, p_from date default null, p_to date default null, p_system public.vehicle_system default null, p_q text default null)
returns table(records int, voided int, total_cents bigint)
language sql stable security invoker set search_path = '' as $$
  select count(*)::int, count(r.voided_at)::int, coalesce(sum(r.total_cost_cents) filter (where r.voided_at is null), 0)::bigint
    from public.maintenance_records r
   where r.org_id = p_org
     and (p_vehicle is null or r.vehicle_id = p_vehicle)
     and (p_from is null or r.performed_at >= p_from)
     and (p_to is null or r.performed_at <= p_to)
     and (p_q is null or r.title ilike '%' || p_q || '%')
     and (p_system is null or exists (
       select 1 from public.maintenance_record_items i join public.maintenance_catalog c on c.id = i.catalog_id
        where i.record_id = r.id and c.system = p_system));
$$;
revoke execute on function public.history_totals(uuid,uuid,date,date,public.vehicle_system,text) from public, anon;
grant execute on function public.history_totals(uuid,uuid,date,date,public.vehicle_system,text) to authenticated;

-- A política chamava is_org_member para cada linha (0,15 ms cada, segundos em contas grandes). As contas da pessoa são lidas
-- uma vez por consulta, com a mesma regra: membro da conta e segunda etapa em dia. O acesso da oficina continua por veículo.
create or replace function public.my_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.org_id), '{}') from public.organization_members m where m.user_id = auth.uid() and public.mfa_ok();
$$;
revoke execute on function public.my_org_ids() from public, anon;
grant execute on function public.my_org_ids() to authenticated;
alter policy records_select on public.maintenance_records
  using (org_id = any ((select public.my_org_ids())::uuid[]) or public.workshop_has_grant(vehicle_id, 'history'));
alter policy record_items_select on public.maintenance_record_items using (exists (
  select 1 from public.maintenance_records r where r.id = record_id
    and (r.org_id = any ((select public.my_org_ids())::uuid[]) or public.workshop_has_grant(r.vehicle_id, 'history'))));

-- As listas da oficina cortavam em 500 garantias (as vigentes ficavam de fora) e 300 veículos, sem avisar. A paginação é da tela.
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;
select pg_temp.patch('public.workshop_warranties(uuid,text)', E'g.created_at desc\n   limit 500;', 'g.created_at desc, g.id;');
select pg_temp.patch('public.workshop_vehicles(uuid,text,uuid)', 'order by l.created_at desc limit 300;', 'order by l.created_at desc, v.id;');
