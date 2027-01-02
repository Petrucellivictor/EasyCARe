-- =====================================================================
-- EasyCARe — Estoque de peças da oficina (DT-044)
-- O saldo vem das movimentações, que não mudam nem somem. A peça aprovada pelo cliente
-- fica separada, e sai do estoque quando o veículo é entregue.
-- =====================================================================
create table public.workshop_parts (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 200),
  brand text check (char_length(brand) <= 80),
  reference text check (char_length(reference) <= 80),
  location text check (char_length(location) <= 60),
  catalog_id uuid references public.maintenance_catalog(id),
  price_cents int not null default 0 check (price_cents >= 0),
  min_quantity numeric(10,2) not null default 0 check (min_quantity >= 0),
  quantity numeric(12,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.workshop_parts.quantity is 'Soma das movimentações, mantida pelo banco. Pode ficar negativa: a entrega do veículo não para por falta de contagem.';
create index idx_workshop_parts on public.workshop_parts(workshop_id, name);
create index idx_workshop_parts_catalog on public.workshop_parts(catalog_id);
create trigger trg_workshop_parts_updated before update on public.workshop_parts for each row execute function public.set_updated_at();

create table public.workshop_part_moves (
  id uuid primary key default gen_random_uuid(),
  part_id uuid not null references public.workshop_parts(id) on delete cascade,
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  kind text not null check (kind in ('in','out','count','order')),
  delta numeric(12,2) not null,
  balance numeric(12,2) not null,
  service_order_id uuid references public.service_orders(id) on delete set null,
  service_order_item_id uuid unique references public.service_order_items(id) on delete set null,
  request_key uuid unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
comment on column public.workshop_part_moves.delta is 'Diferença no saldo. Em contagem, zero quer dizer que a contagem bateu.';
create index idx_part_moves_part on public.workshop_part_moves(part_id, created_at desc);
create index idx_part_moves_workshop on public.workshop_part_moves(workshop_id);
create index idx_part_moves_order on public.workshop_part_moves(service_order_id);

alter table public.workshop_parts enable row level security;
alter table public.workshop_part_moves enable row level security;
create policy mfa_required on public.workshop_parts as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy mfa_required on public.workshop_part_moves as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create policy parts_select on public.workshop_parts for select to authenticated using (public.is_workshop_member(workshop_id));
create policy parts_insert on public.workshop_parts for insert to authenticated with check (public.is_workshop_member(workshop_id, array['owner','manager','attendant']::public.workshop_role[]));
create policy parts_update on public.workshop_parts for update to authenticated
  using (public.is_workshop_member(workshop_id, array['owner','manager','attendant']::public.workshop_role[]))
  with check (public.is_workshop_member(workshop_id, array['owner','manager','attendant']::public.workshop_role[]));
create policy part_moves_select on public.workshop_part_moves for select to authenticated using (public.is_workshop_member(workshop_id));
-- Saldo e movimentação só pelas funções; peça não se apaga, se desativa.
revoke all on public.workshop_parts, public.workshop_part_moves from anon, authenticated;
grant select on public.workshop_parts, public.workshop_part_moves to authenticated;
grant insert (workshop_id, name, brand, reference, location, catalog_id, price_cents, min_quantity) on public.workshop_parts to authenticated;
grant update (name, brand, reference, location, catalog_id, price_cents, min_quantity, is_active) on public.workshop_parts to authenticated;
grant all on public.workshop_parts, public.workshop_part_moves to service_role;

-- Movimentação já guarda quem fez; aqui interessa o cadastro: nome, preço, mínimo e situação.
create trigger trg_audit_workshop_parts after insert or update of name, brand, reference, location, catalog_id, price_cents, min_quantity, is_active
  on public.workshop_parts for each row execute function public.tg_audit();

-- ############ Movimentar ############
-- p_installed: na contagem, separadas que já saíram da prateleira. Elas só deixam o saldo na entrega;
-- sem somá-las aqui, a entrega baixaria a mesma peça outra vez.
create or replace function public.move_part(p_part uuid, p_kind text, p_quantity numeric, p_key uuid, p_installed numeric default null) returns numeric
language plpgsql security definer set search_path = '' as $$
declare p public.workshop_parts; v_delta numeric(12,2);
begin
  select * into p from public.workshop_parts where id = p_part for update;
  if not found or not public.is_workshop_member(p.workshop_id, array['owner','manager','attendant']::public.workshop_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (select 1 from public.workshop_part_moves where request_key = p_key) then raise exception 'PART_MOVE_REPEATED' using errcode = 'P0001'; end if;
  if p_kind is null or p_kind not in ('in','out','count') then raise exception 'PART_MOVE_KIND' using errcode = 'P0001'; end if;
  if p_quantity is null or p_quantity < 0 or p_quantity > 100000 or (p_quantity = 0 and p_kind <> 'count') then raise exception 'PART_QUANTITY' using errcode = 'P0001'; end if;
  -- A tela abriu sem peça separada e agora há: contar sem perguntar por ela daria saldo errado.
  if p_kind = 'count' and p_installed is null and public.part_reserved(p_part) > 0 then raise exception 'PART_RESERVED_CHANGED' using errcode = 'P0001'; end if;
  p_installed := coalesce(p_installed, 0);
  if p_installed < 0 or (p_installed > 0 and (p_kind <> 'count' or p_installed > public.part_reserved(p_part))) then raise exception 'PART_INSTALLED' using errcode = 'P0001'; end if;
  v_delta := case p_kind when 'in' then round(p_quantity, 2) when 'out' then -round(p_quantity, 2) else round(p_quantity, 2) + round(p_installed, 2) - p.quantity end;
  if p_kind = 'out' and p.quantity + v_delta < 0 then raise exception 'PART_NOT_ENOUGH' using errcode = 'P0001'; end if;
  update public.workshop_parts set quantity = quantity + v_delta where id = p_part;
  insert into public.workshop_part_moves(part_id, workshop_id, kind, delta, balance, request_key, created_by)
  values (p_part, p.workshop_id, p_kind, v_delta, p.quantity + v_delta, p_key, auth.uid());
  return p.quantity + v_delta;
end $$;
revoke execute on function public.move_part(uuid, text, numeric, uuid, numeric) from public, anon;
grant execute on function public.move_part(uuid, text, numeric, uuid, numeric) to authenticated;

-- ############ Peça do estoque na OS ############
alter table public.service_order_items add column part_id uuid references public.workshop_parts(id) on delete set null;
create index idx_so_items_part on public.service_order_items(part_id) where part_id is not null;

-- Separada é a peça aprovada em OS aberta.
create or replace function public.part_reserved(p_part uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.quantity), 0) from public.service_order_items i join public.service_orders s on s.id = i.service_order_id
   where i.part_id = p_part and i.approval_status = 'approved' and s.status not in ('delivered','canceled');
$$;
revoke execute on function public.part_reserved(uuid) from public, anon, authenticated;

create or replace function public.tg_so_item_part() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.part_id is not distinct from old.part_id and new.service_order_id = old.service_order_id and new.kind = old.kind then return new; end if;
  if new.part_id is not null and (new.kind <> 'part' or not exists (
    select 1 from public.workshop_parts p join public.service_orders s on s.workshop_id = p.workshop_id where p.id = new.part_id and p.is_active and s.id = new.service_order_id)) then
    raise exception 'PART_OF_OTHER_WORKSHOP' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.tg_so_item_part() from public, anon, authenticated;
create trigger trg_so_item_part before insert or update on public.service_order_items for each row execute function public.tg_so_item_part();

-- Entrega: a peça aprovada sai do estoque uma vez. Trava em ordem fixa para duas entregas não se esperarem.
create or replace function public.tg_so_parts_out() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; v_balance numeric(12,2);
begin
  perform 1 from public.workshop_parts p where p.id in (select i.part_id from public.service_order_items i where i.service_order_id = new.id and i.approval_status = 'approved') order by p.id for update;
  for r in select i.id, i.part_id, i.quantity from public.service_order_items i
            where i.service_order_id = new.id and i.approval_status = 'approved' and i.part_id is not null order by i.part_id, i.id loop
    update public.workshop_parts set quantity = quantity - r.quantity where id = r.part_id returning quantity into v_balance;
    insert into public.workshop_part_moves(part_id, workshop_id, kind, delta, balance, service_order_id, service_order_item_id, created_by)
    values (r.part_id, new.workshop_id, 'order', -r.quantity, v_balance, new.id, r.id, auth.uid());
  end loop;
  return null;
end $$;
revoke execute on function public.tg_so_parts_out() from public, anon, authenticated;
create trigger trg_so_parts_out after update of status on public.service_orders for each row
  when (new.status = 'delivered' and old.status is distinct from new.status) execute function public.tg_so_parts_out();

-- ############ Lista: separado é o que já foi aprovado em OS aberta ############
create or replace function public.workshop_parts_list(p_ws uuid, p_q text default null)
returns table (id uuid, name text, brand text, reference text, location text, catalog_id uuid, price_cents int, min_quantity numeric, quantity numeric, reserved numeric, free numeric, low boolean, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(lower(trim(coalesce(p_q, ''))), '');
begin
  if not public.is_workshop_member(p_ws) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select p.id, p.name, p.brand, p.reference, p.location, p.catalog_id, p.price_cents, p.min_quantity, p.quantity, r.n, p.quantity - r.n,
         p.is_active and (p.quantity - r.n < p.min_quantity or p.quantity - r.n < 0), p.is_active
    from public.workshop_parts p
    cross join lateral (select public.part_reserved(p.id) as n) r
   where p.workshop_id = p_ws
     and (v_q is null or position(v_q in lower(concat_ws(' ', p.name, p.brand, p.reference, p.location))) > 0);
end $$;
revoke execute on function public.workshop_parts_list(uuid, text) from public, anon;
grant execute on function public.workshop_parts_list(uuid, text) to authenticated;
