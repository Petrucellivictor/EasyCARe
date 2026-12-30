-- =====================================================================
-- EasyCARe — Correções da 2ª rodada de auditoria (banco)
-- Decisão sobre o que foi visto, exclusão de conta completa, arquivos citados
-- que não se trocam, cota pelo tamanho real e vínculos encerrados.
-- =====================================================================

-- Ajusta um trecho de função já publicada sem repetir o corpo inteiro. Falha se
-- o trecho mudou; não faz nada se o ajuste já está lá.
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn::regprocedure);
begin
  if position(p_new in v_def) > 0 then return; end if;
  if position(p_old in v_def) = 0 then raise exception '% mudou: revise o ajuste', p_fn; end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- ############ Bases ############

-- ---------- M3. Conta excluída não usa mais a sessão antiga ------------------
-- O token de acesso vale até uma hora depois da exclusão. mfa_ok() já é exigida em
-- is_org_member, is_workshop_member, workshop_has_grant, em todas as tabelas
-- (políticas mfa_required) e na criação de contas e oficinas: a checagem entra nela.
create or replace function public.account_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles p where p.id = auth.uid() and p.deleted_at is not null);
$$;
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is null
      or (public.account_active()
          and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
               or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')));
$$;
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((id = auth.uid() and deleted_at is null) or public.is_platform_staff(array['super_admin']::public.platform_role[]))
  with check ((id = auth.uid() and deleted_at is null) or public.is_platform_staff(array['super_admin']::public.platform_role[]));
-- depois da trava no perfil: uma exclusão simultânea já terminou quando esta linha roda
select pg_temp.patch(f, 'perform 1 from public.profiles where id = auth.uid() for update;', 'perform 1 from public.profiles where id = auth.uid() for update;
  if not public.account_active() then raise exception ''FORBIDDEN'' using errcode = ''42501''; end if;')
  from unnest(array['public.create_organization(text,public.org_kind)',
    'public.create_workshop(text,text,text,text,text,text,text,text,text,text,text,text,text[],public.vehicle_type[])']) f;

-- ---------- vehicle_org não revela a conta de um veículo alheio --------------
-- As funções internas usam vehicle_org_internal; a pública, usada nas políticas,
-- só responde a quem é da conta.
create or replace function public.vehicle_org_internal(p_vehicle uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select org_id from public.vehicles where id = p_vehicle;
$$;
create or replace function public.vehicle_org(p_vehicle uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select v.org_id from public.vehicles v where v.id = p_vehicle and (auth.uid() is null or public.is_org_member(v.org_id));
$$;
do $$
declare r record;
begin
  for r in select p.oid from pg_catalog.pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prosrc like '%public.vehicle_org(%' loop
    execute replace(pg_get_functiondef(r.oid), 'public.vehicle_org(', 'public.vehicle_org_internal(');
  end loop;
end $$;

-- ############ ALTO ############

-- ---------- A1. O cliente decide sobre exatamente o que viu ------------------
-- Impressão de tudo que a tela mostra do orçamento. Roda com o RLS de quem chama.
create or replace function public.quote_fingerprint(p_so uuid) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_object('discount', s.discount_cents, 'items', coalesce((
           select jsonb_agg(jsonb_build_array(i.id, i.kind, i.description, i.part_brand, i.part_reference, i.quantity, i.unit_price_cents, i.is_additional, i.approval_status) order by i.id)
             from public.service_order_items i where i.service_order_id = s.id), '[]'::jsonb))::text, 'UTF8')), 'hex')
    from public.service_orders s where s.id = p_so;
$$;
-- M6: o mesmo para o checklist. Regravar o mesmo conteúdo não muda a impressão.
create or replace function public.checklist_fingerprint(p_checklist uuid) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_object('head', jsonb_build_array(c.kind, c.km, c.fuel_level, c.notes, extract(epoch from c.performed_at)),
           'items', coalesce((select jsonb_agg(t.x order by t.x::text) from (select jsonb_build_array(i.section, i.label, i.status, i.note, i.photo_path) as x
                                from public.checklist_items i where i.checklist_id = c.id) t), '[]'::jsonb),
           'photos', coalesce((select jsonb_agg(p.path order by p.path) from public.checklist_photos p where p.checklist_id = c.id), '[]'::jsonb))::text, 'UTF8')), 'hex')
    from public.checklists c where c.id = p_checklist;
