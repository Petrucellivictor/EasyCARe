-- =====================================================================
-- EasyCARe — 0009 Armazenamento privado (Supabase Storage)
-- Caminho: {org_id}/{vehicle_id}/{uuid}-{arquivo}
-- Downloads apenas por URLs assinadas e temporárias.
-- =====================================================================
create or replace function public.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-files', 'vehicle-files', false, 15728640,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy vehicle_files_select on storage.objects for select to authenticated using (
  bucket_id = 'vehicle-files' and (
    public.is_org_member(public.try_uuid((storage.foldername(name))[1]))
    or public.workshop_has_grant(public.try_uuid((storage.foldername(name))[2]), 'documents')
  )
);
create policy vehicle_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'vehicle-files'
  and public.can_log_vehicle(public.try_uuid((storage.foldername(name))[2]))
  and public.vehicle_org(public.try_uuid((storage.foldername(name))[2])) = public.try_uuid((storage.foldername(name))[1])
);
create policy vehicle_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'vehicle-files' and public.can_manage_vehicle(public.try_uuid((storage.foldername(name))[2]))
);
