-- =====================================================================
-- EasyCARe — Ajustes da auditoria da rodada 1 (DT-027)
-- =====================================================================
-- Quem atende um pedido LGPD responde e muda a situação. O que a pessoa pediu, e quando, não muda:
-- é a prova do prazo legal.
create or replace function public.tg_dsr_update_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.id, new.user_id, new.kind, new.details, new.created_at) is distinct from (old.id, old.user_id, old.kind, old.details, old.created_at) then
    raise exception 'DSR_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_dsr_update_rules before update on public.data_subject_requests
  for each row execute function public.tg_dsr_update_rules();

-- O limite de 2.000 caracteres da descrição só existia no servidor do app. Linhas antigas não são tocadas.
create or replace function public.tg_appointment_text_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if char_length(new.description) > 2000 and (tg_op = 'INSERT' or new.description is distinct from old.description) then
    raise exception 'APPOINTMENT_DESCRIPTION_TOO_LONG' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_appointment_text_limit before insert or update of description on public.appointments
  for each row execute function public.tg_appointment_text_limit();

revoke execute on function public.tg_dsr_update_rules() from public, anon, authenticated;
revoke execute on function public.tg_appointment_text_limit() from public, anon, authenticated;
