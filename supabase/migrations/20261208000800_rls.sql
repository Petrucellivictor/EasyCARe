-- =====================================================================
-- EasyCARe — 0008 Row Level Security
-- Princípio: negar por padrão; cada perfil só vê o que lhe é autorizado.
-- Escritas sensíveis passam por funções SECURITY DEFINER (0007) ou pelo
-- backend com service role (que ignora RLS) após checagem de permissão.
-- =====================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Guardas de colunas privilegiadas ----------------------------------------
create or replace function public.tg_guard_profile_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.platform_role is distinct from old.platform_role
     and not public.is_platform_staff(array['super_admin']::public.platform_role[]) then
    raise exception 'FORBIDDEN_ROLE_CHANGE' using errcode = '42501';
  end if;
  return new;
end $$;
create or replace function public.tg_guard_workshop_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.status is distinct from old.status
     and not public.is_platform_staff(array['admin','support']::public.platform_role[]) then
    raise exception 'FORBIDDEN_STATUS_CHANGE' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_guard_profiles before update on public.profiles for each row execute function public.tg_guard_profile_role();
create trigger trg_guard_workshops before update on public.workshops for each row execute function public.tg_guard_workshop_status();

-- ---------- Perfis e organizações -----------------------------------------
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_platform_staff(array['support','admin']::public.platform_role[])
  or exists (select 1 from public.organization_members a
             join public.organization_members b on a.org_id = b.org_id
             where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_platform_staff(array['super_admin']::public.platform_role[]))
  with check (id = auth.uid() or public.is_platform_staff(array['super_admin']::public.platform_role[]));

create policy orgs_select on public.organizations for select to authenticated using (
  public.is_org_member(id) or public.is_platform_staff(array['support','admin','finance']::public.platform_role[])
);
create policy orgs_update on public.organizations for update to authenticated
  using (public.is_org_member(id, array['owner','admin']::public.org_role[]))
  with check (public.is_org_member(id, array['owner','admin']::public.org_role[]));

create policy members_select on public.organization_members for select to authenticated using (
  public.is_org_member(org_id) or public.is_platform_staff(array['support','admin']::public.platform_role[])
);
create policy members_insert on public.organization_members for insert to authenticated
  with check (role <> 'owner' and public.is_org_member(org_id, array['owner','admin']::public.org_role[]));
create policy members_update on public.organization_members for update to authenticated
  using (role <> 'owner' and public.is_org_member(org_id, array['owner','admin']::public.org_role[]))
  with check (role <> 'owner' and public.is_org_member(org_id, array['owner','admin']::public.org_role[]));
create policy members_delete on public.organization_members for delete to authenticated
  using (role <> 'owner' and (user_id = auth.uid() or public.is_org_member(org_id, array['owner','admin']::public.org_role[])));

create policy invites_all on public.organization_invitations for all to authenticated
  using (public.is_org_member(org_id, array['owner','admin']::public.org_role[]))
  with check (public.is_org_member(org_id, array['owner','admin']::public.org_role[]) and invited_by = auth.uid());

-- ---------- Planos, assinaturas, pagamentos -------------------------------
create policy plans_public_select on public.subscription_plans for select to anon, authenticated
  using (is_active and is_public or public.is_platform_staff(array['admin','finance']::public.platform_role[]));
create policy plans_admin_write on public.subscription_plans for all to authenticated
  using (public.is_platform_staff(array['admin','finance']::public.platform_role[]))
  with check (public.is_platform_staff(array['admin','finance']::public.platform_role[]));

create policy subs_select on public.subscriptions for select to authenticated using (
  public.is_org_member(org_id) or public.is_platform_staff(array['admin','finance','support']::public.platform_role[])
);
create policy sub_events_select on public.subscription_events for select to authenticated using (
  public.is_org_member(org_id, array['owner','admin']::public.org_role[]) or public.is_platform_staff(array['admin','finance']::public.platform_role[])
);
create policy payments_select on public.payments for select to authenticated using (
  public.is_org_member(org_id, array['owner','admin']::public.org_role[]) or public.is_platform_staff(array['admin','finance']::public.platform_role[])
);
-- payment_webhook_events: sem políticas (somente service role)

