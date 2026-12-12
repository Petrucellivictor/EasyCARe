-- =====================================================================
-- EasyCARe — 0005 Oficinas, agenda, chat, OS, checklists, garantias
-- (Estrutura da Etapa 3; telas em desenvolvimento.)
-- =====================================================================
create type public.workshop_status as enum ('pending','approved','suspended');
create type public.workshop_role as enum ('owner','manager','mechanic','attendant');
create type public.appointment_status as enum ('requested','confirmed','reschedule_proposed','declined','canceled','completed','no_show');
create type public.service_order_status as enum (
  'scheduled','awaiting_dropoff','received','diagnosing','awaiting_approval','awaiting_parts',
  'in_service','testing','completed','ready_for_pickup','delivered','canceled'
);
create type public.item_approval_status as enum ('pending','approved','rejected');
create type public.quote_decision as enum ('approved_all','approved_partial','rejected','clarification_requested');
create type public.checklist_kind as enum ('check_in','check_out');
create type public.grant_scope as enum ('basic','history','documents');

create table public.workshops (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  legal_name     text,
  cnpj           text unique check (cnpj ~ '^[0-9]{14}$'),
  phone          text,
  email          text,
  street         text, number text, district text, city text, state char(2), postal_code text,
  latitude       double precision check (latitude between -90 and 90),
  longitude      double precision check (longitude between -180 and 180),
  description    text,
  specialties    text[] not null default '{}',
  vehicle_types  public.vehicle_type[] not null default '{}',
  opening_hours  jsonb not null default '{}'::jsonb,
  certifications text[] not null default '{}',
  status         public.workshop_status not null default 'pending',
  is_demo        boolean not null default false,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index idx_workshops_city on public.workshops(state, city) where status = 'approved';
create trigger trg_workshops_updated before update on public.workshops
  for each row execute function public.set_updated_at();

create table public.workshop_employees (
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        public.workshop_role not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (workshop_id, user_id)
);
create index idx_ws_employees_user on public.workshop_employees(user_id);

create table public.workshop_services (
  id               uuid primary key default gen_random_uuid(),
  workshop_id      uuid not null references public.workshops(id) on delete cascade,
  catalog_id       uuid references public.maintenance_catalog(id),
  name             text not null,
  description      text,
  price_from_cents int check (price_from_cents >= 0),
  duration_minutes int check (duration_minutes > 0),
  is_active        boolean not null default true
);

-- Clientes da oficina (CRM local). Dados mínimos, por finalidade.
create table public.workshop_customers (
  id          uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  user_id     uuid references public.profiles(id) on delete set null,
  name        text not null,
  phone       text,
  email       text,
  created_at  timestamptz not null default now()
);
create index idx_ws_customers on public.workshop_customers(workshop_id);

create table public.appointments (
  id              uuid primary key default gen_random_uuid(),
  vehicle_id      uuid not null references public.vehicles(id) on delete cascade,
  org_id          uuid not null references public.organizations(id) on delete cascade,
  workshop_id     uuid not null references public.workshops(id) on delete cascade,
  requested_by    uuid not null references public.profiles(id),
  catalog_ids     uuid[] not null default '{}',
  description     text,
  requested_start timestamptz not null,
  confirmed_start timestamptz,
  status          public.appointment_status not null default 'requested',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index idx_appointments_ws on public.appointments(workshop_id, requested_start);
create index idx_appointments_vehicle on public.appointments(vehicle_id);
create trigger trg_appointments_updated before update on public.appointments
  for each row execute function public.set_updated_at();

create table public.appointment_events (
  id             bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  actor_id       uuid references public.profiles(id),
  from_status    public.appointment_status,
  to_status      public.appointment_status not null,
  proposed_start timestamptz,
  note           text,
  created_at     timestamptz not null default now()
);

-- Autorização do proprietário para a oficina acessar o veículo
create table public.vehicle_access_grants (
  id             uuid primary key default gen_random_uuid(),
  vehicle_id     uuid not null references public.vehicles(id) on delete cascade,
  workshop_id    uuid not null references public.workshops(id) on delete cascade,
  scope          public.grant_scope not null default 'basic',
  appointment_id uuid references public.appointments(id) on delete set null,
  granted_by     uuid not null references public.profiles(id),
  expires_at     timestamptz,
  revoked_at     timestamptz,
  created_at     timestamptz not null default now()
);
create index idx_grants_lookup on public.vehicle_access_grants(vehicle_id, workshop_id) where revoked_at is null;

create table public.service_orders (
  id                   uuid primary key default gen_random_uuid(),
  workshop_id          uuid not null references public.workshops(id) on delete restrict,
  number               int not null,
  vehicle_id           uuid not null references public.vehicles(id) on delete restrict,
  customer_id          uuid references public.workshop_customers(id),
  appointment_id       uuid references public.appointments(id),
  entry_km             int check (entry_km >= 0),
  requested_services   text,
  diagnosis            text,
  recommended_services text,
  technician_id        uuid references public.profiles(id),
  estimated_completion timestamptz,
  status               public.service_order_status not null default 'scheduled',
  discount_cents       int not null default 0 check (discount_cents >= 0),
  created_by           uuid references public.profiles(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (workshop_id, number)
);
create trigger trg_so_updated before update on public.service_orders
  for each row execute function public.set_updated_at();

create table public.service_order_items (
  id               uuid primary key default gen_random_uuid(),
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  kind             text not null check (kind in ('part','labor')),
  catalog_id       uuid references public.maintenance_catalog(id),
  description      text not null,
  part_brand       text,
  part_reference   text,
  lot_number       text,
  quantity         numeric(10,2) not null default 1 check (quantity > 0),
  unit_price_cents int not null default 0 check (unit_price_cents >= 0),
  is_additional    boolean not null default false,
  approval_status  public.item_approval_status not null default 'pending',
  approved_at      timestamptz,
  approved_by      uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  -- serviço aprovado exige registro de quem aprovou
  check (approval_status <> 'approved' or (approved_at is not null and approved_by is not null))
);

create table public.service_order_status_history (
  id               bigint generated always as identity primary key,
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  from_status      public.service_order_status,
  to_status        public.service_order_status not null,
  actor_id         uuid references public.profiles(id),
  note             text,
  created_at       timestamptz not null default now()
);

create table public.quote_approvals (
  id               uuid primary key default gen_random_uuid(),
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  decision         public.quote_decision not null,
  item_ids         uuid[] not null default '{}',
  note             text,
  decided_by       uuid not null references public.profiles(id),
  decided_at       timestamptz not null default now(),
  ip_address       inet
);

create table public.checklists (
  id                     uuid primary key default gen_random_uuid(),
  service_order_id       uuid not null references public.service_orders(id) on delete cascade,
  kind                   public.checklist_kind not null,
  performed_by           uuid references public.profiles(id),
  performed_at           timestamptz not null default now(),
  km                     int check (km >= 0),
  fuel_level             smallint check (fuel_level between 0 and 100),
  notes                  text,
  customer_confirmed_at  timestamptz,
  customer_confirmed_by  uuid references public.profiles(id),
  signature_path         text,
  unique (service_order_id, kind)
);

create table public.checklist_items (
  id           uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  section      text not null,
  label        text not null,
  status       text not null check (status in ('ok','attention','damaged','na')),
  note         text,
  photo_path   text
);

create table public.warranties (
  id                    uuid primary key default gen_random_uuid(),
  vehicle_id            uuid not null references public.vehicles(id) on delete cascade,
  workshop_id           uuid references public.workshops(id) on delete set null,
  service_order_item_id uuid references public.service_order_items(id) on delete set null,
  maintenance_record_id uuid references public.maintenance_records(id) on delete set null,
  part_name             text not null,
  manufacturer          text,
  reference             text,
  lot_number            text,
  invoice_path          text,
  installed_at          date not null,
  warranty_until        date,
  km_limit              int,
  conditions            text,
  created_by            uuid references public.profiles(id),
  created_at            timestamptz not null default now(),
  check (warranty_until is null or warranty_until >= installed_at)
);
create index idx_warranties_vehicle on public.warranties(vehicle_id);

create table public.chat_conversations (
  id               uuid primary key default gen_random_uuid(),
  workshop_id      uuid not null references public.workshops(id) on delete cascade,
  org_id           uuid not null references public.organizations(id) on delete cascade,
  vehicle_id       uuid not null references public.vehicles(id) on delete cascade,
  appointment_id   uuid references public.appointments(id) on delete set null,
  service_order_id uuid references public.service_orders(id) on delete set null,
  created_at       timestamptz not null default now()
);

create table public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id),
  kind            text not null default 'text' check (kind in ('text','image','document','quote','system')),
  body            text check (char_length(body) <= 5000),
  attachment_path text,
  created_at      timestamptz not null default now(),
  read_at         timestamptz
);
create index idx_chat_messages_conv on public.chat_messages(conversation_id, created_at);

create table public.reviews (
  id               uuid primary key default gen_random_uuid(),
  workshop_id      uuid not null references public.workshops(id) on delete cascade,
  author_id        uuid not null references public.profiles(id) on delete cascade,
  service_order_id uuid references public.service_orders(id) on delete set null,
  rating           smallint not null check (rating between 1 and 5),
  comment          text check (char_length(comment) <= 2000),
  is_hidden        boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (author_id, service_order_id)
);

-- FKs pendentes de 0003
alter table public.maintenance_records
  add constraint fk_records_workshop foreign key (workshop_id) references public.workshops(id) on delete set null,
  add constraint fk_records_so foreign key (service_order_id) references public.service_orders(id) on delete set null;
