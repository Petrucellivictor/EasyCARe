-- =====================================================================
-- EasyCARe — Rodada 4: contato antes da exclusão da conta e suspensão de oficina com motivo (DT-030)
-- =====================================================================

-- Ajusta um trecho de função já publicada sem repetir o corpo inteiro. Falha se o trecho mudou.
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- ############ 3. Pedidos LGPD ############
-- A exclusão tira o e-mail do banco: o contato com a pessoa é registrado antes. Fica só quem contatou e quando.
alter table public.data_subject_requests
  add column contacted_at timestamptz,
  add column contacted_by uuid references public.profiles(id);
comment on column public.data_subject_requests.contacted_at is 'Pedido de exclusão: quando a equipe confirmou que enviou a resposta à pessoa. Definido pelo banco.';

select pg_temp.patch('public.tg_dsr_insert_rules()', 'new.resolved_at := null;', 'new.resolved_at := null;
  new.contacted_at := null;
  new.contacted_by := null;');

create or replace function public.tg_dsr_update_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.id, new.user_id, new.kind, new.details, new.created_at) is distinct from (old.id, old.user_id, old.kind, old.details, old.created_at) then
    raise exception 'DSR_IMMUTABLE' using errcode = 'P0001';
  end if;
  -- a resposta que a pessoa já recebeu não é reescrita
  if old.status in ('completed','rejected') then raise exception 'DSR_CLOSED' using errcode = 'P0001'; end if;
  -- quem conclui a exclusão é anonymize_user (chave de serviço): marcar à mão fecharia o pedido com a conta ainda ativa
  if old.kind = 'deletion' and new.status = 'completed' then raise exception 'DSR_DELETION_ONLY_BY_SYSTEM' using errcode = 'P0001'; end if;
  if char_length(new.response) > 4000 then raise exception 'DSR_RESPONSE_TOO_LONG' using errcode = 'P0001'; end if;
  if (new.contacted_at, new.contacted_by) is distinct from (old.contacted_at, old.contacted_by) then
    if old.kind <> 'deletion' or old.contacted_at is not null or new.contacted_at is null then
      raise exception 'DSR_CONTACT_INVALID' using errcode = 'P0001';
    end if;
    new.contacted_at := now();
    new.contacted_by := auth.uid();
  end if;
  return new;
end $$;

select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)', '    raise exception ''REQUEST_INVALID'';
  end if;', '    raise exception ''REQUEST_INVALID'';
  end if;
  if p_request is not null and not exists (select 1 from public.data_subject_requests where id = p_request and contacted_at is not null) then
    raise exception ''DSR_CONTACT_REQUIRED'' using errcode = ''P0001'';
  end if;');
-- respostas de pedidos anteriores podem repetir dados da pessoa; a do pedido de exclusão fica como prova (DT-019)
select pg_temp.patch('public.anonymize_user(uuid,uuid,uuid,text)',
  'update public.data_subject_requests set details = null where user_id = p_user;',
  'update public.data_subject_requests set details = null, response = case when response is not null then v_removed end where user_id = p_user;');

-- ############ 4. Suspensão de oficina ############
-- Suspender só passa quando o motivo entrou na auditoria na mesma transação. Vale também para a chave de serviço.
-- A exclusão da conta do dono (anonymizing) encerra a oficina e tem o próprio registro.
create or replace function public.tg_guard_workshop_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_platform_staff(array['admin','support']::public.platform_role[]) then
    if new.status is distinct from old.status then
      raise exception 'FORBIDDEN_STATUS_CHANGE' using errcode = '42501';
    end if;
    if old.status = 'approved' and (new.name, new.legal_name, new.cnpj) is distinct from (old.name, old.legal_name, old.cnpj) then
      new.status := 'pending';
    end if;
    return new;
  end if;
  if new.status = 'suspended' and old.status <> 'suspended' and not public.anonymizing()
     and not exists (select 1 from public.audit_logs a where a.entity_type = 'workshops' and a.entity_id = new.id::text and a.action = 'workshop.suspended'
                      and a.created_at = now() and char_length(trim(a.metadata ->> 'reason')) >= 5) then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Muda a situação e avisa na mesma transação. Devolve quantas pessoas de contas clientes foram avisadas,
