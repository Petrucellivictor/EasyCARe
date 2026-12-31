-- =====================================================================
-- EasyCARe — Rodada 3: km de registro anulado, horário proposto e vínculo do orçamento
-- =====================================================================

-- ############ 1. Quilometragem que veio de um registro anulado ############
-- A leitura nasce na mesma transação do registro, então km e created_at iguais dizem de onde ela veio
-- (vale também para o que já existe). Devolve uma linha só quando a km atual do veículo ainda é a do
-- registro anulado. O aviso termina com a correção, com outro registro válido na mesma km ou com uma leitura
-- igual feita por quem pode corrigir; motorista repetindo o número não o encerra.
-- previous_km é a que valia antes, sem contar leituras de outros registros anulados.
-- Só informa: quem corrige é correct_odometer, com motivo. Roda com o RLS de quem chama.
create or replace function public.voided_km(p_record uuid) returns table (km int, previous_km int)
language sql stable set search_path = '' as $$
  with rec as (
    select m.vehicle_id, m.km, m.created_at from public.maintenance_records m where m.id = p_record and m.voided_at is not null
    union all
    select f.vehicle_id, f.km, f.created_at from public.fuel_logs f where f.id = p_record and f.voided_at is not null),
  veh as (
    select rec.*, v.org_id, c.id as correction_id, c.created_at as corrected_at
      from rec join public.vehicles v on v.id = rec.vehicle_id and v.current_km = rec.km
      left join lateral (select o.id, o.created_at from public.vehicle_odometer_readings o where o.vehicle_id = v.id and o.is_correction order by o.id desc limit 1) c on true),
  cur as (
    select veh.*, o.id from veh join public.vehicle_odometer_readings o
        on o.vehicle_id = veh.vehicle_id and o.km = veh.km and o.created_at = veh.created_at and not o.is_correction and o.id > coalesce(veh.correction_id, 0)
     where not exists (select 1 from public.vehicle_odometer_readings n join public.organization_members b on b.user_id = n.recorded_by and b.org_id = veh.org_id
                        where n.vehicle_id = veh.vehicle_id and n.km = veh.km and n.id > o.id and b.role in ('owner','admin','manager'))
       -- registro anterior à última correção não conta: a correção já disse que aquela km estava errada
       and not exists (select 1 from public.maintenance_records m where m.vehicle_id = veh.vehicle_id and m.voided_at is null and m.km = veh.km and m.created_at > coalesce(veh.corrected_at, '-infinity'))
       and not exists (select 1 from public.fuel_logs f where f.vehicle_id = veh.vehicle_id and f.voided_at is null and f.km = veh.km and f.created_at > coalesce(veh.corrected_at, '-infinity'))
     order by o.id limit 1)
  select cur.km, (
    select max(o.km) from public.vehicle_odometer_readings o
     where o.vehicle_id = cur.vehicle_id and o.id < cur.id and o.id >= coalesce(cur.correction_id, 0)
       and (o.is_correction or not (
             exists (select 1 from public.maintenance_records m where m.vehicle_id = o.vehicle_id and m.voided_at is not null and m.km = o.km and m.created_at = o.created_at)
          or exists (select 1 from public.fuel_logs f where f.vehicle_id = o.vehicle_id and f.voided_at is not null and f.km = o.km and f.created_at = o.created_at))))
    from cur;
$$;
revoke execute on function public.voided_km(uuid) from public, anon;
grant execute on function public.voided_km(uuid) to authenticated;

