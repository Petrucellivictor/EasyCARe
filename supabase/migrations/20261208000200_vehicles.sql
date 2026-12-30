-- =====================================================================
-- EasyCARe — 0002 Veículos, catálogo de veículos, especificações, km
-- Suporta carros, motos, picapes, vans, caminhões e ônibus.
-- =====================================================================
create type public.recommendation_source as enum (
  'manufacturer_manual',   -- 1. Manual oficial do fabricante
  'technical_bulletin',    -- 2. Boletim técnico oficial
  'trusted_technical',     -- 3. Dados técnicos de fonte confiável
  'complementary',         -- 4. Recomendação complementar identificada
  'user_defined'           -- Informado pelo usuário/oficina
);
create type public.confidence_level as enum ('high','medium','low');
create type public.odometer_source as enum ('manual','maintenance','workshop_checkin','workshop_checkout','phone_gps','obd2','tracker','oem_api','import');

-- ---------- Base estruturada de veículos (curada pelo Admin) ---------
create table public.vehicle_makes (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  vehicle_types public.vehicle_type[] not null default '{}',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.vehicle_models (
  id           uuid primary key default gen_random_uuid(),
  make_id      uuid not null references public.vehicle_makes(id) on delete restrict,
  name         text not null,
  vehicle_type public.vehicle_type not null,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (make_id, name)
);

create table public.vehicle_versions (
  id           uuid primary key default gen_random_uuid(),
  model_id     uuid not null references public.vehicle_models(id) on delete restrict,
  name         text not null,
  year_from    int check (year_from between 1900 and 2100),
  year_to      int check (year_to between 1900 and 2100),
  engine       text,
  fuel         public.fuel_type,
  transmission public.transmission_type,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  check (year_to is null or year_from is null or year_to >= year_from)
);
create index idx_vehicle_versions_model on public.vehicle_versions(model_id);

-- ---------- Veículos ---------------------------------------------------
create table public.vehicles (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations(id) on delete cascade,
  created_by            uuid references public.profiles(id) on delete set null,
  vehicle_type          public.vehicle_type not null,
  make_id               uuid references public.vehicle_makes(id),
  model_id              uuid references public.vehicle_models(id),
  version_id            uuid references public.vehicle_versions(id),
  make_name             text not null check (char_length(make_name) between 1 and 60),
  model_name            text not null check (char_length(model_name) between 1 and 80),
  version_name          text check (char_length(version_name) <= 120),
  manufacture_year      int  check (manufacture_year between 1900 and 2100),
  model_year            int  check (model_year between 1900 and 2101),
  engine                text check (char_length(engine) <= 60),
  fuel                  public.fuel_type,
  transmission          public.transmission_type,
  category              text check (char_length(category) <= 60),
  plate                 text check (plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  color                 text check (char_length(color) <= 40),
  current_km            int  not null default 0 check (current_km >= 0),
  current_km_updated_at timestamptz not null default now(),
  weekly_km_avg         int  check (weekly_km_avg between 0 and 50000),
  usage_type            public.usage_type not null default 'mixed',
  severe_usage          boolean not null default false,
  severe_conditions     text[] not null default '{}',
  photo_path            text,
  notes                 text check (char_length(notes) <= 2000),
  is_demo               boolean not null default false,
  archived_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (model_year is null or manufacture_year is null or model_year between manufacture_year and manufacture_year + 1)
);
create index idx_vehicles_org on public.vehicles(org_id) where archived_at is null;
create unique index uq_vehicles_org_plate on public.vehicles(org_id, plate) where plate is not null and archived_at is null;
create trigger trg_vehicles_updated before update on public.vehicles
  for each row execute function public.set_updated_at();

-- ---------- Especificações técnicas (catálogo ou do próprio veículo) --
create table public.vehicle_specifications (
  id                    uuid primary key default gen_random_uuid(),
  version_id            uuid references public.vehicle_versions(id) on delete cascade,
  vehicle_id            uuid references public.vehicles(id) on delete cascade,
  oil_capacity_l        numeric(5,2) check (oil_capacity_l > 0 and oil_capacity_l < 100),
  oil_spec              text,
  oil_filter            text,
  spark_plug_spec       text,
  fuel_system           text,
  cooling_system        text,
  transmission_spec     text,
  belts_components      text,
  tire_size_front       text,
  tire_size_rear        text,
  tire_pressure_front   text,
  tire_pressure_rear    text,
  extra                 jsonb not null default '{}'::jsonb,
  source_type           public.recommendation_source not null default 'user_defined',
  source_reference      text,
  confidence            public.confidence_level not null default 'low',
  updated_by            uuid references public.profiles(id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check ((version_id is null) <> (vehicle_id is null))
);
create unique index uq_specs_vehicle on public.vehicle_specifications(vehicle_id) where vehicle_id is not null;
create unique index uq_specs_version on public.vehicle_specifications(version_id) where version_id is not null;
create trigger trg_specs_updated before update on public.vehicle_specifications
  for each row execute function public.set_updated_at();

-- ---------- Leituras de quilometragem (VehicleUsage) ------------------
-- Toda alteração de km passa por um registro autorizado e auditável.
create table public.vehicle_odometer_readings (
  id          bigint generated always as identity primary key,
  vehicle_id  uuid not null references public.vehicles(id) on delete cascade,
  km          int not null check (km >= 0),
  read_at     timestamptz not null default now(),
  source      public.odometer_source not null default 'manual',
  recorded_by uuid references public.profiles(id) on delete set null,
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now()
);
create index idx_odometer_vehicle on public.vehicle_odometer_readings(vehicle_id, read_at desc);

-- Fontes de telemetria futuras (GPS, OBD-II, rastreadores, APIs OEM)
create table public.telemetry_sources (
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid not null references public.vehicles(id) on delete cascade,
  kind        public.odometer_source not null check (kind in ('phone_gps','obd2','tracker','oem_api')),
  provider    text,
  enabled     boolean not null default false,
  consent_id  uuid,              -- FK adicionada em 0007 (consents)
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  disabled_at timestamptz
);

-- ---------- Documentos e fotos do veículo ------------------------------
create type public.document_type as enum (
  'photo','invoice','receipt','service_order','technical_report','warranty','registration','insurance','other'
);

create table public.vehicle_documents (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references public.vehicles(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  doc_type     public.document_type not null default 'other',
  title        text not null check (char_length(title) between 1 and 160),
  storage_path text not null unique,
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  expires_at   date,
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index idx_vehicle_docs_vehicle on public.vehicle_documents(vehicle_id);