-- ---------- Base de veículos e catálogo -----------------------------------
create policy makes_select on public.vehicle_makes for select to authenticated using (true);
create policy models_select on public.vehicle_models for select to authenticated using (true);
create policy versions_select on public.vehicle_versions for select to authenticated using (true);
create policy makes_admin on public.vehicle_makes for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]));
create policy models_admin on public.vehicle_models for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]));
create policy versions_admin on public.vehicle_versions for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]));

create policy catalog_select on public.maintenance_catalog for select to authenticated using (true);
create policy catalog_admin on public.maintenance_catalog for all to authenticated
  using (public.is_platform_staff(array['admin']::public.platform_role[])) with check (public.is_platform_staff(array['admin']::public.platform_role[]));

-- ---------- Veículos ---------------------------------------------------------
-- usa org_id diretamente (não a função) para que INSERT ... RETURNING enxergue a nova linha
create policy vehicles_select on public.vehicles for select to authenticated using (
  public.is_org_member(org_id) or public.workshop_has_grant(id, 'basic') or public.is_platform_staff(array['support','admin']::public.platform_role[])
);
create policy vehicles_insert on public.vehicles for insert to authenticated with check (
  created_by = auth.uid() and public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[])
);
create policy vehicles_update on public.vehicles for update to authenticated
  using (public.can_manage_vehicle(id))
  with check (public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[]));
create policy vehicles_delete on public.vehicles for delete to authenticated
  using (public.is_org_member(org_id, array['owner','admin']::public.org_role[]));

create policy specs_select on public.vehicle_specifications for select to authenticated using (
  version_id is not null or public.can_read_vehicle(vehicle_id)
);
create policy specs_vehicle_write on public.vehicle_specifications for all to authenticated
  using (vehicle_id is not null and public.can_manage_vehicle(vehicle_id))
  with check (vehicle_id is not null and public.can_manage_vehicle(vehicle_id) and source_type = 'user_defined');