-- ou nulo quando a oficina já estava na situação pedida (dois cliques não avisam duas vezes).
-- O motivo fica só na auditoria: nem a oficina nem o cliente o recebem.
create or replace function public.set_workshop_status(p_ws uuid, p_status public.workshop_status, p_reason text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare w public.workshops; v_reason text := trim(coalesce(p_reason, '')); v_count int := 0; v_title text; v_body text;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status is null then raise exception 'STATUS_REQUIRED' using errcode = 'P0001'; end if;
  if p_status = 'suspended' and char_length(v_reason) not between 5 and 500 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  select * into w from public.workshops where id = p_ws for update;
  if not found then raise exception 'WORKSHOP_NOT_FOUND' using errcode = 'P0001'; end if;
  if w.status = p_status then return null; end if;

  if p_status = 'suspended' then
    insert into public.notifications(user_id, org_id, kind, title, body, link)
    select distinct m.user_id, m.org_id, 'system'::public.notification_kind, 'Oficina suspensa: ' || w.name,
           'A equipe EasyCARe suspendeu esta oficina. Seus horários e ordens de serviço com ela não foram cancelados. Fale com a oficina antes de levar o veículo ou cancele o horário em Agendamentos.',
           '/app/agendamentos'
      from public.organization_members m
     where m.role in ('owner','admin','manager') and exists (
             select 1 from public.service_orders s join public.vehicles v on v.id = s.vehicle_id
              where s.workshop_id = p_ws and v.org_id = m.org_id and s.status not in ('delivered','canceled'))
        or exists (
             select 1 from public.appointments a
              where a.workshop_id = p_ws and a.org_id = m.org_id and a.status in ('requested','reschedule_proposed','confirmed')
                and coalesce(a.confirmed_start, a.requested_start) > now()
                and (m.role in ('owner','admin','manager') or a.requested_by = m.user_id));
    get diagnostics v_count = row_count;
    perform public.write_audit('workshop.suspended', 'workshops', p_ws::text, null, jsonb_build_object('reason', v_reason, 'customers_notified', v_count));
  elsif w.status = 'suspended' then
    perform public.write_audit('workshop.unsuspended', 'workshops', p_ws::text, null, jsonb_build_object('status', p_status));
  end if;
  update public.workshops set status = p_status where id = p_ws;

  v_title := case when p_status = 'suspended' then 'Oficina suspensa' when p_status = 'pending' then 'Oficina em análise'
                  when w.status = 'suspended' then 'Oficina reativada' else 'Oficina aprovada' end;
  v_body := case when p_status = 'suspended' then w.name || ' saiu da busca e não recebe novos agendamentos. Os horários e as ordens de serviço que já existem não foram cancelados, e os clientes com atendimento em aberto foram avisados. Fale com o suporte.'
                 when p_status = 'pending' and w.status = 'suspended' then 'A suspensão de ' || w.name || ' terminou e o cadastro voltou para análise. Até a aprovação, a oficina não aparece na busca.'
                 when p_status = 'pending' then 'O cadastro de ' || w.name || ' voltou para análise. Até a aprovação, a oficina não aparece na busca.'
                 when w.status = 'suspended' then w.name || ' foi reativada, voltou para a busca e já recebe agendamentos.'
                 else 'Sua oficina foi aprovada e já aparece na busca do EasyCARe.' end;
  insert into public.notifications(user_id, kind, title, body, link)
  select e.user_id, 'system', v_title, v_body, '/app/oficina' from public.workshop_employees e where e.workshop_id = p_ws and e.is_active;
  return v_count;
end $$;
revoke execute on function public.set_workshop_status(uuid,public.workshop_status,text) from public, anon;
grant execute on function public.set_workshop_status(uuid,public.workshop_status,text) to authenticated;

-- Fora da aprovação, a oficina sumia também para quem já é cliente: o agendamento ficava sem nome nem situação.
create or replace function public.is_workshop_customer(p_ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and exists (
    select 1 from public.organization_members m where m.user_id = auth.uid() and (
         exists (select 1 from public.appointments a where a.workshop_id = p_ws and a.org_id = m.org_id)
      or exists (select 1 from public.service_orders s join public.vehicles v on v.id = s.vehicle_id where s.workshop_id = p_ws and v.org_id = m.org_id)));
$$;
revoke execute on function public.is_workshop_customer(uuid) from public, anon;
grant execute on function public.is_workshop_customer(uuid) to authenticated;
create policy workshops_customer_select on public.workshops for select to authenticated using (public.is_workshop_customer(id));
