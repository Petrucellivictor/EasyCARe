-- =====================================================================
-- EasyCARe — Entrega da OS e plano de manutenção
-- =====================================================================
-- Qual serviço pedido no agendamento o item do orçamento atende. Sem chave estrangeira, como appointments.service_ids:
-- apagar um serviço do cadastro não pode mexer em item já decidido pelo cliente.
alter table public.service_order_items add column requested_service_id uuid;

create or replace function public.tg_so_item_requested_service() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.requested_service_id is not null and not exists (
    select 1 from public.service_orders s join public.appointments a on a.id = s.appointment_id
     where s.id = new.service_order_id and new.requested_service_id = any (a.service_ids)) then
    raise exception 'REQUESTED_SERVICE_INVALID' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_so_item_requested_service before insert or update of requested_service_id, service_order_id on public.service_order_items
  for each row execute function public.tg_so_item_requested_service();
revoke execute on function public.tg_so_item_requested_service() from public, anon, authenticated;

-- O item do plano que o serviço reinicia faz parte do que o cliente aprova. As impressões não ficam gravadas:
-- só páginas abertas durante a publicação pedem para conferir de novo. Decisões já tomadas não mudam.
create or replace function public.quote_fingerprint(p_so uuid) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_object('discount', s.discount_cents, 'items', coalesce((
           select jsonb_agg(jsonb_build_array(i.id, i.kind, i.description, i.part_brand, i.part_reference, i.quantity, i.unit_price_cents, i.is_additional, i.approval_status, i.catalog_id) order by i.id)
             from public.service_order_items i where i.service_order_id = s.id), '[]'::jsonb))::text, 'UTF8')), 'hex')
    from public.service_orders s where s.id = p_so;
$$;

-- Igual à versão de 20261230000700, e a decisão guarda também o item do plano.
create or replace function public.decide_quote(p_so uuid, p_approved uuid[], p_decision public.quote_decision, p_fingerprint text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_pending uuid[]; v_ok uuid[]; v_decision public.quote_decision; v_total bigint; v_items jsonb;
begin
  select * into v_so from public.service_orders where id = p_so;
  if not found or not public.can_manage_vehicle(v_so.vehicle_id) then
    raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501';
  end if;
  -- trava a OS (desconto e itens novos) e os itens antes de comparar com o que o cliente viu
  select * into v_so from public.service_orders where id = p_so for update;
  if v_so.status in ('delivered','canceled') then raise exception 'SO_CLOSED'; end if;
  perform 1 from public.service_order_items where service_order_id = p_so for update;
  select coalesce(array_agg(id), '{}') into v_pending from public.service_order_items
   where service_order_id = p_so and approval_status = 'pending';
  if cardinality(v_pending) = 0 then raise exception 'SO_NO_PENDING_ITEMS'; end if;
  if p_decision <> 'clarification_requested' and p_fingerprint is distinct from public.quote_fingerprint(p_so) then
    raise exception 'QUOTE_CHANGED: o orçamento mudou depois que foi aberto' using errcode = 'P0001';
  end if;

  if p_decision = 'clarification_requested' then
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    v_ok := '{}'; v_decision := p_decision;
  elsif p_decision = 'rejected' then
    v_ok := '{}'; v_decision := 'rejected';
  else
    v_ok := array(select unnest(v_pending) intersect select unnest(coalesce(p_approved, '{}')));
    v_decision := case when cardinality(v_ok) = 0 then 'rejected'
                       when cardinality(v_ok) = cardinality(v_pending) then 'approved_all'
                       else 'approved_partial' end;
  end if;

  select greatest(coalesce(sum(round(quantity * unit_price_cents)), 0) - v_so.discount_cents, 0)::bigint,
         jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'description', description, 'part_brand', part_brand, 'part_reference', part_reference, 'catalog_id', catalog_id,
           'quantity', quantity, 'unit_price_cents', unit_price_cents,
           'total_cents', round(quantity * unit_price_cents), 'approved', approval_status = 'approved' or id = any (v_ok)) order by created_at, id)
    into v_total, v_items
    from public.service_order_items where service_order_id = p_so and approval_status <> 'rejected';

  if p_decision <> 'clarification_requested' then
    update public.service_order_items
       set approval_status = case when id = any (v_ok) then 'approved'::public.item_approval_status else 'rejected'::public.item_approval_status end
     where id = any (v_pending);
  end if;
  insert into public.quote_approvals(service_order_id, decision, item_ids, note, decided_by, items, discount_cents, total_cents)
  values (p_so, v_decision, v_ok, nullif(trim(p_note), ''), auth.uid(), v_items, v_so.discount_cents, v_total);