create policy specs_catalog_write on public.vehicle_specifications for all to authenticated
  using (version_id is not null and public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (version_id is not null and public.is_platform_staff(array['admin']::public.platform_role[]));

create policy odometer_select on public.vehicle_odometer_readings for select to authenticated using (public.can_read_vehicle(vehicle_id));
create policy odometer_insert on public.vehicle_odometer_readings for insert to authenticated
  with check (recorded_by = auth.uid() and public.can_log_vehicle(vehicle_id) and source = 'manual');

create policy telemetry_all on public.telemetry_sources for all to authenticated
  using (public.can_manage_vehicle(vehicle_id)) with check (public.can_manage_vehicle(vehicle_id));

create policy vdocs_select on public.vehicle_documents for select to authenticated using (
  public.is_org_member(org_id) or public.workshop_has_grant(vehicle_id, 'documents')
);
create policy vdocs_insert on public.vehicle_documents for insert to authenticated with check (
  uploaded_by = auth.uid() and public.can_log_vehicle(vehicle_id) and org_id = public.vehicle_org(vehicle_id)
);
create policy vdocs_delete on public.vehicle_documents for delete to authenticated using (public.can_manage_vehicle(vehicle_id));

-- ---------- Manutenção ------------------------------------------------------
create policy intervals_select on public.maintenance_intervals for select to authenticated using (
  vehicle_id is null or public.can_read_vehicle(vehicle_id)
);
create policy intervals_vehicle_write on public.maintenance_intervals for all to authenticated
  using (vehicle_id is not null and public.can_manage_vehicle(vehicle_id))
  with check (vehicle_id is not null and public.can_manage_vehicle(vehicle_id) and source_type = 'user_defined');
create policy intervals_catalog_write on public.maintenance_intervals for all to authenticated
  using (vehicle_id is null and public.is_platform_staff(array['admin']::public.platform_role[]))
  with check (vehicle_id is null and public.is_platform_staff(array['admin']::public.platform_role[]));

create policy schedules_select on public.maintenance_schedules for select to authenticated using (public.can_read_vehicle(vehicle_id));

create policy records_select on public.maintenance_records for select to authenticated using (
  public.is_org_member(org_id) or public.workshop_has_grant(vehicle_id, 'history')
);
create policy record_items_select on public.maintenance_record_items for select to authenticated using (
  exists (select 1 from public.maintenance_records r where r.id = record_id
          and (public.is_org_member(r.org_id) or public.workshop_has_grant(r.vehicle_id, 'history')))
);
create policy record_parts_select on public.maintenance_record_parts for select to authenticated using (
  exists (select 1 from public.maintenance_records r where r.id = record_id
          and (public.is_org_member(r.org_id) or public.workshop_has_grant(r.vehicle_id, 'history')))
);
create policy attachments_select on public.maintenance_attachments for select to authenticated using (
  public.is_org_member(org_id) or public.workshop_has_grant(vehicle_id, 'documents')
);
create policy attachments_insert on public.maintenance_attachments for insert to authenticated with check (
  uploaded_by = auth.uid() and public.can_log_vehicle(vehicle_id) and org_id = public.vehicle_org(vehicle_id)
  and exists (select 1 from public.maintenance_records r where r.id = record_id and r.vehicle_id = maintenance_attachments.vehicle_id)
);

-- ---------- Notificações ---------------------------------------------------
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy deliveries_select on public.notification_deliveries for select to authenticated using (
  exists (select 1 from public.notifications n where n.id = notification_id and n.user_id = auth.uid())
);
create policy prefs_select on public.notification_preferences for select to authenticated using (user_id = auth.uid());
create policy prefs_update on public.notification_preferences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_all on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Oficinas ----------------------------------------------------------
create policy workshops_public_select on public.workshops for select to anon, authenticated using (
  status = 'approved' or public.is_workshop_member(id) or public.is_platform_staff(array['support','admin']::public.platform_role[])
);
create policy workshops_insert on public.workshops for insert to authenticated with check (created_by = auth.uid() and status = 'pending');
create policy workshops_update on public.workshops for update to authenticated
  using (public.is_workshop_member(id, array['owner','manager']::public.workshop_role[]) or public.is_platform_staff(array['admin','support']::public.platform_role[]))
  with check (public.is_workshop_member(id, array['owner','manager']::public.workshop_role[]) or public.is_platform_staff(array['admin','support']::public.platform_role[]));

create policy ws_employees_select on public.workshop_employees for select to authenticated using (public.is_workshop_member(workshop_id));
create policy ws_employees_manage on public.workshop_employees for all to authenticated
  using (public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[]))
  with check (public.is_workshop_member(workshop_id, array['owner']::public.workshop_role[]));

create policy ws_services_select on public.workshop_services for select to anon, authenticated using (
  exists (select 1 from public.workshops w where w.id = workshop_id and w.status = 'approved') or public.is_workshop_member(workshop_id)
);
create policy ws_services_manage on public.workshop_services for all to authenticated
  using (public.is_workshop_member(workshop_id, array['owner','manager']::public.workshop_role[]))
  with check (public.is_workshop_member(workshop_id, array['owner','manager']::public.workshop_role[]));

create policy ws_customers_all on public.workshop_customers for all to authenticated
  using (public.is_workshop_member(workshop_id)) with check (public.is_workshop_member(workshop_id));

create policy appt_select on public.appointments for select to authenticated using (
  public.is_org_member(org_id) or public.is_workshop_member(workshop_id)
);
create policy appt_insert on public.appointments for insert to authenticated with check (
  requested_by = auth.uid() and status = 'requested' and public.can_log_vehicle(vehicle_id) and org_id = public.vehicle_org(vehicle_id)
);
create policy appt_update on public.appointments for update to authenticated
  using (public.is_org_member(org_id) or public.is_workshop_member(workshop_id))
  with check (public.is_org_member(org_id) or public.is_workshop_member(workshop_id));
create policy appt_events_select on public.appointment_events for select to authenticated using (
  exists (select 1 from public.appointments a where a.id = appointment_id
          and (public.is_org_member(a.org_id) or public.is_workshop_member(a.workshop_id)))
);

