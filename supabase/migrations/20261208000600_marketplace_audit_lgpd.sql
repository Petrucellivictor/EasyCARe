-- =====================================================================
-- EasyCARe — 0006 Classificados (estrutura), auditoria e LGPD
-- =====================================================================
create type public.listing_status as enum ('draft','pending_verification','published','paused','sold','removed');
create type public.verification_status as enum ('pending','approved','rejected');
create type public.verification_method as enum ('documentary','authorized_source');
create type public.consent_kind as enum ('terms','privacy','marketing','location_tracking','share_history_in_listing');
create type public.dsr_kind as enum ('access','correction','portability','deletion');
create type public.dsr_status as enum ('open','in_progress','completed','rejected');

create table public.vehicle_listings (
  id                       uuid primary key default gen_random_uuid(),
  vehicle_id               uuid not null references public.vehicles(id) on delete cascade,
  org_id                   uuid not null references public.organizations(id) on delete cascade,
  seller_id                uuid not null references public.profiles(id),
  title                    text not null,
  price_cents              bigint not null check (price_cents > 0),
  description              text check (char_length(description) <= 5000),
  condition                text,
  city                     text not null,
  state                    char(2) not null,
  contact_phone            text,
  contact_email            text,
  show_maintenance_history boolean not null default false,
  status                   public.listing_status not null default 'draft',
  is_verified              boolean not null default false, -- só vira true por verificação aprovada (trigger)
  published_at             timestamptz,
  is_demo                  boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index idx_listings_public on public.vehicle_listings(status, state, city) where status = 'published';
create trigger trg_listings_updated before update on public.vehicle_listings
  for each row execute function public.set_updated_at();

-- RENAVAM e chassi: cifrados na aplicação (AES-256-GCM, chave fora do banco).
-- Nunca expostos em anúncios. Acesso: vendedor e moderadores, com auditoria.
create table public.listing_verifications (
  id               uuid primary key default gen_random_uuid(),
  listing_id       uuid not null references public.vehicle_listings(id) on delete cascade,
  renavam_cipher   text not null,
  chassis_cipher   text not null,
  renavam_last4    char(4),
  plate            text not null,
  document_path    text,
  method           public.verification_method not null default 'documentary',
  status           public.verification_status not null default 'pending',
  reviewed_by      uuid references public.profiles(id),
  reviewed_at      timestamptz,
  review_notes     text,
  created_at       timestamptz not null default now()
);

create table public.listing_favorites (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.vehicle_listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table public.listing_reports (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.vehicle_listings(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id),
  reason      text not null,
  status      text not null default 'open' check (status in ('open','dismissed','actioned')),
  handled_by  uuid references public.profiles(id),
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------- Auditoria (append-only) -----------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  org_id      uuid,
  ip_address  inet,
  user_agent  text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index idx_audit_entity on public.audit_logs(entity_type, entity_id);
create index idx_audit_actor on public.audit_logs(actor_id, created_at desc);
create index idx_audit_org on public.audit_logs(org_id, created_at desc);

-- ---------- LGPD ----------------------------------------------------------
create table public.consents (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       public.consent_kind not null,
  version    text not null,
  granted    boolean not null,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_consents_user on public.consents(user_id, kind, created_at desc);

alter table public.telemetry_sources
  add constraint fk_telemetry_consent foreign key (consent_id) references public.consents(id);

create table public.data_subject_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        public.dsr_kind not null,
  status      public.dsr_status not null default 'open',
  details     text,
  response    text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);