end $$;

-- Pedidos do agendamento que a entrega deixaria sem vínculo com o plano. Mesma regra e mesmas chaves de
-- requestStatus (src/lib/workshop-requested.ts): 's:<serviço>' e 'c:<item do plano>'.
create or replace function public.so_unlinked_requests(p_so uuid, p_catalog_ids uuid[]) returns text[]
language sql stable security definer set search_path = '' as $$
  with ap as (
    select a.catalog_ids, a.service_ids, a.workshop_id from public.service_orders s join public.appointments a on a.id = s.appointment_id where s.id = p_so),
  svc as (
    select distinct x.id, w.catalog_id from ap cross join unnest(ap.service_ids) as x(id)
      left join public.workshop_services w on w.id = x.id and w.workshop_id = ap.workshop_id),
  asked as (
    select 's:' || id as key, id as service_id, catalog_id from svc
    union
    select 'c:' || c, null::uuid, c from ap cross join unnest(ap.catalog_ids) as c where not exists (select 1 from svc where svc.catalog_id = c)),
  item as (
    select i.requested_service_id, i.catalog_id, i.approval_status = 'approved' as ok, svc.catalog_id as service_catalog
      from public.service_order_items i left join svc on svc.id = i.requested_service_id where i.service_order_id = p_so)
  select coalesce(array_agg(q.key order by q.key), '{}') from asked q
   where not exists (select 1 from item where ok and catalog_id is not null and (requested_service_id = q.service_id or catalog_id = q.catalog_id))
     and not coalesce(q.catalog_id = any (coalesce(p_catalog_ids, '{}')), false)
     -- recusado ou sem resposta, sem outro aprovado que cubra: o cliente já decidiu, não é esquecimento
     and not (not exists (select 1 from item where ok and requested_service_id = q.service_id)
              and (exists (select 1 from item where not ok and requested_service_id = q.service_id)
                   or (exists (select 1 from item where not ok and q.catalog_id in (catalog_id, service_catalog))
                       and not exists (select 1 from item where ok and service_catalog = q.catalog_id))))
$$;
revoke execute on function public.so_unlinked_requests(uuid, uuid[]) from public, anon, authenticated;