create policy grants_select on public.vehicle_access_grants for select to authenticated using (
  public.can_manage_vehicle(vehicle_id) or public.is_workshop_member(workshop_id)
);
create policy grants_manage on public.vehicle_access_grants for all to authenticated
  using (public.can_manage_vehicle(vehicle_id))
  with check (public.can_manage_vehicle(vehicle_id) and granted_by = auth.uid());

create policy so_select on public.service_orders for select to authenticated using (
  public.is_workshop_member(workshop_id) or public.is_org_member(public.vehicle_org(vehicle_id))
);
create policy so_insert on public.service_orders for insert to authenticated with check (
  public.is_workshop_member(workshop_id) and exists (
    select 1 from public.vehicle_access_grants g where g.vehicle_id = service_orders.vehicle_id
      and g.workshop_id = service_orders.workshop_id and g.revoked_at is null and (g.expires_at is null or g.expires_at > now()))
);
create policy so_update on public.service_orders for update to authenticated
  using (public.is_workshop_member(workshop_id)) with check (public.is_workshop_member(workshop_id));

create policy so_items_select on public.service_order_items for select to authenticated using (
  exists (select 1 from public.service_orders s where s.id = service_order_id
          and (public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id))))
);
create policy so_items_write on public.service_order_items for all to authenticated
  using (exists (select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)))
  with check (exists (select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)) and approval_status = 'pending');

create policy so_history_select on public.service_order_status_history for select to authenticated using (
  exists (select 1 from public.service_orders s where s.id = service_order_id
          and (public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id))))
);
create policy quotes_select on public.quote_approvals for select to authenticated using (
  exists (select 1 from public.service_orders s where s.id = service_order_id
          and (public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id))))
);
create policy checklists_select on public.checklists for select to authenticated using (
  exists (select 1 from public.service_orders s where s.id = service_order_id
          and (public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id))))
);
create policy checklists_write on public.checklists for all to authenticated
  using (exists (select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)))
  with check (exists (select 1 from public.service_orders s where s.id = service_order_id and public.is_workshop_member(s.workshop_id)));
create policy checklist_items_select on public.checklist_items for select to authenticated using (
  exists (select 1 from public.checklists c join public.service_orders s on s.id = c.service_order_id
          where c.id = checklist_id and (public.is_workshop_member(s.workshop_id) or public.is_org_member(public.vehicle_org(s.vehicle_id))))
);
create policy checklist_items_write on public.checklist_items for all to authenticated
  using (exists (select 1 from public.checklists c join public.service_orders s on s.id = c.service_order_id
                 where c.id = checklist_id and public.is_workshop_member(s.workshop_id)))
  with check (exists (select 1 from public.checklists c join public.service_orders s on s.id = c.service_order_id
                 where c.id = checklist_id and public.is_workshop_member(s.workshop_id)));

create policy warranties_select on public.warranties for select to authenticated using (
  public.can_read_vehicle(vehicle_id) or (workshop_id is not null and public.is_workshop_member(workshop_id))
);
create policy warranties_insert on public.warranties for insert to authenticated with check (
  created_by = auth.uid() and (public.can_log_vehicle(vehicle_id)
    or (workshop_id is not null and public.is_workshop_member(workshop_id) and public.workshop_has_grant(vehicle_id, 'basic')))
);

create policy conv_select on public.chat_conversations for select to authenticated using (
  public.is_org_member(org_id) or public.is_workshop_member(workshop_id)
);
create policy conv_insert on public.chat_conversations for insert to authenticated with check (
  (public.is_org_member(org_id) and org_id = public.vehicle_org(vehicle_id))
  or (public.is_workshop_member(workshop_id) and public.workshop_has_grant(vehicle_id, 'basic'))
);
create policy msg_select on public.chat_messages for select to authenticated using (
  exists (select 1 from public.chat_conversations c where c.id = conversation_id
          and (public.is_org_member(c.org_id) or public.is_workshop_member(c.workshop_id)))
);
create policy msg_insert on public.chat_messages for insert to authenticated with check (
  sender_id = auth.uid() and exists (select 1 from public.chat_conversations c where c.id = conversation_id
          and (public.is_org_member(c.org_id) or public.is_workshop_member(c.workshop_id)))
);

