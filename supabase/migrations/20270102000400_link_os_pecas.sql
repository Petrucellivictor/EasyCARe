-- A página da OS acende no desenho as peças do orçamento: o link passa a informar o sistema de cada item e se o veículo é elétrico.
-- As permissões da função continuam as de 20270102000300.
create or replace function public.order_by_link(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.service_order_links; s public.service_orders; v public.vehicles; w public.workshops;
begin
  l := public.order_link(p_token_hash);
  if l.id is null then return jsonb_build_object('status', 'not_found'); end if;
  if l.revoked_at is not null then return jsonb_build_object('status', 'revoked'); end if;
  if l.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  select * into s from public.service_orders where id = l.service_order_id;
  select * into v from public.vehicles where id = s.vehicle_id;
  select * into w from public.workshops where id = s.workshop_id;
  -- A conferência da própria oficina não conta como abertura do cliente.
  if auth.uid() is null or not public.is_workshop_member(s.workshop_id) then
    update public.service_order_links set view_count = view_count + 1, last_viewed_at = now() where id = l.id;
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'staff', auth.uid() is not null and public.is_workshop_member(s.workshop_id),
    'workshop', jsonb_build_object('name', w.name, 'phone', w.phone, 'suspended', w.status = 'suspended'),
    'order', jsonb_build_object('number', s.number, 'status', s.status, 'created_at', s.created_at, 'estimated_completion', s.estimated_completion,
      'requested_services', s.requested_services, 'diagnosis', s.diagnosis, 'recommended_services', s.recommended_services, 'discount_cents', s.discount_cents),
    'vehicle', jsonb_build_object('vehicle_type', v.vehicle_type, 'make_name', v.make_name, 'model_name', v.model_name, 'model_year', v.model_year, 'electric', coalesce(v.fuel = 'electric', false),
      'plate', case when v.plate is not null then left(v.plate, 3) || '-' || repeat('•', 3) || right(v.plate, 1) end),
    'quote', public.quote_fingerprint(s.id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'description', i.description, 'part_brand', i.part_brand, 'part_reference', i.part_reference,
        'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents, 'is_additional', i.is_additional, 'approval_status', i.approval_status, 'system', c.system) order by i.created_at, i.id)
      from public.service_order_items i left join public.maintenance_catalog c on c.id = i.catalog_id where i.service_order_id = s.id), '[]'::jsonb),
    'answers', coalesce((select jsonb_agg(jsonb_build_object('decision', q.decision, 'note', q.note, 'channel', q.channel, 'decided_at', q.decided_at, 'signer_name', q.signer_name) order by q.decided_at desc)
      from public.quote_approvals q where q.service_order_id = s.id), '[]'::jsonb),
    'warranties', coalesce((select jsonb_agg(jsonb_build_object('part_name', g.part_name, 'warranty_until', g.warranty_until, 'km_limit', g.km_limit) order by g.warranty_until)
      from public.warranties g where g.service_order_id = s.id), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'name', f.name, 'mime_type', f.mime_type, 'note', f.note) order by f.created_at, f.id)
      from public.service_order_files f where f.service_order_id = s.id and f.visible_to_customer), '[]'::jsonb));
end $$;
