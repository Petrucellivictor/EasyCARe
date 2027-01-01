-- =====================================================================
-- EasyCARe — Rodada 6: reenvio de e-mail de alerta que falhou e respostas do motorista à oficina
-- =====================================================================
alter table public.notification_deliveries add column last_attempt_at timestamptz;
comment on column public.notification_deliveries.last_attempt_at is 'Última tentativa de envio. Em pending: reservado para reenvio e ainda sem resposta.';
create index idx_deliveries_email_failed on public.notification_deliveries(created_at) where channel = 'email' and status = 'failed';

-- Reserva um e-mail que falhou e ainda faz sentido, e devolve o que enviar. Sem linha: não há mais nada a tentar.
-- p_before é o início da execução: o que falhou nela, ou já foi tentado nela, fica para a próxima.
-- A reserva muda para pending antes do envio. Se a tarefa cair no meio, o e-mail não é repetido: pode já ter saído, e o aviso está no app.
-- Só avisos com item (manutenção, prazo, garantia e CNH). Lembrete de horário perde o sentido no dia seguinte.
-- Resolvido, substituído e lido são o mesmo estado (read_at). Destinatário, veículo e preferência são conferidos de novo.
-- Até 3 tentativas ao todo e só avisos de até 4 dias: ligar ou religar o provedor não solta e-mails antigos.
create or replace function public.claim_email_retry(p_before timestamptz)
returns table(delivery_id uuid, user_id uuid, attempt int, title text, body text, link text, noticed_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is not null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  with pick as (
    select d.id
      from public.notification_deliveries d
      join public.notifications n on n.id = d.notification_id
      join public.organization_members m on m.org_id = n.org_id and m.user_id = n.user_id
      left join public.notification_preferences p on p.user_id = n.user_id
     where d.channel = 'email' and d.status = 'failed' and d.attempts < 3
       and d.created_at > now() - interval '4 days' and n.created_at > now() - interval '4 days'
       and coalesce(d.last_attempt_at, d.created_at) < p_before
       and n.read_at is null and n.item_key is not null
       and coalesce(p.email, true)
       and (m.role in ('owner','admin','manager')
            or (m.role = 'driver' and split_part(n.item_key, ':', 1) in ('maint','deadline'))
            or (n.item_key like 'cnh:%' and n.data ->> 'driver_id' = n.user_id::text))
       and (n.item_key not like 'maint:%' or n.schedule_id is not null)
       and (n.item_key not like 'deadline:%' or n.deadline_id is not null)
       and (n.item_key not like 'cnh:%' or public.org_has_feature(n.org_id, 'drivers'))
       and (n.vehicle_id is null or exists (select 1 from public.vehicles v where v.id = n.vehicle_id and v.org_id = n.org_id and v.archived_at is null))
     order by d.created_at, d.id
     limit 1 for update of d skip locked)
  update public.notification_deliveries d
     set status = 'pending', attempts = d.attempts + 1, last_attempt_at = greatest(now(), p_before)
    from pick, public.notifications n
   where d.id = pick.id and n.id = d.notification_id
  returning d.id, n.user_id, d.attempts, n.title, n.body, n.link, n.created_at;
end $$;
revoke execute on function public.claim_email_retry(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_email_retry(timestamptz) to service_role;

-- ############ Motorista e ações do cliente por veículo ############
-- "Registrar só nos próprios veículos" também vale para responder à oficina: cancelar ou aceitar horário, abrir e escrever
-- em conversa e avaliar. A consulta continua liberada. Só atinge o papel motorista; orçamento, autorização e anúncio já
-- exigem gestor, e assinatura de checklist, garantia e pedido de horário já passam por can_log_vehicle.
create or replace function public.driver_blocked(p_org uuid, p_vehicle uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_org_member(p_org, array['driver']::public.org_role[]) and not public.can_log_vehicle(p_vehicle);
$$;
revoke execute on function public.driver_blocked(uuid, uuid) from public, anon, authenticated;

-- Para a tela: os veículos da conta em que quem pergunta só consulta. Vazio para os outros papéis.
create or replace function public.my_blocked_vehicles(p_org uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when public.is_org_member(p_org, array['driver']::public.org_role[])
    then coalesce((select array_agg(v.id) from public.vehicles v where v.org_id = p_org and not public.can_log_vehicle(v.id)), '{}') else '{}' end;
$$;
revoke execute on function public.my_blocked_vehicles(uuid) from public, anon;
grant execute on function public.my_blocked_vehicles(uuid) to authenticated;

create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- Quem fez o pedido continua podendo cancelá-lo, mesmo sem estar mais com o veículo. Aceitar horário, não.
select pg_temp.patch('public.tg_appointment_rules()', $p$array['owner','admin','manager','driver']::public.org_role[]);$p$, $p$array['owner','admin','manager','driver']::public.org_role[])
    and (not public.driver_blocked(new.org_id, new.vehicle_id) or (new.status = 'canceled' and old.requested_by = auth.uid()));$p$);
select pg_temp.patch('public.tg_appointment_rules()', $p$  if not v_ok then raise$p$, $p$  if not v_ok and not v_ws and public.driver_blocked(new.org_id, new.vehicle_id) then
    raise exception 'VEHICLE_NOT_ASSIGNED' using errcode = '42501';
  end if;
  if not v_ok then raise$p$);
select pg_temp.patch('public.tg_review_rules()', $p$  if exists (select 1 from public.workshop_employees e$p$, $p$  if public.driver_blocked(public.vehicle_org_internal(v_so.vehicle_id), v_so.vehicle_id) then
    raise exception 'VEHICLE_NOT_ASSIGNED' using errcode = '42501';
  end if;
  if exists (select 1 from public.workshop_employees e$p$);
-- Conversa que já existe continua abrindo, para leitura.
select pg_temp.patch('public.open_conversation(uuid,uuid)', $p$      insert into public.chat_conversations(workshop_id, org_id, vehicle_id, appointment_id)$p$, $p$      if not public.is_workshop_member(v_ap.workshop_id) and public.driver_blocked(v_ap.org_id, v_ap.vehicle_id) then
        raise exception 'VEHICLE_NOT_ASSIGNED' using errcode = '42501';
      end if;
      insert into public.chat_conversations(workshop_id, org_id, vehicle_id, appointment_id)$p$);
select pg_temp.patch('public.open_conversation(uuid,uuid)', $p$  insert into public.chat_conversations(workshop_id, org_id, vehicle_id, service_order_id)$p$, $p$  if not public.is_workshop_member(v_so.workshop_id) and public.driver_blocked(v_org, v_so.vehicle_id) then
    raise exception 'VEHICLE_NOT_ASSIGNED' using errcode = '42501';
  end if;
  insert into public.chat_conversations(workshop_id, org_id, vehicle_id, service_order_id)$p$);
select pg_temp.patch('public.tg_chat_message_rules()', $p$  if public.chat_is_closed(v_conv.id) then$p$, $p$  if new.sender_side = 'customer' and public.driver_blocked(v_conv.org_id, v_conv.vehicle_id) then
    raise exception 'VEHICLE_NOT_ASSIGNED' using errcode = '42501';
  end if;
  if public.chat_is_closed(v_conv.id) then$p$);
-- Arquivo da conversa e da assinatura: quem não pode escrever também não deixa arquivo solto.
select pg_temp.patch('public.workshop_file_access(text,boolean)', $p$(public.is_org_member(c.org_id) or public.is_workshop_member(c.workshop_id))$p$,
  $p$((public.is_org_member(c.org_id) and not (p_write and public.driver_blocked(c.org_id, c.vehicle_id))) or public.is_workshop_member(c.workshop_id))$p$);
select pg_temp.patch('public.workshop_file_access(text,boolean)', $p$(public.is_org_member(public.vehicle_org_internal(s.vehicle_id)) or (not p_write and public.is_workshop_member(s.workshop_id)))$p$,
  $p$((public.is_org_member(public.vehicle_org_internal(s.vehicle_id)) and not (p_write and public.driver_blocked(public.vehicle_org_internal(s.vehicle_id), s.vehicle_id)))
                          or (not p_write and public.is_workshop_member(s.workshop_id)))$p$);
