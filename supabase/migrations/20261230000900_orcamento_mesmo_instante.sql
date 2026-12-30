-- O cliente vê e decide sobre o mesmo instante do orçamento e do checklist.
-- Antes a página lia a impressão e o conteúdo em consultas separadas: uma oficina que
-- alternasse o preço nesse intervalo podia mostrar um valor e receber a aprovação de outro.
-- Uma função STABLE em SQL usa um só instantâneo, então as impressões correspondem
-- exatamente aos itens devolvidos. Roda com o RLS de quem chama.
create or replace function public.service_order_view(p_so uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'quote', public.quote_fingerprint(s.id),
    'discount_cents', s.discount_cents,
    'items', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at, i.id) from public.service_order_items i where i.service_order_id = s.id), '[]'::jsonb),
    'checklists', coalesce((select jsonb_agg(jsonb_build_object(
        'fingerprint', public.checklist_fingerprint(c.id),
        'id', c.id, 'kind', c.kind, 'km', c.km, 'fuel_level', c.fuel_level, 'notes', c.notes, 'performed_at', c.performed_at,
        'customer_confirmed_at', c.customer_confirmed_at, 'signature_path', c.signature_path, 'signer_name', c.signer_name,
        'checklist_items', coalesce((select jsonb_agg(jsonb_build_object('section', i.section, 'label', i.label, 'status', i.status, 'note', i.note, 'photo_path', i.photo_path) order by i.id)
                                       from public.checklist_items i where i.checklist_id = c.id), '[]'::jsonb),
        'checklist_photos', coalesce((select jsonb_agg(jsonb_build_object('path', p.path) order by p.path) from public.checklist_photos p where p.checklist_id = c.id), '[]'::jsonb)
      ) order by c.performed_at, c.id) from public.checklists c where c.service_order_id = s.id), '[]'::jsonb))
    from public.service_orders s where s.id = p_so;
$$;
drop function if exists public.service_order_fingerprints(uuid);
revoke execute on function public.service_order_view(uuid) from public, anon;
grant execute on function public.service_order_view(uuid) to authenticated, service_role;