$$;
-- A página lê as impressões antes do conteúdo: mudança no meio do caminho recusa, nunca aprova.
create or replace function public.service_order_fingerprints(p_so uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('quote', public.quote_fingerprint(p_so),
    'checklists', coalesce((select jsonb_object_agg(c.id, public.checklist_fingerprint(c.id)) from public.checklists c where c.service_order_id = p_so), '{}'::jsonb));
$$;

drop function if exists public.decide_quote(uuid, uuid[], public.quote_decision, bigint, text);
create or replace function public.decide_quote(p_so uuid, p_approved uuid[], p_decision public.quote_decision, p_fingerprint text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_so public.service_orders; v_pending uuid[]; v_ok uuid[]; v_decision public.quote_decision; v_total bigint; v_items jsonb;
begin
  select * into v_so from public.service_orders where id = p_so;
  if not found or not public.can_manage_vehicle(v_so.vehicle_id) then
    raise exception 'APPROVAL_REQUIRES_CUSTOMER' using errcode = '42501';
  end if;
  -- trava a OS (desconto e itens novos) e os itens antes de comparar com o que o cliente viu
  select * into v_so from public.service_orders where id = p_so for update;
  if v_so.status in ('delivered','canceled') then raise exception 'SO_CLOSED'; end if;
  perform 1 from public.service_order_items where service_order_id = p_so for update;
  select coalesce(array_agg(id), '{}') into v_pending from public.service_order_items
   where service_order_id = p_so and approval_status = 'pending';
  if cardinality(v_pending) = 0 then raise exception 'SO_NO_PENDING_ITEMS'; end if;
  if p_decision <> 'clarification_requested' and p_fingerprint is distinct from public.quote_fingerprint(p_so) then
    raise exception 'QUOTE_CHANGED: o orçamento mudou depois que foi aberto' using errcode = 'P0001';
  end if;

  if p_decision = 'clarification_requested' then
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    v_ok := '{}'; v_decision := p_decision;
  elsif p_decision = 'rejected' then
    v_ok := '{}'; v_decision := 'rejected';
  else
    v_ok := array(select unnest(v_pending) intersect select unnest(coalesce(p_approved, '{}')));
    v_decision := case when cardinality(v_ok) = 0 then 'rejected'
                       when cardinality(v_ok) = cardinality(v_pending) then 'approved_all'
                       else 'approved_partial' end;
  end if;

  select greatest(coalesce(sum(round(quantity * unit_price_cents)), 0) - v_so.discount_cents, 0)::bigint,
         jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'description', description, 'part_brand', part_brand, 'part_reference', part_reference,
           'quantity', quantity, 'unit_price_cents', unit_price_cents,
           'total_cents', round(quantity * unit_price_cents), 'approved', approval_status = 'approved' or id = any (v_ok)) order by created_at, id)
    into v_total, v_items
    from public.service_order_items where service_order_id = p_so and approval_status <> 'rejected';

  if p_decision <> 'clarification_requested' then
    update public.service_order_items
       set approval_status = case when id = any (v_ok) then 'approved'::public.item_approval_status else 'rejected'::public.item_approval_status end
     where id = any (v_pending);
  end if;
  insert into public.quote_approvals(service_order_id, decision, item_ids, note, decided_by, items, discount_cents, total_cents)
  values (p_so, v_decision, v_ok, nullif(trim(p_note), ''), auth.uid(), v_items, v_so.discount_cents, v_total);
end $$;

-- ---------- M6. Checklist confirmado é o que o cliente leu -------------------
-- A linha do checklist fica travada enquanto um item muda, e vice-versa.
create or replace function public.tg_checklist_item_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := case when tg_op = 'INSERT' then new.checklist_id else old.checklist_id end; v_done timestamptz;
begin
  if tg_op = 'UPDATE' and new.checklist_id is distinct from old.checklist_id then raise exception 'CHECKLIST_LOCKED'; end if;
  select customer_confirmed_at into v_done from public.checklists where id = v_id for update;
  if v_done is not null then raise exception 'CHECKLIST_LOCKED'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop function if exists public.confirm_checklist(uuid, text);