-- ############ 3. Oficina troca ou cancela o horário proposto ############
-- Igual à versão de 20261230000500, e a oficina pode propor outro horário ou cancelar com motivo enquanto espera
-- o cliente. A vaga antiga fica livre porque workshop_busy olha só o confirmed_start atual.
create or replace function public.tg_appointment_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ws boolean; v_org boolean; v_ok boolean := false; v_shop public.workshops; v_start timestamptz; v_again boolean;
begin
  if tg_op = 'INSERT' then
    select * into v_shop from public.workshops where id = new.workshop_id and status = 'approved';
    if not found then raise exception 'WORKSHOP_NOT_AVAILABLE'; end if;
    if new.requested_start <= now() then raise exception 'APPOINTMENT_IN_PAST'; end if;
    if exists (select 1 from unnest(new.service_ids) i
               where not exists (select 1 from public.workshop_services s where s.id = i and s.workshop_id = new.workshop_id and s.is_active)) then
      raise exception 'SERVICE_INVALID';
    end if;
    new.status := 'requested'; new.confirmed_start := null; new.response_note := null;
    new.duration_minutes := public.workshop_services_duration(new.workshop_id, new.service_ids);
    if public.has_opening_hours(v_shop.opening_hours) and not exists (
      select 1 from public.workshop_slots(new.workshop_id, (new.requested_start at time zone 'America/Sao_Paulo')::date, 1, new.service_ids) s
       where s.starts_at = new.requested_start) then
      raise exception 'SLOT_UNAVAILABLE';
    end if;
    return new;
  end if;

  if new.vehicle_id <> old.vehicle_id or new.org_id <> old.org_id or new.workshop_id <> old.workshop_id
     or new.requested_by <> old.requested_by or new.requested_start <> old.requested_start
     or new.duration_minutes <> old.duration_minutes or new.service_ids <> old.service_ids then
    raise exception 'APPOINTMENT_IMMUTABLE';
  end if;
  if auth.uid() is not null and (new.description is distinct from old.description or new.catalog_ids <> old.catalog_ids
     or new.contact_name is distinct from old.contact_name or new.contact_phone is distinct from old.contact_phone
     or (new.response_note is distinct from old.response_note and not public.is_workshop_member(new.workshop_id))) then
    raise exception 'APPOINTMENT_IMMUTABLE';
  end if;
  -- proposta trocada antes da resposta do cliente: passa pelas mesmas regras de uma proposta nova
  v_again := auth.uid() is not null and old.status = 'reschedule_proposed' and new.status = old.status and new.confirmed_start is distinct from old.confirmed_start;
  if new.status = old.status and not v_again then
    if new.confirmed_start is distinct from old.confirmed_start then raise exception 'APPOINTMENT_INVALID_TRANSITION'; end if;
    return new;
  end if;
  if auth.uid() is null then return new; end if; -- service role / tarefas internas

  v_ws  := public.is_workshop_member(new.workshop_id);
  v_org := public.is_org_member(new.org_id, array['owner','admin','manager','driver']::public.org_role[]);

  -- oficina
  if v_ws and (
       (old.status = 'requested' and new.status in ('confirmed','declined','reschedule_proposed'))
    or (old.status = 'confirmed' and new.status in ('completed','no_show','canceled'))
    or (old.status = 'reschedule_proposed' and new.status in ('reschedule_proposed','canceled'))
  ) then v_ok := true; end if;
  -- cliente
  if v_org and (
       (old.status in ('requested','reschedule_proposed','confirmed') and new.status = 'canceled')
    or (old.status = 'reschedule_proposed' and new.status = 'confirmed')
  ) then v_ok := true; end if;
  if not v_ok then raise exception 'APPOINTMENT_INVALID_TRANSITION' using errcode = '42501'; end if;
  -- cancelamento pela oficina exige motivo novo: a observação que já estava lá não serve
  if old.status in ('reschedule_proposed','confirmed') and new.status = 'canceled' and not v_org
     and (new.response_note is not distinct from old.response_note or char_length(trim(coalesce(new.response_note, ''))) < 5) then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  if new.status = 'reschedule_proposed' then
    if new.confirmed_start is null or new.confirmed_start <= now() then raise exception 'APPOINTMENT_PROPOSAL_REQUIRED'; end if;
  elsif new.status = 'confirmed' and old.status = 'requested' then
    if new.confirmed_start is not null and new.confirmed_start <> old.requested_start then raise exception 'APPOINTMENT_TIME_CHANGED'; end if;
    new.confirmed_start := old.requested_start;
  elsif new.status = 'confirmed' and old.status = 'reschedule_proposed' then
    -- cliente aceita exatamente o horário proposto: quem envia outro viu uma proposta que já mudou
    if new.confirmed_start is distinct from old.confirmed_start then raise exception 'APPOINTMENT_PROPOSAL_CHANGED' using errcode = 'P0001'; end if;
  elsif new.confirmed_start is distinct from old.confirmed_start then
    raise exception 'APPOINTMENT_INVALID_TRANSITION';
  end if;

  -- Capacidade: vale para oficina com horário configurado. A linha da oficina é
  -- travada para duas confirmações simultâneas não ocuparem a mesma vaga.
  if new.status in ('confirmed','reschedule_proposed') then
    select * into v_shop from public.workshops where id = new.workshop_id for update;
    v_start := new.confirmed_start;
    if public.has_opening_hours(v_shop.opening_hours)
       and public.workshop_busy(new.workshop_id, v_start, v_start + make_interval(mins => new.duration_minutes), new.id) >= v_shop.bays then
      raise exception 'SLOT_FULL';
    end if;
  end if;
  return new;
end $$;

-- O motivo e a observação ficam em cada evento: response_note guarda só o último texto.
create or replace function public.tg_appointment_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.confirmed_start is distinct from old.confirmed_start then
    insert into public.appointment_events(appointment_id, actor_id, from_status, to_status, proposed_start, note)
    values (new.id, auth.uid(), case when tg_op = 'UPDATE' then old.status end, new.status, new.confirmed_start,
            case when tg_op = 'UPDATE' and new.response_note is distinct from old.response_note then new.response_note end);
  end if;
  return new;
end $$;

