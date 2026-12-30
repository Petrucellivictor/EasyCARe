-- =====================================================================
-- EasyCARe — 0018 Oficina completa: conversas em tempo real, perfil com
-- horários e fotos, vagas por horário, fotos de agendamento e checklist,
-- assinatura do cliente, garantias com anexos e relatórios.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Conversas
-- ---------------------------------------------------------------------
alter table public.chat_messages
  alter column sender_id drop not null,
  add column sender_side     text check (sender_side in ('customer','workshop','system')),
  add column attachment_name text check (char_length(attachment_name) <= 160),
  add column attachment_mime text check (char_length(attachment_mime) <= 100),
  add column meta            jsonb not null default '{}'::jsonb;

-- De que lado veio cada mensagem antiga (quem é da equipe fala pela oficina).
update public.chat_messages m
   set sender_side = case when exists (
         select 1 from public.chat_conversations c
           join public.workshop_employees e on e.workshop_id = c.workshop_id and e.user_id = m.sender_id
          where c.id = m.conversation_id) then 'workshop' else 'customer' end;
alter table public.chat_messages alter column sender_side set not null;
alter table public.chat_messages add constraint chat_sender_matches_side
  check ((sender_side = 'system') = (sender_id is null));

-- Uma conversa por OS e uma por agendamento: junta duplicadas criadas por corrida.
with keep as (
  select id, first_value(id) over (partition by service_order_id order by created_at, id) as main
    from public.chat_conversations where service_order_id is not null
)
update public.chat_messages m set conversation_id = k.main from keep k where m.conversation_id = k.id and k.id <> k.main;
delete from public.chat_conversations c using (
  select id, first_value(id) over (partition by service_order_id order by created_at, id) as main
    from public.chat_conversations where service_order_id is not null) k
 where c.id = k.id and k.id <> k.main;
create unique index uq_conv_service_order on public.chat_conversations(service_order_id) where service_order_id is not null;
create unique index uq_conv_appointment on public.chat_conversations(appointment_id) where appointment_id is not null;
create index idx_conv_workshop on public.chat_conversations(workshop_id);
create index idx_conv_org on public.chat_conversations(org_id);
create index idx_chat_unread on public.chat_messages(conversation_id, sender_side) where read_at is null;

-- Conversas só nascem por open_conversation (confere OS/agendamento e as duas partes).
drop policy conv_insert on public.chat_conversations;