create or replace function public.confirm_checklist(p_checklist uuid, p_fingerprint text, p_signature_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_vehicle uuid; v_so uuid; v_done timestamptz;
begin
  select s.vehicle_id, s.id into v_vehicle, v_so
    from public.checklists c join public.service_orders s on s.id = c.service_order_id where c.id = p_checklist;
  -- quem só visualiza a conta não confirma
  if v_vehicle is null or not public.can_log_vehicle(v_vehicle) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select customer_confirmed_at into v_done from public.checklists where id = p_checklist for update;
  if v_done is not null then raise exception 'CHECKLIST_LOCKED'; end if;
  if p_fingerprint is distinct from public.checklist_fingerprint(p_checklist) then
    raise exception 'CHECKLIST_CHANGED: o checklist mudou depois que foi aberto' using errcode = 'P0001';
  end if;
  if p_signature_path is not null and (p_signature_path not like 'signature/' || v_so || '/%' or p_signature_path like '%..%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'workshop-files' and o.name = p_signature_path)) then
    raise exception 'FILE_PATH_INVALID';
  end if;
  perform set_config('easycare.checklist_confirm', 'on', true);
  update public.checklists set customer_confirmed_at = now(), customer_confirmed_by = auth.uid(), signature_path = p_signature_path,
         signer_name = (select left(p.full_name, 120) from public.profiles p where p.id = auth.uid())
   where id = p_checklist;
  perform set_config('easycare.checklist_confirm', 'off', true);
end $$;

-- ---------- A2/M2. Exclusão de conta com qualquer histórico ------------------
-- A API não oferece set_config, mas a exceção também não vale para o papel dela:
-- "role" continua authenticated/anon mesmo dentro de função security definer.
create or replace function public.anonymizing() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('easycare.anonymize', true), '') = 'on' and coalesce(current_setting('role', true), '') not in ('authenticated', 'anon');
$$;
do $$
declare f text; v_def text; v_bypass constant text := 'if tg_op = ''UPDATE'' and public.anonymizing() then return new; end if;';
begin
  -- gatilhos que já aceitavam a exclusão
  foreach f in array array['tg_guard_workshop_owner','tg_listing_rules','tg_listing_photo_rules'] loop
    execute replace(pg_get_functiondef(('public.' || f || '()')::regprocedure), 'coalesce(current_setting(''easycare.anonymize'', true), '''') = ''on''', 'public.anonymizing()');
  end loop;
  -- gatilhos que travam registro encerrado ou imutável
  foreach f in array array['tg_share_rules','tg_deadline_rules','tg_fuel_rules','tg_records_immutable','tg_review_moderation','tg_chat_message_immutable','tg_report_guard','tg_so_rules'] loop
    v_def := pg_get_functiondef(('public.' || f || '()')::regprocedure);
    if position(v_bypass in v_def) = 0 then
      if v_def !~ E'\nbegin\n' then raise exception '% mudou: revise o ajuste', f; end if;
      execute regexp_replace(v_def, E'\nbegin\n', E'\nbegin\n  ' || v_bypass || E'\n');
    end if;
  end loop;
end $$;
-- Apagar o documento de um prazo encerrado só solta a ligação (o prazo continua como estava).
select pg_temp.patch('public.tg_deadline_rules()', 'if old.completed_at is not null or old.canceled_at is not null then
    raise', 'if old.completed_at is not null or old.canceled_at is not null then
    if new.document_id is null and old.document_id is not null and (to_jsonb(new) - ''document_id'') = (to_jsonb(old) - ''document_id'')
       and not exists (select 1 from public.vehicle_documents d where d.id = old.document_id) then return new; end if;
    raise');

-- Substitui a da 0500. O que fica retido, e por quê, está no DT-019.
create or replace function public.anonymize_user(p_user uuid, p_actor uuid, p_request uuid default null, p_response text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.profiles; v_email text; r record; v_next uuid; v_closed uuid[] := '{}'; v_open boolean; t text; v_hidden constant text := 'Conta excluída';
  v_shops uuid[] := '{}'; v_vehicles uuid[]; v_listings uuid[]; v_convs uuid[]; v_names text[]; v_notes text[]; v_contacts uuid[];
  v_personal constant text[] := array['plate','notes','note','photo_path','name','tax_id','label','full_name','phone','email','title','description','provider_name','void_reason','station',
    'cancel_reason','reason','removal_reason','items','comment','details','response','body','contact_name','contact_phone','contact_email','legal_name','cnpj','street','number','district',
    'postal_code','technical_notes','usage_conditions','source_reference','document_path','storage_path'];
  v_removed constant text := 'Texto removido a pedido do titular.';
begin
  if not exists (select 1 from public.profiles where id = p_actor and platform_role in ('admin','super_admin') and deleted_at is null) or p_actor = p_user then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = p_user for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if v_profile.deleted_at is not null then raise exception 'ACCOUNT_ALREADY_DELETED'; end if;
  if v_profile.platform_role <> 'user' then raise exception 'ACCOUNT_IS_STAFF'; end if;
  if p_request is not null and not exists (select 1 from public.data_subject_requests
       where id = p_request and user_id = p_user and kind = 'deletion' and status in ('open','in_progress')) then
    raise exception 'REQUEST_INVALID';
  end if;
  select lower(email) into v_email from auth.users where id = p_user;
  perform set_config('easycare.anonymize', 'on', true);

  -- Contas: com outras pessoas, passa para um administrador; sozinha, é encerrada.
  for r in select * from public.organizations where owner_id = p_user order by created_at for update loop
    if exists (select 1 from public.organization_members where org_id = r.id and user_id <> p_user) then
      select user_id into v_next from public.organization_members where org_id = r.id and user_id <> p_user and role = 'admin' order by created_at limit 1;
      if v_next is null then raise exception 'ACCOUNT_HAS_MEMBERS'; end if;
      update public.organizations set owner_id = v_next where id = r.id;
      update public.organization_members set role = 'owner' where org_id = r.id and user_id = v_next;
    else
      if exists (select 1 from public.subscriptions where org_id = r.id and gateway_subscription_id is not null and status in ('trialing','active','past_due'))
         -- cobrança contratada e ainda não paga (tabela criada na migration 0600)
         or exists (select 1 from public.gateway_checkouts where org_id = r.id and state in ('pending','active','superseded')) then
        raise exception 'SUBSCRIPTION_ACTIVE';
      end if;
      -- Pedido enviado ao gateway sem resposta (tabela da migration 0800, que vem depois desta).
      if to_regclass('public.gateway_checkout_intents') is not null then
        execute 'select exists (select 1 from public.gateway_checkout_intents where org_id = $1 and state = ''open'')' into v_open using r.id;
        if v_open then raise exception 'SUBSCRIPTION_ACTIVE'; end if;
      end if;
      v_closed := v_closed || r.id;
    end if;
  end loop;

  -- Oficinas: com equipe, passa para um gerente; sozinha, sai do ar.
  for r in select e.workshop_id from public.workshop_employees e where e.user_id = p_user and e.role = 'owner' loop
    if exists (select 1 from public.workshop_employees where workshop_id = r.workshop_id and user_id <> p_user and is_active) then
      select user_id into v_next from public.workshop_employees where workshop_id = r.workshop_id and user_id <> p_user and is_active and role = 'manager' order by created_at limit 1;
      if v_next is null then raise exception 'WORKSHOP_HAS_TEAM'; end if;
      update public.workshop_employees set role = 'owner' where workshop_id = r.workshop_id and user_id = v_next;
    else
      v_shops := v_shops || r.workshop_id;
    end if;
  end loop;

  v_vehicles := array(select id from public.vehicles where org_id = any (v_closed));
  v_listings := array(select id from public.vehicle_listings where org_id = any (v_closed));
  v_convs := array(select conversation_id from public.chat_messages where sender_id = p_user
                   union select id from public.chat_conversations where org_id = any (v_closed));
  -- Nomes, telefone e recados que os avisos de outras pessoas podem repetir.
  v_names := array(select distinct trim(x) from (
      select v_profile.full_name as x union all select v_profile.phone
      union all select contact_name from public.appointments where requested_by = p_user
      union all select contact_phone from public.appointments where requested_by = p_user
      union all select sender_name from public.listing_messages where sender_id = p_user) n where char_length(trim(x)) >= 3);
  v_notes := array(select distinct note from public.quote_approvals where decided_by = p_user and note is not null);
  v_contacts := array(
      select e.user_id from public.workshop_employees e where e.workshop_id in (
        select workshop_id from public.appointments where requested_by = p_user
        union select workshop_id from public.workshop_customers where user_id = p_user
        union select workshop_id from public.chat_conversations where id = any (v_convs))
      union select m.user_id from public.organization_members m join public.vehicle_listings l on l.org_id = m.org_id
             join public.listing_messages g on g.listing_id = l.id where g.sender_id = p_user);

  -- Oficina de uma pessoa só: sai do ar e perde nome, CNPJ, endereço e contatos.
  update public.workshops set status = 'suspended', name = 'Oficina encerrada', legal_name = null, cnpj = null, phone = null, email = null, street = null, number = null,
         district = null, city = null, state = null, postal_code = null, latitude = null, longitude = null, description = null, certifications = '{}'
   where id = any (v_shops);
  update public.workshop_services set is_active = false, description = null where workshop_id = any (v_shops);
  delete from public.workshop_photos where workshop_id = any (v_shops);
  delete from public.workshop_invitations where workshop_id = any (v_shops);
  update public.appointments set status = 'canceled' where workshop_id = any (v_shops) and status in ('requested','reschedule_proposed','confirmed');
  update public.vehicle_access_grants set revoked_at = now() where workshop_id = any (v_shops) and revoked_at is null;

  -- Contas encerradas: documentos, anúncios e identificação dos veículos.
  update public.appointments set status = 'canceled' where org_id = any (v_closed) and status in ('requested','reschedule_proposed','confirmed');
  update public.vehicle_access_grants set revoked_at = now() where revoked_at is null and vehicle_id in (select id from public.vehicles where org_id = any (v_closed));
  update public.vehicle_listings set status = 'removed', removed_at = now(), removal_reason = 'Conta excluída a pedido do titular'
   where org_id = any (v_closed) and status not in ('sold','removed');
  update public.vehicle_listings set title = 'Anúncio encerrado', contact_name = null, contact_phone = null, contact_email = null, contact_whatsapp = false, description = null, show_maintenance_history = false,
         removal_reason = case when removal_reason is not null then 'Conta excluída a pedido do titular' end
   where org_id = any (v_closed) or seller_id = p_user and status in ('sold','removed');
  delete from public.listing_photos where listing_id in (select id from public.vehicle_listings where org_id = any (v_closed));
  update public.listing_verifications set renavam_cipher = '', chassis_cipher = '', renavam_last4 = null, plate = '', document_path = null, purged_at = coalesce(purged_at, now())
   where listing_id in (select id from public.vehicle_listings where org_id = any (v_closed));
  update public.vehicle_deadlines set document_id = null, title = 'Prazo', notes = null, cancel_reason = case when cancel_reason is not null then v_removed end where org_id = any (v_closed);
  delete from public.vehicle_documents where org_id = any (v_closed);
  delete from public.maintenance_attachments where org_id = any (v_closed);
  update public.vehicle_share_links set revoked_at = coalesce(revoked_at, now()), label = null where org_id = any (v_closed);
  update public.org_api_keys set revoked_at = coalesce(revoked_at, now()), name = 'Chave encerrada' where org_id = any (v_closed);
  update public.telemetry_sources set enabled = false, disabled_at = coalesce(disabled_at, now()), token_hash = null, name = null where org_id = any (v_closed);
  delete from public.ai_consultations where org_id = any (v_closed) or user_id = p_user;
  -- Histórico técnico: ficam datas, km, valores, itens e peças; sai o que a pessoa escreveu.
  update public.maintenance_records m set description = null, notes = null, provider_name = case when m.workshop_id is not null then m.provider_name end,
         void_reason = case when m.void_reason is not null then v_removed end,
         title = left(coalesce((select string_agg(c.name, ', ' order by c.name) from public.maintenance_record_items i join public.maintenance_catalog c on c.id = i.catalog_id where i.record_id = m.id), 'Serviço'), 160)
   where m.org_id = any (v_closed) and m.service_order_id is null;
  update public.maintenance_records set notes = null, void_reason = case when void_reason is not null then v_removed end where org_id = any (v_closed) and service_order_id is not null;
  update public.fuel_logs set station = null, notes = null, void_reason = case when void_reason is not null then v_removed end where org_id = any (v_closed);
  update public.vehicle_checklists set notes = null,
         items = (select coalesce(jsonb_agg(i.value - 'note' order by i.ordinality), '[]') from jsonb_array_elements(items) with ordinality i) where org_id = any (v_closed);
  update public.vehicle_odometer_readings set note = null where vehicle_id = any (v_vehicles) and note is not null;
  delete from public.vehicle_specifications where vehicle_id = any (v_vehicles);
  update public.maintenance_intervals set usage_conditions = null, technical_notes = null, source_reference = null where vehicle_id = any (v_vehicles) and source_type = 'user_defined';
  update public.warranties set conditions = null, invoice_path = null where vehicle_id = any (v_vehicles) and workshop_id is null;
  update public.vehicles set plate = null, notes = null, photo_path = null, archived_at = coalesce(archived_at, now()) where org_id = any (v_closed);
  delete from public.organization_invitations where org_id = any (v_closed) or email = v_email;
  delete from public.workshop_invitations where email = v_email;
  update public.subscriptions set status = 'canceled', canceled_at = coalesce(canceled_at, now()) where org_id = any (v_closed) and status in ('trialing','active','past_due');
  update public.organizations set name = 'Conta encerrada', tax_id = null where id = any (v_closed);

  -- Dados da pessoa em outras contas e oficinas.
  update public.appointments set contact_name = null, contact_phone = null, description = null where requested_by = p_user or org_id = any (v_closed);
  delete from public.appointment_photos where created_by = p_user;
  update public.appointment_events set note = null where actor_id = p_user;
  update public.service_order_status_history set note = null where actor_id = p_user;
  -- a oficina abre a OS com o relato do cliente
  update public.service_orders set requested_services = null
   where requested_services is not null and (vehicle_id = any (v_vehicles) or customer_id in (select id from public.workshop_customers where user_id = p_user));
  update public.quote_approvals set note = null where decided_by = p_user;
  update public.reviews set comment = null where author_id = p_user;
  update public.listing_reports set reason = v_removed where reporter_id = p_user;
  update public.chat_messages set kind = 'text', body = 'Mensagem removida a pedido do titular.', attachment_path = null, attachment_name = null, attachment_mime = null
   where sender_id = p_user and kind <> 'quote';
  delete from public.notifications n where n.link in (select '/app/oficina/conversas/' || c from unnest(v_convs) c union all select '/app/chat/' || c from unnest(v_convs) c)
      or n.user_id = any (v_contacts) and (n.body = any (v_notes) or exists (select 1 from unnest(v_names) x where position(lower(x) in lower(n.title || ' ' || n.body)) > 0));
  update public.workshop_customers set name = v_hidden, phone = null, email = null where user_id = p_user;
  perform set_config('easycare.checklist_confirm', 'on', true);
  update public.checklists set signer_name = null, signature_path = null where customer_confirmed_by = p_user;
  perform set_config('easycare.checklist_confirm', 'off', true);
  update public.listing_messages set sender_name = v_hidden, reply_contact = 'removido', body = 'Mensagem removida a pedido do titular.' where sender_id = p_user;
  delete from public.organization_members where user_id = p_user and not (org_id = any (v_closed));
  delete from public.workshop_employees e where e.user_id = p_user
    and exists (select 1 from public.workshop_employees o where o.workshop_id = e.workshop_id and o.user_id <> p_user and o.role = 'owner');
  delete from public.driver_licenses where user_id = p_user;
  delete from public.push_subscriptions where user_id = p_user;
  delete from public.notifications where user_id = p_user;
  delete from public.listing_favorites where user_id = p_user;
  delete from public.listing_contact_reveals where user_id = p_user;
  update public.notification_preferences set in_app = false, email = false, push = false, whatsapp = false where user_id = p_user;
  update public.consents set ip_address = null, user_agent = null where user_id = p_user;
  update public.quote_approvals set ip_address = null where decided_by = p_user;
  update public.data_subject_requests set details = null where user_id = p_user;
  update public.profiles set full_name = v_hidden, phone = null, avatar_path = null, deleted_at = now() where id = p_user;

  -- Acesso: sessões, identidades e fatores saem; o usuário fica sem e-mail real e bloqueado.
  for t in select c.table_name from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
            where c.table_schema = 'auth' and c.column_name = 'user_id' and b.table_type = 'BASE TABLE' loop
    execute format('delete from auth.%I where user_id::text = $1', t) using p_user::text;
  end loop;
  update auth.users set email = 'excluida-' || p_user || '@conta-excluida.invalid', encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
         confirmation_token = '', recovery_token = '', email_change = '', email_change_token_new = '', banned_until = now() + interval '100 years' where id = p_user;
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'phone') then
    execute 'update auth.users set phone = null where id = $1' using p_user;
  end if;

  -- registro próprio do serviço de login (traz o e-mail)
  begin
    execute 'delete from auth.audit_log_entries where payload ->> ''actor_id'' = $1 or payload -> ''traits'' ->> ''user_id'' = $1' using p_user::text;
  exception when undefined_table or insufficient_privilege then null;
  end;

  if p_request is not null then
    update public.data_subject_requests set status = 'completed', response = nullif(trim(p_response), '') where id = p_request;
    update public.data_subject_requests set resolved_by = p_actor, resolved_at = now() where id = p_request;
  end if;

  -- Arquivos guardados que nenhum registro cita mais (a fila não apaga o que está em uso).
  insert into public.storage_deletions(bucket, path)
  select o.bucket_id, o.name from storage.objects o
   where (o.bucket_id = 'vehicle-files' and public.try_uuid(split_part(o.name, '/', 1)) = any (v_closed)
          or o.bucket_id = 'listing-photos' and public.try_uuid(split_part(o.name, '/', 1)) = any (v_listings))
     and not exists (select 1 from public.storage_deletions d where d.bucket = o.bucket_id and d.path = o.name);

  -- A trilha de auditoria fica, sem os textos e valores que identificam a pessoa. É o
  -- último passo: as mudanças acima também passam por ela.
  update public.audit_logs set ip_address = null, user_agent = null where actor_id = p_user and (ip_address is not null or user_agent is not null);
  update public.audit_logs set metadata = case when jsonb_typeof(metadata -> 'changed') = 'object'
           then jsonb_set(metadata - v_personal, '{changed}', (metadata -> 'changed') - v_personal) else metadata - v_personal end
   where jsonb_typeof(metadata) = 'object' and (metadata ?| v_personal or metadata -> 'changed' ?| v_personal)
     and (org_id = any (v_closed)
       or entity_type = 'profiles' and entity_id = p_user::text
       or entity_type = 'workshops' and entity_id = any (v_shops::text[])
       or entity_type = 'reviews' and entity_id in (select id::text from public.reviews where author_id = p_user)
       or entity_type = 'listing_reports' and entity_id in (select id::text from public.listing_reports where reporter_id = p_user)
       or entity_type = 'data_subject_requests' and entity_id in (select id::text from public.data_subject_requests where user_id = p_user));
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'user.anonymized', 'profiles', p_user::text, jsonb_build_object('request', p_request, 'closed_orgs', to_jsonb(v_closed)));
  perform set_config('easycare.anonymize', 'off', true);
end $$;

-- ############ MÉDIO ############

-- ---------- M5. Vínculo encerrado com a oficina ------------------------------
create table if not exists public.workshop_former_employees (
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  left_at     timestamptz not null default now(),
  primary key (workshop_id, user_id)
);
create index if not exists idx_ws_former_user on public.workshop_former_employees(user_id);
alter table public.workshop_former_employees enable row level security; -- sem políticas permissivas: só as regras internas leem
revoke all on public.workshop_former_employees from anon, authenticated;
drop policy if exists mfa_required on public.workshop_former_employees;
create policy mfa_required on public.workshop_former_employees as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create or replace function public.tg_employee_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workshop_former_employees(workshop_id, user_id)
  select old.workshop_id, old.user_id
   where exists (select 1 from public.workshops where id = old.workshop_id) and exists (select 1 from public.profiles where id = old.user_id)
  on conflict (workshop_id, user_id) do update set left_at = now();
  return null;
end $$;
drop trigger if exists trg_employee_left on public.workshop_employees;
create trigger trg_employee_left after delete on public.workshop_employees for each row execute function public.tg_employee_left();
-- quem já tinha saído: o aceite do convite ficou na auditoria
insert into public.workshop_former_employees(workshop_id, user_id, left_at)
select w.id, p.id, max(a.created_at) from public.audit_logs a join public.workshops w on w.id::text = a.entity_id join public.profiles p on p.id = a.actor_id
 where a.action = 'workshop_invite.accepted' and not exists (select 1 from public.workshop_employees e where e.workshop_id = w.id and e.user_id = p.id)
 group by w.id, p.id on conflict do nothing;
select pg_temp.patch('public.tg_review_rules()', 'e.user_id = new.author_id) then', 'e.user_id = new.author_id)
     or exists (select 1 from public.workshop_former_employees f where f.workshop_id = new.workshop_id and f.user_id = new.author_id) then');

-- ---------- M1/M4. Arquivo citado não se troca; a cota vale pelo tamanho real -
-- Só o envio direto passa: URL de envio assinada, envio em partes e S3 confeririam
-- a regra na emissão e gravariam depois. O app não usa esses caminhos.
create or replace function public.storage_plain_upload() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('storage.operation', true), ''), 'storage.object.upload') = 'storage.object.upload';
$$;
-- Apagar o objeto só depois que nenhum registro o cita.
create or replace function public.stored_file_removable(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.storage_path_in_use(p_bucket, p_name) and case p_bucket
    when 'listing-photos' then public.can_manage_listing(public.try_uuid(split_part(p_name, '/', 1)))
    when 'vehicle-files' then public.can_manage_vehicle(public.try_uuid(split_part(p_name, '/', 2)))
    else false end;
$$;
-- Foto de anúncio: o arquivo entra antes do registro, então caminho já citado é recusado.
create or replace function public.listing_photo_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.listing_upload_allowed(public.try_uuid(split_part(p_name, '/', 1))) and not public.storage_path_in_use('listing-photos', p_name);
$$;
-- Documento e anexo: o registro vem antes do arquivo. O envio precisa ser da mesma
-- pessoa, em até uma hora, com o tamanho declarado (folga para o formulário HTTP), e
-- a conta, somada pelo tamanho real do que já guarda, dentro da cota.
create or replace function public.vehicle_file_upload_allowed(p_name text, p_metadata jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare f record; v_size bigint := coalesce(p_metadata ->> 'contentLength', p_metadata ->> 'size')::bigint;
begin
  select x.org_id, x.size_bytes into f from (
    select org_id, size_bytes, storage_path, uploaded_by, created_at from public.vehicle_documents
    union all select org_id, size_bytes, storage_path, uploaded_by, created_at from public.maintenance_attachments) x
   where x.storage_path = p_name and x.uploaded_by = auth.uid() and x.created_at > now() - interval '1 hour' limit 1;
  if not found or v_size > f.size_bytes + 4096 then return false; end if;
  return public.org_storage_used_bytes(f.org_id) <= (public.org_plan_internal(f.org_id)).storage_quota_mb::bigint * 1024 * 1024;
end $$;
select pg_temp.patch('public.tg_vehicle_file_path()', '    raise exception ''FILE_PATH_INVALID'';
  end if;
  return new;', '    raise exception ''FILE_PATH_INVALID'';
  elsif tg_op = ''INSERT'' and auth.uid() is not null then
    new.created_at := now(); -- o prazo de envio conta daqui
  end if;
  return new;');

drop policy if exists listing_photos_obj_insert on storage.objects;
create policy listing_photos_obj_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'listing-photos' and public.storage_plain_upload() and public.listing_photo_upload_allowed(name));
drop policy if exists listing_photos_obj_delete on storage.objects;
create policy listing_photos_obj_delete on storage.objects for delete to authenticated using (
  bucket_id = 'listing-photos' and public.stored_file_removable(bucket_id, name));
drop policy if exists vehicle_files_insert on storage.objects;
create policy vehicle_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'vehicle-files' and public.storage_plain_upload()
  and public.can_log_vehicle(public.try_uuid((storage.foldername(name))[2]))
  and public.vehicle_org(public.try_uuid((storage.foldername(name))[2])) = public.try_uuid((storage.foldername(name))[1])
  and public.vehicle_file_upload_allowed(name, metadata));
drop policy if exists vehicle_files_delete on storage.objects;
create policy vehicle_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'vehicle-files' and public.stored_file_removable(bucket_id, name));
drop function if exists public.vehicle_file_registered(text);
-- Oficina: o arquivo entra antes do registro, então caminho já citado (assinatura,
-- foto de checklist, galeria) não é regravado.
create or replace function public.workshop_file_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.workshop_file_access(p_name, true) and not public.storage_path_in_use('workshop-files', p_name);
$$;
drop policy if exists workshop_files_insert on storage.objects;
create policy workshop_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'workshop-files' and public.storage_plain_upload() and public.workshop_file_upload_allowed(name));
drop policy if exists workshop_files_delete on storage.objects;
create policy workshop_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'workshop-files' and (storage.foldername(name))[1] = 'gallery' and public.workshop_file_upload_allowed(name));