-- Os itens extras informados na entrega (p_catalog_ids) podiam marcar no plano um item que o cliente recusou.
-- Igual à versão de 20261230000500, mais a checagem do recusado e a confirmação dos pedidos sem vínculo.
-- Quem chama sem p_confirm_unlinked continua atendido, mas não entrega escondendo um pedido.
drop function public.deliver_service_order(uuid, integer, uuid[]);
create or replace function public.deliver_service_order(p_so uuid, p_exit_km integer, p_catalog_ids uuid[] default '{}', p_confirm_unlinked text[] default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_org uuid; v_ws_name text; v_labor int; v_parts int; v_record uuid; v_title text; v_km int; v_km_at timestamptz; v_disc_labor int; v_unlinked text[];
begin
  select * into v_so from public.service_orders where id = p_so for update;
  if not found or not public.is_workshop_member(v_so.workshop_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_so.status not in ('completed','ready_for_pickup') then raise exception 'SO_NOT_FINISHED'; end if;
  select org_id, current_km, current_km_updated_at into v_org, v_km, v_km_at from public.vehicles where id = v_so.vehicle_id for update;
  if p_exit_km is null or p_exit_km < coalesce(v_so.entry_km, 0) then raise exception 'KM_DECREASE'; end if;
  if p_exit_km > 5000000 then raise exception 'KM_TOO_HIGH'; end if;
  if not public.km_plausible(v_km, v_km_at, p_exit_km) then raise exception 'KM_IMPLAUSIBLE_WORKSHOP'; end if;
  -- Item recusado ou ainda sem resposta não reinicia o plano, a não ser que outro item aprovado cubra o mesmo.
  -- Conta o item do plano escolhido na linha e o do serviço pedido que ela atende.
  if exists (
    with link as (
      select x.catalog_id, i.approval_status = 'approved' as ok
        from public.service_order_items i left join public.workshop_services w on w.id = i.requested_service_id and w.workshop_id = v_so.workshop_id
       cross join lateral (values (i.catalog_id), (w.catalog_id)) as x(catalog_id)
       where i.service_order_id = p_so and x.catalog_id is not null)
    select 1 from link where not ok and catalog_id = any (coalesce(p_catalog_ids, '{}'))
       and not exists (select 1 from link y where y.ok and y.catalog_id = link.catalog_id)) then
    raise exception 'PLAN_ITEM_NOT_APPROVED' using errcode = 'P0001';
  end if;
  v_unlinked := public.so_unlinked_requests(p_so, p_catalog_ids);
  if not v_unlinked <@ coalesce(p_confirm_unlinked, '{}') then
    raise exception 'UNLINKED_REQUESTS' using errcode = 'P0001';
  end if;
  select name into v_ws_name from public.workshops where id = v_so.workshop_id;

  select coalesce(sum(round(quantity * unit_price_cents)) filter (where kind = 'labor'), 0)::int,
         coalesce(sum(round(quantity * unit_price_cents)) filter (where kind = 'part'), 0)::int
    into v_labor, v_parts
    from public.service_order_items where service_order_id = p_so and approval_status = 'approved';
  -- desconto abate primeiro da mão de obra, depois das peças
  v_disc_labor := least(v_labor, v_so.discount_cents);
  v_labor := v_labor - v_disc_labor;
  v_parts := v_parts - least(v_parts, v_so.discount_cents - v_disc_labor);

  select string_agg(description, ', ' order by created_at) into v_title
    from (select description, created_at from public.service_order_items
          where service_order_id = p_so and approval_status = 'approved' and kind = 'labor' limit 4) t;
  v_title := left(coalesce(v_title, 'Serviço na oficina') || ' (OS ' || v_so.number || ')', 160);

  insert into public.maintenance_records(vehicle_id, org_id, title, performed_at, km, performer_type, workshop_id, service_order_id,
      provider_name, labor_cost_cents, parts_cost_cents, description, created_by)
  values (v_so.vehicle_id, v_org, v_title, public.br_today(), p_exit_km, 'workshop', v_so.workshop_id, p_so,
      v_ws_name, v_labor, v_parts, v_so.diagnosis, auth.uid())
  returning id into v_record;

  insert into public.maintenance_record_items(record_id, catalog_id)
  select v_record, c from (
    select catalog_id as c from public.service_order_items where service_order_id = p_so and approval_status = 'approved' and catalog_id is not null
    union select unnest(coalesce(p_catalog_ids, '{}'))) s
  on conflict do nothing;

  insert into public.maintenance_record_parts(record_id, name, brand, reference, quantity, unit_price_cents)
  select v_record, description, part_brand, part_reference, quantity, unit_price_cents
    from public.service_order_items where service_order_id = p_so and approval_status = 'approved' and kind = 'part';

  if p_exit_km > v_km then
    insert into public.vehicle_odometer_readings(vehicle_id, km, read_at, source, recorded_by, note)
    values (v_so.vehicle_id, p_exit_km, now(), 'workshop_checkout', auth.uid(), 'Saída da oficina ' || v_ws_name);
  end if;

  perform set_config('easycare.so_deliver', 'on', true);
  update public.service_orders set status = 'delivered' where id = p_so;
  perform set_config('easycare.so_deliver', 'off', true);
  if cardinality(v_unlinked) > 0 then
    perform public.write_audit('service_order.unlinked_confirmed', 'service_orders', p_so::text, v_org,
      jsonb_build_object('requests', to_jsonb(v_unlinked), 'number', v_so.number, 'record_id', v_record));
  end if;
  return v_record;
end $$;

revoke execute on function public.deliver_service_order(uuid, integer, uuid[], text[]) from public, anon;
grant execute on function public.deliver_service_order(uuid, integer, uuid[], text[]) to authenticated;