create policy reviews_select on public.reviews for select to anon, authenticated using (
  not is_hidden or author_id = auth.uid() or public.is_platform_staff(array['moderator','admin']::public.platform_role[])
);
create policy reviews_insert on public.reviews for insert to authenticated with check (author_id = auth.uid());
create policy reviews_moderate on public.reviews for update to authenticated
  using (public.is_platform_staff(array['moderator','admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['moderator','admin']::public.platform_role[]));

-- ---------- Classificados -----------------------------------------------------
create policy listings_select on public.vehicle_listings for select to anon, authenticated using (
  status = 'published' or public.is_org_member(org_id) or public.is_platform_staff(array['moderator','admin']::public.platform_role[])
);
create policy listings_insert on public.vehicle_listings for insert to authenticated with check (
  seller_id = auth.uid() and public.can_manage_vehicle(vehicle_id) and org_id = public.vehicle_org(vehicle_id)
  and status in ('draft','pending_verification') and not is_verified
);
create policy listings_update on public.vehicle_listings for update to authenticated
  using (public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[]) or public.is_platform_staff(array['moderator','admin']::public.platform_role[]))
  with check (public.is_org_member(org_id, array['owner','admin','manager']::public.org_role[]) or public.is_platform_staff(array['moderator','admin']::public.platform_role[]));

create policy verif_select on public.listing_verifications for select to authenticated using (
  exists (select 1 from public.vehicle_listings l where l.id = listing_id and public.is_org_member(l.org_id, array['owner','admin']::public.org_role[]))
  or public.is_platform_staff(array['moderator','admin']::public.platform_role[])
);
create policy verif_insert on public.listing_verifications for insert to authenticated with check (
  status = 'pending' and exists (select 1 from public.vehicle_listings l where l.id = listing_id and l.seller_id = auth.uid())
);
create policy verif_review on public.listing_verifications for update to authenticated
  using (public.is_platform_staff(array['moderator','admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['moderator','admin']::public.platform_role[]));

create policy fav_all on public.listing_favorites for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reports_insert on public.listing_reports for insert to authenticated with check (reporter_id = auth.uid());
create policy reports_select on public.listing_reports for select to authenticated using (
  reporter_id = auth.uid() or public.is_platform_staff(array['moderator','admin']::public.platform_role[])
);
create policy reports_update on public.listing_reports for update to authenticated
  using (public.is_platform_staff(array['moderator','admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['moderator','admin']::public.platform_role[]));

-- ---------- Auditoria e LGPD -------------------------------------------------
create policy audit_select on public.audit_logs for select to authenticated using (
  public.is_platform_staff(array['admin']::public.platform_role[])
  or (org_id is not null and public.is_org_member(org_id, array['owner','admin']::public.org_role[]))
);
create policy consents_select on public.consents for select to authenticated using (user_id = auth.uid());
create policy consents_insert on public.consents for insert to authenticated with check (user_id = auth.uid());
create policy dsr_select on public.data_subject_requests for select to authenticated using (
  user_id = auth.uid() or public.is_platform_staff(array['support','admin']::public.platform_role[])
);
create policy dsr_insert on public.data_subject_requests for insert to authenticated with check (user_id = auth.uid() and status = 'open');
create policy dsr_update on public.data_subject_requests for update to authenticated
  using (public.is_platform_staff(array['support','admin']::public.platform_role[]))
  with check (public.is_platform_staff(array['support','admin']::public.platform_role[]));

-- Funções RPC expostas a usuários autenticados
grant execute on function public.record_maintenance(uuid,text,date,int,public.performer_type,uuid[],text,int,int,text,text,jsonb) to authenticated;
grant execute on function public.void_maintenance_record(uuid,text) to authenticated;
grant execute on function public.create_organization(text,public.org_kind) to authenticated;
revoke execute on function public.record_maintenance(uuid,text,date,int,public.performer_type,uuid[],text,int,int,text,text,jsonb) from anon;
revoke execute on function public.void_maintenance_record(uuid,text) from anon;
revoke execute on function public.create_organization(text,public.org_kind) from anon;