-- ############ BAIXO ############

-- ---------- Histórico compartilhado conta que a km foi corrigida -------------
-- Só datas e números: o motivo é texto livre do dono.
select pg_temp.patch('public.shared_vehicle_report(text)', '''records'', v_records);', '''km_corrections'', coalesce((select jsonb_agg(jsonb_build_object(''corrected_at'', o.read_at, ''from_km'', o.previous_km, ''to_km'', o.km) order by o.id)
      from public.vehicle_odometer_readings o where o.vehicle_id = v.id and o.is_correction), ''[]''::jsonb),
    ''records'', v_records);');

-- ---------- Viagem terminada antes da última correção não soma ---------------
select pg_temp.patch('public.telemetry_apply(uuid,text,numeric,numeric,timestamptz,timestamptz,uuid)',
  'if floor(v_total) >= v.current_km then v_pending := v_total - floor(v_total); end if;', 'if floor(v_total) >= v.current_km then v_pending := v_total - floor(v_total); end if;
    -- quem corrigiu a km leu o painel depois dessa viagem: ela já está na conta
    if v_end <= (select max(r.read_at) from public.vehicle_odometer_readings r where r.vehicle_id = v.id and r.is_correction) then
      v_new := v.current_km; v_pending := s.pending_km;
    end if;');

-- ---------- Convites: validade máxima de 7 dias e permissão antes do limite --
create or replace function public.tg_invitation_normalize() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  new.created_at := now();
  new.accepted_at := null;
  new.expires_at := least(coalesce(new.expires_at, now() + interval '7 days'), now() + interval '7 days');
  return new;
end $$;
update public.organization_invitations set expires_at = created_at + interval '7 days' where accepted_at is null and expires_at > created_at + interval '7 days';
select pg_temp.patch('public.tg_enforce_member_limit()', 'begin
  perform 1', 'begin
  -- quem não administra a conta não descobre o plano nem o número de pessoas dela
  if tg_table_name = ''organization_invitations'' and auth.uid() is not null
     and not public.is_org_member(new.org_id, array[''owner'',''admin'']::public.org_role[]) then
    raise exception ''FORBIDDEN'' using errcode = ''42501'';
  end if;
  perform 1');

-- ---------- Nota fiscal da garantia só da própria oficina --------------------
-- Citar o arquivo de outra oficina impediria que ele fosse apagado.
create or replace function public.tg_warranty_invoice_path() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.invoice_path is not null and not coalesce(
       (starts_with(new.invoice_path, 'warranty/' || new.id || '/') or starts_with(new.invoice_path, 'gallery/' || new.workshop_id || '/'))
       and new.workshop_id is not null and new.invoice_path !~ '\.\.|//|/$' and array_length(string_to_array(new.invoice_path, '/'), 1) = 3, false) then
    raise exception 'FILE_PATH_INVALID';
  end if;
  return new;
end $$;
drop trigger if exists trg_warranty_invoice_path on public.warranties;
create trigger trg_warranty_invoice_path before insert or update of invoice_path, workshop_id on public.warranties
  for each row execute function public.tg_warranty_invoice_path();
update public.warranties w set invoice_path = null
 where invoice_path is not null and not coalesce(w.workshop_id is not null and (starts_with(invoice_path, 'warranty/' || w.id || '/') or starts_with(invoice_path, 'gallery/' || w.workshop_id || '/')), false);

-- ---------- Quem pode chamar cada função --------------------------------------
do $$
declare r record;
  v_internal constant text[] := array['vehicle_org_internal','anonymize_user','tg_employee_left','tg_warranty_invoice_path','tg_invitation_normalize','tg_checklist_item_lock'];
  v_members constant text[] := array['vehicle_org','quote_fingerprint','checklist_fingerprint','service_order_fingerprints','decide_quote','confirm_checklist',
    'stored_file_removable','listing_photo_upload_allowed','workshop_file_upload_allowed','vehicle_file_upload_allowed','storage_plain_upload'];
begin
  for r in select p.oid::regprocedure as fn, p.proname::text as name from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (v_internal || v_members) loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.fn);
    execute format('grant execute on function %s to service_role', r.fn);
    if r.name = any (v_members) then execute format('grant execute on function %s to authenticated', r.fn); end if;
  end loop;
end $$;
