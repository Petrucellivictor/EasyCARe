-- =====================================================================
-- EasyCARe — Ajustes encontrados na revisão de 30/12/2026
-- =====================================================================

-- Depois que o cliente decide o orçamento, o desconto só pode aumentar:
-- diminuir encarece o serviço sem novo consentimento.
create or replace function public.tg_so_discount_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.discount_cents < old.discount_cents and exists (
       select 1 from public.quote_approvals q where q.service_order_id = new.id and q.decision in ('approved_all','approved_partial')) then
    raise exception 'DISCOUNT_LOCKED' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.tg_so_discount_guard() from public, anon, authenticated;
create trigger trg_so_discount_guard before update of discount_cents on public.service_orders
  for each row execute function public.tg_so_discount_guard();

-- Retenção: dados de propriedade do veículo saem 90 dias depois do fim do anúncio.
alter table public.listing_verifications add column purged_at timestamptz;
create or replace function public.verifications_to_purge(p_limit int default 200)
returns table (id uuid, document_path text)
language sql stable security definer set search_path = '' as $$
  select v.id, v.document_path
    from public.listing_verifications v join public.vehicle_listings l on l.id = v.listing_id
   where v.purged_at is null and l.status in ('sold','removed')
     and coalesce(l.sold_at, l.removed_at) < now() - interval '90 days'
   order by v.created_at limit least(greatest(p_limit, 1), 1000);
$$;
revoke execute on function public.verifications_to_purge(int) from public, anon, authenticated;
grant execute on function public.verifications_to_purge(int) to service_role;