create or replace function public.chat_is_closed(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when s.id is not null then s.status = 'canceled'
    when a.id is not null then a.status in ('declined','canceled','no_show')
    else false end
  from public.chat_conversations c
  left join public.service_orders s on s.id = c.service_order_id
  left join public.appointments a on a.id = c.appointment_id
  where c.id = p_conv;
$$;

-- Regras de quem envia. O lado (cliente ou oficina) é conferido no banco; mensagens
-- de sistema e cartões de orçamento só pelas funções internas.
create or replace function public.tg_chat_message_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_conv public.chat_conversations; v_ws boolean; v_org boolean;
  v_internal boolean := coalesce(current_setting('easycare.chat_internal', true), '') = 'on';
begin
  new.read_at := null;
  new.created_at := clock_timestamp();
  if v_internal and new.sender_side = 'system' then return new; end if;
  if new.sender_side = 'system' or new.kind = 'system' or (new.kind = 'quote' and not v_internal) then
    raise exception 'CHAT_KIND_RESERVED' using errcode = '42501';
  end if;
  select * into v_conv from public.chat_conversations where id = new.conversation_id;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  v_ws := exists (select 1 from public.workshop_employees e where e.workshop_id = v_conv.workshop_id and e.user_id = new.sender_id and e.is_active);
  v_org := exists (select 1 from public.organization_members o where o.org_id = v_conv.org_id and o.user_id = new.sender_id);
  if new.sender_side is null then
    new.sender_side := case when v_ws then 'workshop' else 'customer' end;
  end if;
  if (new.sender_side = 'workshop' and not v_ws) or (new.sender_side = 'customer' and not v_org) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if public.chat_is_closed(v_conv.id) then raise exception 'CHAT_CLOSED'; end if;
  if new.kind = 'text' then
    if coalesce(trim(new.body), '') = '' then raise exception 'CHAT_EMPTY'; end if;
    new.attachment_path := null; new.attachment_name := null; new.attachment_mime := null;
  elsif new.kind in ('image','document') then
    if new.attachment_path is null or new.attachment_path not like 'chat/' || v_conv.id || '/%' or new.attachment_path like '%..%' then
      raise exception 'CHAT_ATTACHMENT_INVALID';
    end if;
  end if;
  if new.kind <> 'quote' then new.meta := '{}'::jsonb; end if;
  if (select count(*) from public.chat_messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute') >= 40 then
    raise exception 'CHAT_RATE_LIMIT';
  end if;
  return new;
end $$;
create trigger trg_chat_message_rules before insert on public.chat_messages
  for each row execute function public.tg_chat_message_rules();
create index idx_chat_messages_sender on public.chat_messages(sender_id, created_at);

-- Mensagem enviada não muda: só a leitura pode ser preenchida, uma vez.
create or replace function public.tg_chat_message_immutable() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') or old.read_at is not null or new.read_at is null then
    raise exception 'CHAT_IMMUTABLE';
  end if;
  return new;
end $$;
create trigger trg_chat_message_immutable before update on public.chat_messages
  for each row execute function public.tg_chat_message_immutable();

-- Abre (ou devolve) a conversa da OS ou do agendamento. A conversa iniciada no
-- agendamento continua a mesma quando a OS é aberta.
create or replace function public.open_conversation(p_so uuid default null, p_appointment uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_so public.service_orders; v_ap public.appointments; v_org uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_so is null and p_appointment is not null then
    select * into v_ap from public.appointments where id = p_appointment;
    if not found or not (public.is_workshop_member(v_ap.workshop_id) or public.is_org_member(v_ap.org_id)) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    select id into v_id from public.chat_conversations where appointment_id = p_appointment;
    if v_id is not null then return v_id; end if;
    select id into p_so from public.service_orders where appointment_id = p_appointment order by created_at limit 1;
    if p_so is null then
      if v_ap.status not in ('requested','reschedule_proposed','confirmed') then raise exception 'CHAT_CLOSED'; end if;
      insert into public.chat_conversations(workshop_id, org_id, vehicle_id, appointment_id)
      values (v_ap.workshop_id, v_ap.org_id, v_ap.vehicle_id, v_ap.id)
      on conflict do nothing returning id into v_id;
      return coalesce(v_id, (select id from public.chat_conversations where appointment_id = p_appointment));
    end if;
  end if;
  select * into v_so from public.service_orders where id = p_so;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  v_org := public.vehicle_org(v_so.vehicle_id);
  if not (public.is_workshop_member(v_so.workshop_id) or public.is_org_member(v_org)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select id into v_id from public.chat_conversations where service_order_id = p_so;
  if v_id is not null then return v_id; end if;
  update public.chat_conversations set service_order_id = p_so
   where appointment_id = v_so.appointment_id and service_order_id is null returning id into v_id;
  if v_id is not null then return v_id; end if;
  insert into public.chat_conversations(workshop_id, org_id, vehicle_id, service_order_id)
  values (v_so.workshop_id, v_org, v_so.vehicle_id, p_so)
  on conflict do nothing returning id into v_id;
  return coalesce(v_id, (select id from public.chat_conversations where service_order_id = p_so));
end $$;

-- Leitura: cada lado marca apenas o que o outro lado enviou.
create or replace function public.mark_chat_read(p_conv uuid, p_side text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_conv public.chat_conversations; v_n int;
begin
  select * into v_conv from public.chat_conversations where id = p_conv;
  if not found or p_side not in ('customer','workshop')
     or (p_side = 'workshop' and not public.is_workshop_member(v_conv.workshop_id))
     or (p_side = 'customer' and not public.is_org_member(v_conv.org_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.chat_messages set read_at = now()
   where conversation_id = p_conv and read_at is null
     and sender_side = case p_side when 'workshop' then 'customer' else 'workshop' end;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Versão por OS (0017), agora pelo lado gravado na mensagem.
create or replace function public.mark_conversation_read(p_so uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_conv public.chat_conversations; v_n int := 0;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into v_conv from public.chat_conversations where service_order_id = p_so;
  if not found then return 0; end if;
  if public.is_workshop_member(v_conv.workshop_id) then return public.mark_chat_read(v_conv.id, 'workshop'); end if;
  if public.is_org_member(v_conv.org_id) then v_n := public.mark_chat_read(v_conv.id, 'customer'); return v_n; end if;
  raise exception 'FORBIDDEN' using errcode = '42501';
end $$;

-- Lista de conversas de um lado, com última mensagem e não lidas. Placa e modelo
-- aparecem para a oficina só com OS dela ou autorização ativa.
create or replace function public.chat_inbox(p_side text, p_scope uuid)
returns table (
  id uuid, workshop_id uuid, workshop_name text, customer_name text,
  vehicle_id uuid, vehicle_type public.vehicle_type, make_name text, model_name text, model_year int, plate text,
  service_order_id uuid, so_number int, so_status public.service_order_status,
  appointment_id uuid, appointment_status public.appointment_status, appointment_start timestamptz,
  last_kind text, last_body text, last_side text, last_at timestamptz, unread int, is_closed boolean
) language plpgsql stable security definer set search_path = '' as $$
begin
  if p_side = 'workshop' then
    if not public.is_workshop_member(p_scope) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  elsif p_side = 'customer' then
    if not public.is_org_member(p_scope) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  else raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
  select c.id, w.id, w.name, coalesce(cu.name, a.contact_name, 'Cliente'),
         v.id, v.vehicle_type,
         case when x.ok then v.make_name end, case when x.ok then v.model_name end,
         case when x.ok then v.model_year::int end, case when x.ok then v.plate end,
         s.id, s.number, s.status, a.id, a.status, coalesce(a.confirmed_start, a.requested_start),
         m.kind, m.body, m.sender_side, coalesce(m.created_at, c.created_at),
         (select count(*)::int from public.chat_messages u where u.conversation_id = c.id and u.read_at is null
             and u.sender_side = case p_side when 'workshop' then 'customer' else 'workshop' end),
         coalesce(public.chat_is_closed(c.id), false)
    from public.chat_conversations c
    join public.workshops w on w.id = c.workshop_id
    join public.vehicles v on v.id = c.vehicle_id
    left join public.service_orders s on s.id = c.service_order_id
    left join public.appointments a on a.id = c.appointment_id
    left join public.workshop_customers cu on cu.id = s.customer_id
    cross join lateral (select p_side = 'customer' or s.id is not null or public.workshop_has_grant(v.id, 'basic') as ok) x
    left join lateral (select mm.kind, mm.body, mm.sender_side, mm.created_at from public.chat_messages mm
                        where mm.conversation_id = c.id order by mm.created_at desc limit 1) m on true
   where (p_side = 'workshop' and c.workshop_id = p_scope) or (p_side = 'customer' and c.org_id = p_scope)
   order by coalesce(m.created_at, c.created_at) desc
   limit 200;
end $$;

-- Primeiro nome de quem escreveu, só para quem participa da conversa.
create or replace function public.chat_sender_names(p_conv uuid)
returns table (user_id uuid, first_name text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.chat_conversations c where c.id = p_conv
                 and (public.is_workshop_member(c.workshop_id) or public.is_org_member(c.org_id))) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query select distinct p.id, split_part(trim(coalesce(p.full_name, '')), ' ', 1)
    from public.chat_messages m join public.profiles p on p.id = m.sender_id where m.conversation_id = p_conv;
end $$;

-- Cartão de orçamento na conversa: retrato dos valores no momento do envio.
create or replace function public.share_quote(p_so uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_conv uuid; v_id uuid; v_n int; v_pending int; v_total bigint; v_pend_total bigint;
begin
  select * into v_so from public.service_orders where id = p_so;
  if not found or not public.is_workshop_member(v_so.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select count(*), count(*) filter (where approval_status = 'pending'),
         coalesce(sum(round(quantity * unit_price_cents)), 0),
         coalesce(sum(round(quantity * unit_price_cents)) filter (where approval_status = 'pending'), 0)
    into v_n, v_pending, v_total, v_pend_total
    from public.service_order_items where service_order_id = p_so and approval_status <> 'rejected';
  if v_n = 0 then raise exception 'QUOTE_EMPTY'; end if;
  v_conv := public.open_conversation(p_so, null);
  perform set_config('easycare.chat_internal', 'on', true);
  insert into public.chat_messages(conversation_id, sender_id, sender_side, kind, body, meta)
  values (v_conv, auth.uid(), 'workshop', 'quote', 'Orçamento da OS ' || v_so.number,
          jsonb_build_object('service_order_id', p_so, 'number', v_so.number, 'items', v_n, 'pending', v_pending,
                             'total_cents', greatest(v_total - v_so.discount_cents, 0), 'pending_cents', v_pend_total))
  returning id into v_id;
  perform set_config('easycare.chat_internal', 'off', true);
  return v_id;
end $$;

create or replace function public.chat_system_message(p_conv uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('easycare.chat_internal', 'on', true);
  insert into public.chat_messages(conversation_id, sender_id, sender_side, kind, body) values (p_conv, null, 'system', 'system', p_body);
  perform set_config('easycare.chat_internal', 'off', true);
end $$;
revoke all on function public.chat_system_message(uuid, text) from public, anon, authenticated;

create or replace function public.so_status_label(p public.service_order_status)
returns text language sql immutable set search_path = '' as $$
  select case p
    when 'scheduled' then 'agendada' when 'awaiting_dropoff' then 'aguardando entrega do veículo' when 'received' then 'veículo recebido'
    when 'diagnosing' then 'em diagnóstico' when 'awaiting_approval' then 'aguardando aprovação do orçamento' when 'awaiting_parts' then 'aguardando peças'
    when 'in_service' then 'em execução' when 'testing' then 'em teste' when 'completed' then 'serviço concluído'
    when 'ready_for_pickup' then 'pronto para retirada' when 'delivered' then 'veículo entregue' when 'canceled' then 'cancelada' end;
$$;

-- Mudanças da OS e do agendamento entram na conversa já existente.
create or replace function public.tg_so_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_conv uuid;
begin
  if tg_op = 'INSERT' then
    if new.appointment_id is null then return new; end if;
    update public.chat_conversations set service_order_id = new.id
     where appointment_id = new.appointment_id and service_order_id is null returning id into v_conv;
    if v_conv is not null then
      perform public.chat_system_message(v_conv, 'Veículo recebido. A OS ' || new.number || ' foi aberta e a conversa continua por aqui.');
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    select id into v_conv from public.chat_conversations where service_order_id = new.id;
    if v_conv is not null then
      perform public.chat_system_message(v_conv, 'OS ' || new.number || ': ' || public.so_status_label(new.status) || '.');
    end if;
  end if;
  return new;
end $$;
create trigger trg_so_chat after insert or update of status on public.service_orders
  for each row execute function public.tg_so_chat();

create or replace function public.tg_appointment_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_conv uuid; v_when text; v_msg text;
begin
  if new.status = old.status then return new; end if;
  select id into v_conv from public.chat_conversations where appointment_id = new.id;
  if v_conv is null then return new; end if;
  v_when := to_char(coalesce(new.confirmed_start, new.requested_start) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI');
  v_msg := case new.status
    when 'confirmed' then 'Agendamento confirmado para ' || v_when || '.'
    when 'reschedule_proposed' then 'A oficina propôs outro horário: ' || v_when || '.'
    when 'declined' then 'A oficina não pôde aceitar o agendamento.'
    when 'canceled' then 'Agendamento cancelado.'
    when 'no_show' then 'A oficina registrou que o veículo não compareceu.' end;
  if v_msg is not null then perform public.chat_system_message(v_conv, v_msg); end if;
  return new;
end $$;
create trigger trg_appointment_chat after update of status on public.appointments
  for each row execute function public.tg_appointment_chat();

-- Tempo real (Supabase Realtime, postgres_changes sob RLS). Num Postgres puro
-- (testes) a publicação não existe e este bloco não faz nada.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Perfil da oficina: horários, capacidade e fotos
-- ---------------------------------------------------------------------
-- Formato: {"mon":[["08:00","12:00"],["13:00","18:00"]], ...}. Dia ausente = fechado.
create or replace function public.valid_opening_hours(p jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; d jsonb; r jsonb; prev text; a text; b text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  for k, d in select * from jsonb_each(p) loop
    if k not in ('mon','tue','wed','thu','fri','sat','sun') or jsonb_typeof(d) <> 'array' or jsonb_array_length(d) > 3 then return false; end if;
    prev := '00:00';
    for r in select * from jsonb_array_elements(d) loop
      if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 2 then return false; end if;
      a := r ->> 0; b := r ->> 1;
      if a is null or b is null or a !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or b !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' then return false; end if;
      if a >= b or a < prev then return false; end if;
      prev := b;
    end loop;
  end loop;
  return true;
end $$;
update public.workshops set opening_hours = '{}'::jsonb where not public.valid_opening_hours(opening_hours);
alter table public.workshops
  add constraint workshops_opening_hours_valid check (public.valid_opening_hours(opening_hours)),
  add constraint workshops_location_pair check ((latitude is null) = (longitude is null)) not valid,
  add column bays smallint not null default 1 check (bays between 1 and 50);

create or replace function public.has_opening_hours(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_each(p) e where jsonb_typeof(e.value) = 'array' and jsonb_array_length(e.value) > 0);
$$;

create or replace function public.workshop_day_hours(p_hours jsonb, p_day date)
returns table (opens time, closes time) language sql immutable set search_path = '' as $$
  select (r ->> 0)::time, (r ->> 1)::time
    from jsonb_array_elements(coalesce(p_hours -> (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from p_day)::int + 1], '[]'::jsonb)) r;
$$;

create or replace function public.workshop_is_open(p_hours jsonb, p_at timestamptz default now())
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.workshop_day_hours(p_hours, (p_at at time zone 'America/Sao_Paulo')::date) h
                  where (p_at at time zone 'America/Sao_Paulo')::time >= h.opens and (p_at at time zone 'America/Sao_Paulo')::time < h.closes);
$$;

create table public.workshop_photos (
  id          uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  path        text not null unique,
  caption     text check (char_length(caption) <= 120),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index idx_workshop_photos on public.workshop_photos(workshop_id, created_at);
alter table public.workshop_photos enable row level security;
create policy ws_photos_select on public.workshop_photos for select to authenticated using (
  exists (select 1 from public.workshops w where w.id = workshop_id and w.status = 'approved') or public.is_workshop_member(workshop_id)
);
create policy ws_photos_insert on public.workshop_photos for insert to authenticated with check (
  created_by = auth.uid() and public.is_workshop_member(workshop_id, array['owner','manager']::public.workshop_role[])
);
create policy ws_photos_delete on public.workshop_photos for delete to authenticated using (
  public.is_workshop_member(workshop_id, array['owner','manager']::public.workshop_role[])
);
create or replace function public.tg_workshop_photo_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.workshops where id = new.workshop_id for update;
  if new.path not like 'gallery/' || new.workshop_id || '/%' or new.path like '%..%' then raise exception 'FILE_PATH_INVALID'; end if;
  if (select count(*) from public.workshop_photos where workshop_id = new.workshop_id) >= 12 then raise exception 'WORKSHOP_PHOTO_LIMIT'; end if;
  return new;
end $$;
create trigger trg_workshop_photo_rules before insert on public.workshop_photos
  for each row execute function public.tg_workshop_photo_rules();

-- Texto sem acento e em minúsculas para busca.
create or replace function public.fold_text(p text)
returns text language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
$$;

-- Diretório. A posição do usuário só é usada para calcular a distância desta consulta.
create or replace function public.search_workshops(
  p_uf text default null, p_city text default null, p_type public.vehicle_type default null, p_q text default null,
  p_min_rating numeric default null, p_open_now boolean default false, p_lat double precision default null, p_lng double precision default null
) returns table (
  id uuid, name text, city text, state text, district text, description text, specialties text[], vehicle_types public.vehicle_type[],
  opening_hours jsonb, is_demo boolean, avg_rating numeric, review_count int, photo_path text, has_location boolean, distance_km numeric
) language plpgsql stable security definer set search_path = '' as $$
declare v_q text := public.fold_text(trim(coalesce(p_q, ''))); v_city text := public.fold_text(trim(coalesce(p_city, '')));
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  return query
  select w.id, w.name, w.city, w.state::text, w.district, w.description, w.specialties, w.vehicle_types, w.opening_hours, w.is_demo,
         r.avg_rating, coalesce(r.review_count, 0), ph.path, w.latitude is not null and w.longitude is not null,
         case when p_lat is not null and p_lng is not null and w.latitude is not null and w.longitude is not null then
           round((2 * 6371 * asin(least(1, sqrt(
             power(sin(radians(w.latitude - p_lat) / 2), 2)
             + cos(radians(p_lat)) * cos(radians(w.latitude)) * power(sin(radians(w.longitude - p_lng) / 2), 2)))))::numeric, 1) end as dist
    from public.workshops w
    left join (select x.workshop_id, x.avg_rating, x.review_count from public.workshop_ratings() x) r on r.workshop_id = w.id
    left join lateral (select p.path from public.workshop_photos p where p.workshop_id = w.id order by p.created_at limit 1) ph on true
   where w.status = 'approved'
     and (coalesce(trim(p_uf), '') = '' or w.state = upper(trim(p_uf)))
     and (v_city = '' or strpos(public.fold_text(w.city), v_city) > 0)
     and (p_type is null or p_type = any (w.vehicle_types))
     and (p_min_rating is null or r.avg_rating >= p_min_rating)
     and (not coalesce(p_open_now, false) or public.workshop_is_open(w.opening_hours, now()))
     and (v_q = '' or strpos(public.fold_text(w.name || ' ' || coalesce(w.description, '') || ' ' || array_to_string(w.specialties, ' ') || ' ' || array_to_string(w.certifications, ' ')), v_q) > 0
          or exists (select 1 from public.workshop_services s where s.workshop_id = w.id and s.is_active and strpos(public.fold_text(s.name || ' ' || coalesce(s.description, '')), v_q) > 0))
   order by dist nulls last, r.avg_rating desc nulls last, w.name
   limit 60;
end $$;

-- ---------------------------------------------------------------------
-- 3. Agendamento por vaga e fotos do problema
-- ---------------------------------------------------------------------
alter table public.appointments
  add column service_ids      uuid[] not null default '{}',
  add column duration_minutes int not null default 60 check (duration_minutes between 15 and 14400);

-- Duração dos serviços escolhidos (60 min quando a oficina não informou).
create or replace function public.workshop_services_duration(p_ws uuid, p_services uuid[])
returns int language sql stable security definer set search_path = '' as $$
  select least(greatest(coalesce(sum(coalesce(s.duration_minutes, 60)), 60), 15), 14400)::int
    from public.workshop_services s where s.workshop_id = p_ws and s.is_active and s.id = any (coalesce(p_services, '{}'));
$$;

-- Maior número de atendimentos ao mesmo tempo dentro do intervalo.
create or replace function public.workshop_busy(p_ws uuid, p_start timestamptz, p_end timestamptz, p_exclude uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  with a as (
    select coalesce(x.confirmed_start, x.requested_start) as st,
           coalesce(x.confirmed_start, x.requested_start) + make_interval(mins => x.duration_minutes) as en
      from public.appointments x
     where x.workshop_id = p_ws and x.status in ('confirmed','reschedule_proposed','completed') and x.id is distinct from p_exclude
       and coalesce(x.confirmed_start, x.requested_start) < p_end
       and coalesce(x.confirmed_start, x.requested_start) + make_interval(mins => x.duration_minutes) > p_start
  ), points as (select p_start as t union select st from a where st > p_start)
  select coalesce(max((select count(*) from a where a.st <= points.t and a.en > points.t)), 0)::int from points;
$$;
revoke all on function public.workshop_busy(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;

-- Horários com vaga, de 30 em 30 minutos, dentro do funcionamento. Serviço mais
-- longo que o período aberto só começa na abertura.
create or replace function public.workshop_slots(p_ws uuid, p_from date, p_days int default 14, p_services uuid[] default '{}')
returns table (starts_at timestamptz, free int) language plpgsql stable security definer set search_path = '' as $$
declare v_ws public.workshops; v_dur int; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into v_ws from public.workshops w where w.id = p_ws and w.status = 'approved';
  if not found then return; end if;
  v_dur := public.workshop_services_duration(p_ws, p_services);
  return query
  with days as (
    select greatest(p_from, v_today) + g as d from generate_series(0, least(greatest(p_days, 1), 31) - 1) g
     where greatest(p_from, v_today) + g <= v_today + 180
  ), iv as (
    select d + h.opens as o, d + h.closes as c from days cross join lateral public.workshop_day_hours(v_ws.opening_hours, d) h
  ), s as (
    select (o + make_interval(mins => 30 * n)) at time zone 'America/Sao_Paulo' as st
      from iv cross join lateral generate_series(0, 47) n
     where o + make_interval(mins => 30 * n + v_dur) <= c
        or (n = 0 and o + make_interval(mins => v_dur) > c)
  ), f as (
    select s.st, v_ws.bays - public.workshop_busy(p_ws, s.st, s.st + make_interval(mins => v_dur)) as fr from s where s.st > now()
  )
  select f.st, f.fr from f where f.fr > 0 order by f.st;
end $$;

create or replace function public.tg_appointment_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ws boolean; v_org boolean; v_ok boolean := false; v_shop public.workshops; v_start timestamptz;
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
  if new.status = old.status then
    if new.confirmed_start is distinct from old.confirmed_start then raise exception 'APPOINTMENT_INVALID_TRANSITION'; end if;
    return new;
  end if;
  if auth.uid() is null then return new; end if; -- service role / tarefas internas

  v_ws  := public.is_workshop_member(new.workshop_id);
  v_org := public.is_org_member(new.org_id);

  -- oficina
  if v_ws and (
       (old.status = 'requested' and new.status in ('confirmed','declined','reschedule_proposed'))
    or (old.status = 'confirmed' and new.status in ('completed','no_show','canceled'))
  ) then v_ok := true; end if;
  -- cliente
  if v_org and (
       (old.status in ('requested','reschedule_proposed','confirmed') and new.status = 'canceled')
    or (old.status = 'reschedule_proposed' and new.status = 'confirmed')
  ) then v_ok := true; end if;
  if not v_ok then raise exception 'APPOINTMENT_INVALID_TRANSITION' using errcode = '42501'; end if;

  if new.status = 'reschedule_proposed' then
    if new.confirmed_start is null or new.confirmed_start <= now() then raise exception 'APPOINTMENT_PROPOSAL_REQUIRED'; end if;
  elsif new.status = 'confirmed' and old.status = 'requested' then
    new.confirmed_start := coalesce(new.confirmed_start, old.requested_start);
  elsif new.status = 'confirmed' and old.status = 'reschedule_proposed' then
    new.confirmed_start := old.confirmed_start;   -- cliente aceita exatamente o horário proposto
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

create table public.appointment_photos (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  path           text not null unique,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index idx_appointment_photos on public.appointment_photos(appointment_id);
alter table public.appointment_photos enable row level security;
create policy appt_photos_select on public.appointment_photos for select to authenticated using (
  exists (select 1 from public.appointments a where a.id = appointment_id and (public.is_org_member(a.org_id) or public.is_workshop_member(a.workshop_id)))
);
create policy appt_photos_insert on public.appointment_photos for insert to authenticated with check (
  created_by = auth.uid() and exists (select 1 from public.appointments a where a.id = appointment_id and a.requested_by = auth.uid())
);
create or replace function public.tg_appointment_photo_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.appointments where id = new.appointment_id for update;
  if new.path not like 'appointment/' || new.appointment_id || '/%' or new.path like '%..%' then raise exception 'FILE_PATH_INVALID'; end if;
  if (select count(*) from public.appointment_photos where appointment_id = new.appointment_id) >= 5 then raise exception 'APPOINTMENT_PHOTO_LIMIT'; end if;
  return new;
end $$;
create trigger trg_appointment_photo_rules before insert on public.appointment_photos
  for each row execute function public.tg_appointment_photo_rules();

-- ---------------------------------------------------------------------
-- 4. Checklists: fotos e assinatura
-- ---------------------------------------------------------------------
alter table public.checklists add column signer_name text check (char_length(signer_name) <= 120);

create table public.checklist_photos (
  id           uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  path         text not null unique,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index idx_checklist_photos on public.checklist_photos(checklist_id);
alter table public.checklist_photos enable row level security;
create policy checklist_photos_select on public.checklist_photos for select to authenticated using (
  exists (select 1 from public.checklists c join public.service_orders s on s.id = c.service_order_id
          where c.id = checklist_id and (public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id))))
);
create policy checklist_photos_write on public.checklist_photos for insert to authenticated with check (
  created_by = auth.uid() and exists (select 1 from public.checklists c join public.service_orders s on s.id = c.service_order_id
          where c.id = checklist_id and public.is_workshop_member(s.workshop_id))
);
create policy checklist_photos_delete on public.checklist_photos for delete to authenticated using (
  exists (select 1 from public.checklists c join public.service_orders s on s.id = c.service_order_id
          where c.id = checklist_id and public.is_workshop_member(s.workshop_id))
);
create trigger trg_checklist_photo_lock before insert or update or delete on public.checklist_photos
  for each row execute function public.tg_checklist_item_lock();

create or replace function public.tg_checklist_photo_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_so uuid; v_path text;
begin
  select service_order_id into v_so from public.checklists where id = new.checklist_id for update;
  if tg_table_name = 'checklist_items' then v_path := to_jsonb(new) ->> 'photo_path'; else v_path := to_jsonb(new) ->> 'path'; end if;
  if v_path is not null and (v_path not like 'checklist/' || v_so || '/%' or v_path like '%..%') then raise exception 'FILE_PATH_INVALID'; end if;
  if tg_table_name = 'checklist_photos'
     and (select count(*) from public.checklist_photos where checklist_id = new.checklist_id) >= 8 then raise exception 'CHECKLIST_PHOTO_LIMIT'; end if;
  return new;
end $$;
create trigger trg_checklist_photo_rules before insert on public.checklist_photos
  for each row execute function public.tg_checklist_photo_rules();
create trigger trg_checklist_item_photo before insert or update of photo_path on public.checklist_items
  for each row execute function public.tg_checklist_photo_rules();

-- Assinatura e nome também só pela função de confirmação do cliente.
create or replace function public.tg_checklist_lock() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('easycare.checklist_confirm', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.customer_confirmed_at := null; new.customer_confirmed_by := null; new.signature_path := null; new.signer_name := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.customer_confirmed_at is distinct from old.customer_confirmed_at
                           or new.customer_confirmed_by is distinct from old.customer_confirmed_by
                           or new.signature_path is distinct from old.signature_path
                           or new.signer_name is distinct from old.signer_name) then
    raise exception 'CHECKLIST_CONFIRM_VIA_FUNCTION';
  end if;
  if old.customer_confirmed_at is not null then raise exception 'CHECKLIST_LOCKED'; end if;
  return coalesce(new, old);
end $$;

drop function public.confirm_checklist(uuid);
create function public.confirm_checklist(p_checklist uuid, p_signature_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_vehicle uuid; v_so uuid; v_done timestamptz;
begin
  select s.vehicle_id, s.id, c.customer_confirmed_at into v_vehicle, v_so, v_done
    from public.checklists c join public.service_orders s on s.id = c.service_order_id where c.id = p_checklist for update of c;
  if v_vehicle is null or not public.is_org_member(public.vehicle_org(v_vehicle)) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_done is not null then raise exception 'CHECKLIST_LOCKED'; end if;
  if p_signature_path is not null and (p_signature_path not like 'signature/' || v_so || '/%' or p_signature_path like '%..%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'workshop-files' and o.name = p_signature_path)) then
    raise exception 'FILE_PATH_INVALID';
  end if;
  perform set_config('easycare.checklist_confirm', 'on', true);
  update public.checklists set customer_confirmed_at = now(), customer_confirmed_by = auth.uid(), signature_path = p_signature_path,
         signer_name = (select left(p.full_name, 120) from public.profiles p where p.id = auth.uid())
   where id = p_checklist;
  perform set_config('easycare.checklist_confirm', 'off', true);
end $$;

-- OS nasce no começo do fluxo: sem isto, um INSERT direto poderia criar uma OS já "entregue".
create or replace function public.tg_so_insert_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and new.status not in ('scheduled','awaiting_dropoff','received') then raise exception 'SO_INVALID_START'; end if;
  return new;
end $$;
create trigger trg_so_insert_guard before insert on public.service_orders
  for each row execute function public.tg_so_insert_guard();

-- ---------------------------------------------------------------------
-- 5. Garantias
-- ---------------------------------------------------------------------
alter table public.warranties add column service_order_id uuid references public.service_orders(id) on delete set null;
update public.warranties w set service_order_id = i.service_order_id from public.service_order_items i where i.id = w.service_order_item_id;
create index idx_warranties_workshop on public.warranties(workshop_id, warranty_until);
create index idx_warranties_until on public.warranties(warranty_until) where warranty_until is not null;

-- Garantia em nome de oficina só pela própria oficina e ligada a uma OS dela.
drop policy warranties_insert on public.warranties;
create policy warranties_insert on public.warranties for insert to authenticated with check (
  created_by = auth.uid() and (
    (workshop_id is null and public.can_log_vehicle(vehicle_id))
    or (workshop_id is not null and public.is_workshop_member(workshop_id)
        and exists (select 1 from public.service_orders s where s.id = warranties.service_order_id
                    and s.workshop_id = warranties.workshop_id and s.vehicle_id = warranties.vehicle_id and s.status <> 'canceled')))
);

create table public.warranty_files (
  id          uuid primary key default gen_random_uuid(),
  warranty_id uuid not null references public.warranties(id) on delete cascade,
  kind        text not null check (kind in ('invoice','photo')),
  path        text not null unique,
  name        text check (char_length(name) <= 160),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index idx_warranty_files on public.warranty_files(warranty_id);
alter table public.warranty_files enable row level security;
create policy warranty_files_select on public.warranty_files for select to authenticated using (
  exists (select 1 from public.warranties w where w.id = warranty_id
          and (public.is_org_member(public.vehicle_org(w.vehicle_id)) or (w.workshop_id is not null and public.is_workshop_member(w.workshop_id))))
);
create policy warranty_files_insert on public.warranty_files for insert to authenticated with check (
  created_by = auth.uid() and exists (select 1 from public.warranties w where w.id = warranty_id and w.workshop_id is not null and public.is_workshop_member(w.workshop_id))
);
create or replace function public.tg_warranty_file_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.warranties where id = new.warranty_id for update;
  if new.path not like 'warranty/' || new.warranty_id || '/%' or new.path like '%..%' then raise exception 'FILE_PATH_INVALID'; end if;
  if (select count(*) from public.warranty_files where warranty_id = new.warranty_id) >= 6 then raise exception 'WARRANTY_FILE_LIMIT'; end if;
  return new;
end $$;
create trigger trg_warranty_file_rules before insert on public.warranty_files
  for each row execute function public.tg_warranty_file_rules();

-- Garantias dadas pela oficina, com o veículo que ela atendeu. O km atual do cliente
-- só entra na conta enquanto houver autorização ativa.
create or replace function public.workshop_warranties(p_ws uuid, p_q text default null)
returns table (
  id uuid, part_name text, manufacturer text, reference text, lot_number text, installed_at date, warranty_until date, km_limit int, conditions text,
  service_order_id uuid, so_number int, customer_name text, make_name text, model_name text, plate text, km_reached boolean, state text, files int
) language plpgsql stable security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'America/Sao_Paulo')::date; v_q text := public.fold_text(trim(coalesce(p_q, '')));
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select g.id, g.part_name, g.manufacturer, g.reference, g.lot_number, g.installed_at, g.warranty_until, g.km_limit, g.conditions,
         s.id, s.number, c.name, v.make_name, v.model_name, v.plate, k.hit,
         case when g.warranty_until < v_today or k.hit then 'expired' when g.warranty_until <= v_today + 30 then 'expiring' else 'active' end,
         (select count(*)::int from public.warranty_files f where f.warranty_id = g.id)
    from public.warranties g
    join public.vehicles v on v.id = g.vehicle_id
    left join public.service_orders s on s.id = g.service_order_id
    left join public.workshop_customers c on c.id = s.customer_id
    cross join lateral (select coalesce(g.km_limit is not null and public.workshop_has_grant(v.id, 'basic') and v.current_km >= g.km_limit, false) as hit) k
   where g.workshop_id = p_ws
     and (v_q = '' or strpos(public.fold_text(concat_ws(' ', g.part_name, g.manufacturer, g.reference, g.lot_number, c.name, v.make_name, v.model_name, v.plate, 'os ' || s.number)), v_q) > 0)
   order by g.warranty_until nulls last, g.created_at desc
   limit 500;
end $$;

-- ---------------------------------------------------------------------
-- 6. Veículos atendidos e relatórios
-- ---------------------------------------------------------------------
create or replace function public.workshop_vehicles(p_ws uuid, p_q text default null, p_vehicle uuid default null)
returns table (
  vehicle_id uuid, vehicle_type public.vehicle_type, make_name text, model_name text, model_year int, plate text, customer_name text, customer_phone text,
  orders int, open_orders int, last_order_id uuid, last_number int, last_status public.service_order_status, last_at timestamptz, has_access boolean
) language plpgsql stable security definer set search_path = '' as $$
declare v_q text := public.fold_text(trim(coalesce(p_q, '')));
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select v.id, v.vehicle_type, v.make_name, v.model_name, v.model_year::int, v.plate, c.name, c.phone,
         t.n, t.o, l.id, l.number, l.status, l.created_at, public.workshop_has_grant(v.id, 'basic')
    from (select s.vehicle_id as vid, count(*)::int as n, count(*) filter (where s.status not in ('delivered','canceled'))::int as o
            from public.service_orders s where s.workshop_id = p_ws and (p_vehicle is null or s.vehicle_id = p_vehicle) group by s.vehicle_id) t
    join public.vehicles v on v.id = t.vid
    cross join lateral (select s.id, s.number, s.status, s.created_at, s.customer_id from public.service_orders s
                         where s.workshop_id = p_ws and s.vehicle_id = t.vid order by s.created_at desc limit 1) l
    left join public.workshop_customers c on c.id = l.customer_id
   where v_q = '' or strpos(public.fold_text(concat_ws(' ', v.make_name, v.model_name, v.plate, c.name)), v_q) > 0
   order by l.created_at desc limit 300;
end $$;

-- Indicadores do período para responsável e gerentes.
create or replace function public.workshop_insights(p_ws uuid, p_days int default 90)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 730)); v_out jsonb;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_workshop_member(p_ws, array['owner','manager']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  with done as (
    select s.id, s.technician_id, s.customer_id, s.created_at, h.at
      from public.service_orders s
      join lateral (select max(x.created_at) as at from public.service_order_status_history x where x.service_order_id = s.id and x.to_status = 'delivered') h on true
     where s.workshop_id = p_ws and s.status = 'delivered'
  ), period as (select * from done where at >= v_since),
  items as (
    select p.technician_id, p.id as so, i.kind, trim(i.description) as description, i.quantity, round(i.quantity * i.unit_price_cents) as cents
      from period p join public.service_order_items i on i.service_order_id = p.id and i.approval_status = 'approved'
  ), tech as (
    select p.technician_id, count(*)::int as delivered, round(avg(extract(epoch from (p.at - p.created_at)) / 3600)::numeric, 1) as avg_hours,
           coalesce((select sum(i.cents) from items i where i.kind = 'labor' and i.technician_id is not distinct from p.technician_id), 0)::bigint as labor_cents
      from period p group by p.technician_id
  ), cust as (
    select c.id, c.name, (select count(*) from done d where d.customer_id = c.id)::int as total, max(p.at) as last_at
      from period p join public.workshop_customers c on c.id = p.customer_id group by c.id, c.name
  ), ap as (
    select e.to_status, exists (select 1 from public.workshop_employees w where w.workshop_id = p_ws and w.user_id = e.actor_id) as by_ws
      from public.appointment_events e join public.appointments a on a.id = e.appointment_id
     where a.workshop_id = p_ws and e.created_at >= v_since and e.from_status is not null and e.from_status is distinct from e.to_status
  )
  select jsonb_build_object(
    'delivered', (select count(*) from period),
    'technicians', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(pr.full_name, 'Sem técnico definido'), 'delivered', t.delivered, 'avg_hours', t.avg_hours, 'labor_cents', t.labor_cents) order by t.delivered desc)
                               from tech t left join public.profiles pr on pr.id = t.technician_id), '[]'::jsonb),
    'parts', coalesce((select jsonb_agg(x order by x.cents desc) from (select description as name, sum(quantity) as quantity, sum(cents)::bigint as cents, count(distinct so)::int as orders
                               from items where kind = 'part' group by description order by sum(cents) desc limit 15) x), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(x order by x.cents desc) from (select description as name, sum(cents)::bigint as cents, count(distinct so)::int as orders
                               from items where kind = 'labor' group by description order by sum(cents) desc limit 8) x), '[]'::jsonb),
    'customers', (select jsonb_build_object('served', count(*), 'returning', count(*) filter (where total > 1)) from cust),
    'returning', coalesce((select jsonb_agg(x order by x.total desc, x.last_at desc) from (select name, total, last_at from cust where total > 1 order by total desc, last_at desc limit 10) x), '[]'::jsonb),
    'appointments', (select jsonb_build_object(
        'requested', (select count(*) from public.appointments a where a.workshop_id = p_ws and a.created_at >= v_since),
        'canceled_by_customer', count(*) filter (where to_status = 'canceled' and not by_ws),
        'canceled_by_workshop', count(*) filter (where to_status = 'canceled' and by_ws),
        'declined', count(*) filter (where to_status = 'declined'), 'no_show', count(*) filter (where to_status = 'no_show')) from ap),
    'warranties', (select jsonb_build_object('active', count(*) filter (where g.warranty_until is null or g.warranty_until >= v_today),
        'expiring', count(*) filter (where g.warranty_until between v_today and v_today + 30)) from public.warranties g where g.workshop_id = p_ws),
    'items', (select jsonb_build_object('approved', count(*) filter (where i.approval_status = 'approved'), 'rejected', count(*) filter (where i.approval_status = 'rejected'))
        from public.service_order_items i join public.service_orders s on s.id = i.service_order_id where s.workshop_id = p_ws),
    'pipeline', coalesce((select jsonb_object_agg(z.status, z.n) from (select s.status, count(*) as n from public.service_orders s where s.workshop_id = p_ws group by s.status) z), '{}'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- 7. Arquivos privados da oficina (bucket próprio)
-- Caminho: {tipo}/{id}/{uuid}-{arquivo}
--   chat/{conversa}, appointment/{agendamento}, checklist/{OS}, signature/{OS},
--   warranty/{garantia}, gallery/{oficina}
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('workshop-files', 'workshop-files', false, 15728640,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.workshop_file_access(p_name text, p_write boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_parts text[] := string_to_array(p_name, '/'); v_id uuid;
begin
  if auth.uid() is null or cardinality(v_parts) <> 3 then return false; end if;
  v_id := public.try_uuid(v_parts[2]);
  if v_id is null then return false; end if;
  case v_parts[1]
    when 'chat' then
      return exists (select 1 from public.chat_conversations c where c.id = v_id
                     and (public.is_org_member(c.org_id) or public.is_workshop_member(c.workshop_id)));
    when 'appointment' then
      return exists (select 1 from public.appointments a where a.id = v_id
                     and case when p_write then a.requested_by = auth.uid() and a.status = 'requested'
                              else public.is_org_member(a.org_id) or public.is_workshop_member(a.workshop_id) end);
    when 'checklist' then
      return exists (select 1 from public.service_orders s where s.id = v_id
                     and case when p_write then public.is_workshop_member(s.workshop_id) and s.status not in ('delivered','canceled')
                              else public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id)) end);
    when 'signature' then
      return exists (select 1 from public.service_orders s where s.id = v_id
                     and (public.is_org_member(public.vehicle_org(s.vehicle_id)) or (not p_write and public.is_workshop_member(s.workshop_id))));
    when 'warranty' then
      return exists (select 1 from public.warranties w where w.id = v_id
                     and ((w.workshop_id is not null and public.is_workshop_member(w.workshop_id))
                          or (not p_write and public.is_org_member(public.vehicle_org(w.vehicle_id)))));
    when 'gallery' then
      return case when p_write then public.is_workshop_member(v_id, array['owner','manager']::public.workshop_role[])
                  else public.is_workshop_member(v_id) or exists (select 1 from public.workshops w where w.id = v_id and w.status = 'approved') end;
    else return false;
  end case;
end $$;

create policy workshop_files_select on storage.objects for select to authenticated using (
  bucket_id = 'workshop-files' and public.workshop_file_access(name, false)
);
create policy workshop_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'workshop-files' and public.workshop_file_access(name, true)
);
-- Só a galeria pode ser apagada pela oficina; o resto é registro do atendimento.
create policy workshop_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'workshop-files' and (storage.foldername(name))[1] = 'gallery' and public.workshop_file_access(name, true)
);

-- ---------------------------------------------------------------------
-- 8. Permissões das funções
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'chat_is_closed(uuid)', 'open_conversation(uuid,uuid)', 'mark_chat_read(uuid,text)', 'mark_conversation_read(uuid)', 'chat_inbox(text,uuid)',
    'chat_sender_names(uuid)', 'share_quote(uuid)', 'workshop_slots(uuid,date,int,uuid[])', 'workshop_services_duration(uuid,uuid[])',
    'search_workshops(text,text,public.vehicle_type,text,numeric,boolean,double precision,double precision)',
    'confirm_checklist(uuid,text)', 'workshop_warranties(uuid,text)', 'workshop_vehicles(uuid,text,uuid)', 'workshop_insights(uuid,int)',
    'workshop_file_access(text,boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- Conferência de conversa encerrada é interna.
revoke all on function public.chat_is_closed(uuid) from authenticated;

-- Km de saída da OS para o documento de entrega. A oficina pode não ter acesso ao
-- histórico do veículo; aqui ela vê só o número que ela mesma registrou nesta OS.
create or replace function public.service_order_exit_km(p_so uuid)
returns int language sql stable security definer set search_path = '' as $$
  select r.km from public.service_orders so
    join public.vehicles v on v.id = so.vehicle_id
    join public.maintenance_records r on r.service_order_id = so.id and r.voided_at is null
   where so.id = p_so and (public.is_workshop_member(so.workshop_id) or public.is_org_member(v.org_id))
   order by r.created_at limit 1
$$;
revoke execute on function public.service_order_exit_km(uuid) from public, anon;
grant execute on function public.service_order_exit_km(uuid) to authenticated;