-- A conversa também avisa quando só o horário proposto muda.
create or replace function public.tg_appointment_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_conv uuid; v_when text; v_msg text;
begin
  if new.status = old.status and not (new.status = 'reschedule_proposed' and new.confirmed_start is distinct from old.confirmed_start) then return new; end if;
  select id into v_conv from public.chat_conversations where appointment_id = new.id;
  if v_conv is null then return new; end if;
  v_when := to_char(coalesce(new.confirmed_start, new.requested_start) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI');
  v_msg := case new.status
    when 'confirmed' then 'Agendamento confirmado para ' || v_when || '.'
    when 'reschedule_proposed' then case when old.status = new.status then 'A oficina mudou o horário proposto para ' else 'A oficina propôs outro horário: ' end || v_when || '.'
    when 'declined' then 'A oficina não pôde aceitar o agendamento.'
    when 'canceled' then 'Agendamento cancelado.'
    when 'no_show' then 'A oficina registrou que o veículo não compareceu.' end;
  if v_msg is not null then perform public.chat_system_message(v_conv, v_msg); end if;
  return new;
end $$;
drop trigger trg_appointment_chat on public.appointments;
create trigger trg_appointment_chat after update of status, confirmed_start on public.appointments
  for each row execute function public.tg_appointment_chat();

-- ############ 5. Item do plano do serviço pedido, guardado no vínculo ############
-- A trava da entrega lia o cadastro atual da oficina: trocar o item do serviço depois da recusa a contornava.
alter table public.service_order_items add column requested_catalog_id uuid references public.maintenance_catalog(id);
comment on column public.service_order_items.requested_catalog_id is 'Item do plano do serviço pedido no momento do vínculo. Definido pelo banco.';

-- Itens existentes: o cadastro de hoje é a melhor informação que há. Os gatilhos recusariam mexer em item decidido.
alter table public.service_order_items disable trigger user;
update public.service_order_items i set requested_catalog_id = w.catalog_id
  from public.service_orders s, public.workshop_services w
 where s.id = i.service_order_id and w.id = i.requested_service_id and w.workshop_id = s.workshop_id and w.catalog_id is not null;
alter table public.service_order_items enable trigger user;

create or replace function public.tg_so_item_requested_service() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- o valor enviado por quem chama nunca vale
  if tg_op = 'UPDATE' and new.requested_service_id is not distinct from old.requested_service_id and new.service_order_id = old.service_order_id then
    new.requested_catalog_id := old.requested_catalog_id;
    return new;
  end if;
  new.requested_catalog_id := null;
  if new.requested_service_id is null then return new; end if;
  if not exists (
    select 1 from public.service_orders s join public.appointments a on a.id = s.appointment_id
     where s.id = new.service_order_id and new.requested_service_id = any (a.service_ids)) then
    raise exception 'REQUESTED_SERVICE_INVALID' using errcode = 'P0001';
  end if;
  select w.catalog_id into new.requested_catalog_id from public.workshop_services w join public.service_orders s on s.workshop_id = w.workshop_id
   where w.id = new.requested_service_id and s.id = new.service_order_id;
  return new;
end $$;
drop trigger trg_so_item_requested_service on public.service_order_items;
create trigger trg_so_item_requested_service before insert or update on public.service_order_items
  for each row execute function public.tg_so_item_requested_service();

-- Ajusta um trecho de função já publicada sem repetir o corpo inteiro. Falha se o trecho mudou.
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;
-- Recusado bloqueia pelos dois itens do plano. Só o item escolhido numa linha aprovada libera: é o que o cliente vê e
-- entra em quote_fingerprint; o do serviço pedido ele não vê, então nunca libera.
select pg_temp.patch('public.deliver_service_order(uuid,integer,uuid[],text[])',
  'from public.service_order_items i left join public.workshop_services w on w.id = i.requested_service_id and w.workshop_id = v_so.workshop_id
       cross join lateral (values (i.catalog_id), (w.catalog_id)) as x(catalog_id)',
  'from public.service_order_items i cross join lateral (values (i.catalog_id, true), (i.requested_catalog_id, false)) as x(catalog_id, seen)');
select pg_temp.patch('public.deliver_service_order(uuid,integer,uuid[],text[])', 'select x.catalog_id, i.approval_status', 'select x.catalog_id, x.seen, i.approval_status');
select pg_temp.patch('public.deliver_service_order(uuid,integer,uuid[],text[])', 'where y.ok and y.catalog_id', 'where y.ok and y.seen and y.catalog_id');
-- mesma regra de requestStatus (src/lib/workshop-requested.ts)
select pg_temp.patch('public.so_unlinked_requests(uuid,uuid[])',
  'svc.catalog_id as service_catalog
      from public.service_order_items i left join svc on svc.id = i.requested_service_id where',
  'i.requested_catalog_id as service_catalog
      from public.service_order_items i where');
select pg_temp.patch('public.so_unlinked_requests(uuid,uuid[])',
  'or (exists (select 1 from item where not ok and q.catalog_id in (catalog_id, service_catalog))
                       and not exists (select 1 from item where ok and service_catalog = q.catalog_id))))',
  'or exists (select 1 from item where not ok and q.catalog_id in (catalog_id, service_catalog))))');
