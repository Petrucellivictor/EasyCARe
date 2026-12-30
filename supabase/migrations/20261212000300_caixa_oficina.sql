-- =====================================================================
-- EasyCARe — 0017 Caixa de solicitações da oficina
-- Leitura de mensagens: quem abre a conversa marca como lidas as mensagens
-- do outro lado (cliente ↔ oficina). Base para "não lidas" na caixa de
-- solicitações e para o aviso de leitura no chat.
-- =====================================================================
create or replace function public.mark_conversation_read(p_so uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_conv public.chat_conversations; v_ws boolean; v_org boolean; v_n int;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into v_conv from public.chat_conversations where service_order_id = p_so;
  if not found then return 0; end if;
  v_ws := public.is_workshop_member(v_conv.workshop_id);
  v_org := public.is_org_member(v_conv.org_id);
  if not v_ws and not v_org then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.chat_messages m set read_at = now()
   where m.conversation_id = v_conv.id and m.read_at is null and m.sender_id <> auth.uid()
     and (
       -- oficina lendo: mensagens de quem não é da equipe
       (v_ws and not exists (select 1 from public.workshop_employees e where e.workshop_id = v_conv.workshop_id and e.user_id = m.sender_id))
       -- cliente lendo: mensagens de quem não é da conta do veículo
       or (v_org and not exists (select 1 from public.organization_members o where o.org_id = v_conv.org_id and o.user_id = m.sender_id))
     );
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
