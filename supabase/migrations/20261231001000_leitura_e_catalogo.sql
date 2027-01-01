-- =====================================================================
-- EasyCARe — Rodada 7: papel Leitura só consulta e catálogo por tipo de veículo
-- =====================================================================

-- ############ Papel Leitura ############
-- A tela da Conta promete "Apenas consulta". A estrutura criada para o motorista passa a valer para a Leitura em todos
-- os veículos: não abre nem escreve em conversa, não anexa, não avalia e não responde agendamento, nem o que ela pediu
-- quando tinha outro papel. Registro, orçamento, autorização e anúncio já exigiam outro papel.
create or replace function public.driver_blocked(p_org uuid, p_vehicle uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_org_member(p_org, array['driver','viewer']::public.org_role[]) and not public.can_log_vehicle(p_vehicle);
$$;
comment on function public.driver_blocked(uuid, uuid) is 'Quem só consulta este veículo: Leitura, sempre; motorista, com a regra dos próprios veículos.';

create or replace function public.my_blocked_vehicles(p_org uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when public.is_org_member(p_org, array['driver','viewer']::public.org_role[])
    then coalesce((select array_agg(v.id) from public.vehicles v where v.org_id = p_org and not public.can_log_vehicle(v.id)), '{}') else '{}' end;
$$;

-- O motivo da recusa: o papel ou o veículo.
create or replace function public.blocked_reason(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when public.is_org_member(p_org, array['viewer']::public.org_role[]) then 'READ_ONLY_ROLE' else 'VEHICLE_NOT_ASSIGNED' end;
$$;
revoke execute on function public.blocked_reason(uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;
select pg_temp.patch('public.tg_appointment_rules()', $p$raise exception 'VEHICLE_NOT_ASSIGNED' using$p$, $p$raise exception '%', public.blocked_reason(new.org_id) using$p$);
select pg_temp.patch('public.tg_review_rules()', $p$raise exception 'VEHICLE_NOT_ASSIGNED' using$p$, $p$raise exception '%', public.blocked_reason(public.vehicle_org_internal(v_so.vehicle_id)) using$p$);
select pg_temp.patch('public.tg_chat_message_rules()', $p$raise exception 'VEHICLE_NOT_ASSIGNED' using$p$, $p$raise exception '%', public.blocked_reason(v_conv.org_id) using$p$);
select pg_temp.patch('public.open_conversation(uuid,uuid)', $p$v_ap.vehicle_id) then
        raise exception 'VEHICLE_NOT_ASSIGNED' using$p$, $p$v_ap.vehicle_id) then
        raise exception '%', public.blocked_reason(v_ap.org_id) using$p$);
select pg_temp.patch('public.open_conversation(uuid,uuid)', $p$v_so.vehicle_id) then
    raise exception 'VEHICLE_NOT_ASSIGNED' using$p$, $p$v_so.vehicle_id) then
    raise exception '%', public.blocked_reason(v_org) using$p$);

-- Foto do pedido: quem pediu e depois virou Leitura não acrescenta mais nada.
select pg_temp.patch('public.workshop_file_access(text,boolean)', $p$a.requested_by = auth.uid() and a.status = 'requested'$p$,
  $p$a.requested_by = auth.uid() and a.status = 'requested' and not public.is_org_member(a.org_id, array['viewer']::public.org_role[])$p$);
alter policy appt_photos_insert on public.appointment_photos with check (
  created_by = auth.uid() and exists (select 1 from public.appointments a where a.id = appointment_id and a.requested_by = auth.uid()
    and not public.is_org_member(a.org_id, array['viewer']::public.org_role[])));
-- Religar a fonte de quilometragem é registrar. Desligar o próprio celular continua livre.
select pg_temp.patch('public.set_telemetry_source(uuid,boolean,text)', $p$  if p_enabled then
    if coalesce($p$, $p$  if p_enabled then
    if not public.can_log_vehicle(s.vehicle_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
    if coalesce($p$);

-- Quem só consulta não tira a mensagem das não lidas da conta nem avisa a oficina que ela foi lida.
select pg_temp.patch('public.mark_chat_read(uuid,text)', $p$  update public.chat_messages set read_at = now()$p$, $p$  if p_side = 'customer' and public.driver_blocked(v_conv.org_id, v_conv.vehicle_id) then return 0; end if;
  update public.chat_messages set read_at = now()$p$);

-- ############ Catálogo por tipo de veículo ############
-- Só sai o que claramente não existe no tipo. Nos 51 itens, nos seis tipos, isso acontece em três, todos na moto.
-- Ficam na moto, por existirem em alguma: rodízio (scooter com pneus iguais), pivôs e terminais de direção
-- (suspensão dianteira sem garfo telescópico), correias auxiliares e correia dentada.
-- Só muda a linha que ainda vale para todos os tipos, como veio na instalação: o que o administrador ajustou fica.
update public.maintenance_catalog set applies_to = '{car,pickup,van,truck,bus,other}'
 where code in ('air_conditioning','cabin_filter','power_steering_fluid') and applies_to is null;

-- Itens fora do tipo do veículo que ele já usa: intervalo, registro (mesmo anulado), agendamento, OS ou previsão calculada.
-- Continuam visíveis naquele veículo. Nada é apagado. Roda com o acesso de quem chama (RLS).
create or replace function public.catalog_in_use(p_vehicles uuid[]) returns table(vehicle_id uuid, catalog_id uuid)
language sql stable security invoker set search_path = '' as $$
  with v as (select x.id, x.vehicle_type, x.model_id, x.version_id from public.vehicles x where x.id = any (p_vehicles)),
  used as (
    select v.id as vehicle_id, i.catalog_id from v join public.maintenance_intervals i on i.vehicle_id = v.id and i.is_active
    union select v.id, i.catalog_id from v join public.maintenance_intervals i on i.version_id = v.version_id and i.is_active
    union select v.id, i.catalog_id from v join public.maintenance_intervals i on i.model_id = v.model_id and i.is_active
    union select v.id, ri.catalog_id from v join public.maintenance_records r on r.vehicle_id = v.id join public.maintenance_record_items ri on ri.record_id = r.id
    union select v.id, c.id from v join public.appointments a on a.vehicle_id = v.id cross join lateral unnest(a.catalog_ids) as c(id)
    union select v.id, si.catalog_id from v join public.service_orders so on so.vehicle_id = v.id join public.service_order_items si on si.service_order_id = so.id
    union select v.id, s.catalog_id from v join public.maintenance_schedules s on s.vehicle_id = v.id and s.status <> 'not_configured')
  select u.vehicle_id, u.catalog_id from used u join v on v.id = u.vehicle_id join public.maintenance_catalog c on c.id = u.catalog_id
   where cardinality(c.applies_to) > 0 and not v.vehicle_type = any (c.applies_to);
$$;
revoke execute on function public.catalog_in_use(uuid[]) from public, anon;
grant execute on function public.catalog_in_use(uuid[]) to authenticated, service_role;
