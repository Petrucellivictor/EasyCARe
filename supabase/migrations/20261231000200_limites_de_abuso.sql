-- =====================================================================
-- EasyCARe — Limites de abuso: pedidos LGPD e agendamentos (DT-027)
-- =====================================================================
-- Valem só para quem está logado (auth.uid() preenchido). Servidor, tarefas e seed seguem livres.
-- Pedido que as políticas vão recusar não é contado aqui: a mensagem de limite não pode
-- revelar a situação de outra pessoa ou de outra conta.

-- ---------- 1. Pedidos LGPD: um em aberto por tipo e por pessoa ---------------
-- Trava em vez de índice único: linhas repetidas que já existam não impedem a migration.
create or replace function public.tg_dsr_insert_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  new.status := 'open';
  new.created_at := now();
  new.response := null;
  new.resolved_by := null;
  new.resolved_at := null;
  if char_length(new.details) > 2000 then raise exception 'DSR_DETAILS_TOO_LONG' using errcode = 'P0001'; end if;
  if new.user_id is distinct from auth.uid() or not public.mfa_ok() then return new; end if; -- o RLS recusa em seguida

  perform pg_advisory_xact_lock(hashtextextended('dsr:' || new.user_id, 0));
  if exists (select 1 from public.data_subject_requests r
              where r.user_id = new.user_id and r.kind = new.kind and r.status in ('open','in_progress')) then
    raise exception 'DSR_ALREADY_OPEN' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_dsr_insert_rules before insert on public.data_subject_requests
  for each row execute function public.tg_dsr_insert_rules();
create index if not exists idx_dsr_user on public.data_subject_requests(user_id, kind);
create index if not exists idx_dsr_created on public.data_subject_requests(created_at, id);

-- ---------- 2. Agendamentos pedidos pelo cliente ------------------------------
-- Gatilho separado de tg_appointment_rules, que segue igual. created_at é fixado também
-- na alteração: sem isso, mudar a data de um pedido antigo zeraria a contagem.
create or replace function public.tg_appointment_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_limit int;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; return new; end if;
  new.created_at := now();
  if new.requested_by is distinct from auth.uid() or new.org_id is distinct from public.vehicle_org(new.vehicle_id)
     or not public.can_log_vehicle(new.vehicle_id) then
    return new; -- o RLS recusa em seguida
  end if;

  -- Sempre nesta ordem: primeiro a pessoa, depois o par veículo e oficina (duas pessoas da mesma conta).
  perform pg_advisory_xact_lock(hashtextextended('appt-user:' || new.requested_by, 0));
  perform pg_advisory_xact_lock(hashtextextended('appt-pair:' || new.vehicle_id || ':' || new.workshop_id, 0));

  if (select count(*) from public.appointments a
       where a.vehicle_id = new.vehicle_id and a.workshop_id = new.workshop_id and a.status in ('requested','reschedule_proposed')) >= 3 then
    raise exception 'APPOINTMENT_PENDING_LIMIT' using errcode = 'P0001';
  end if;
  v_limit := case when public.org_has_feature(new.org_id, 'fleet_dashboard') then 30 else 10 end;
  -- Cancelados contam: pedir e cancelar em série também incomoda a oficina.
  if (select count(*) from public.appointments a
       where a.requested_by = new.requested_by and a.created_at > now() - interval '24 hours') >= v_limit then
    raise exception 'APPOINTMENT_DAILY_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_appointment_limits before insert or update on public.appointments
  for each row execute function public.tg_appointment_limits();
create index if not exists idx_appointments_requester on public.appointments(requested_by, created_at);

revoke execute on function public.tg_dsr_insert_rules() from public, anon, authenticated;
revoke execute on function public.tg_appointment_limits() from public, anon, authenticated;
