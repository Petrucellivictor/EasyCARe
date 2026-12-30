-- =====================================================================
-- EasyCARe — 0003 Catálogo de manutenção, intervalos, agenda, registros
-- =====================================================================
create type public.vehicle_system as enum (
  'engine','transmission','brakes','cooling','suspension_steering','electrical','tires','other'
);
create type public.maintenance_status as enum (
  'ok',             -- verde: em dia
  'scheduled',      -- azul: programada (no horizonte de planejamento ou agendada)
  'soon',           -- amarelo: próxima
  'urgent',         -- laranja: urgente
  'overdue',        -- vermelho: vencida
  'not_configured', -- sem intervalo confiável cadastrado
  'needs_baseline'  -- sem registro da última realização
);
create type public.performer_type as enum ('self','workshop','third_party');

-- Catálogo de serviços. NÃO contém intervalos universais.
create table public.maintenance_catalog (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[a-z0-9_]+$'),
  system           public.vehicle_system not null,
  name             text not null,
  description      text,
  applies_to       public.vehicle_type[],          -- null = todos os tipos
  conditional_note text,                            -- ex.: "quando aplicável"
  is_inspection    boolean not null default false,
  is_active        boolean not null default true,
  sort_order       int not null default 0,
  created_at       timestamptz not null default now()
);

-- Intervalos por modelo/versão (catálogo técnico) ou por veículo (usuário).
create table public.maintenance_intervals (
  id                     uuid primary key default gen_random_uuid(),
  catalog_id             uuid not null references public.maintenance_catalog(id) on delete cascade,
  model_id               uuid references public.vehicle_models(id) on delete cascade,
  version_id             uuid references public.vehicle_versions(id) on delete cascade,
  vehicle_id             uuid references public.vehicles(id) on delete cascade,
  km_interval            int check (km_interval > 0),
  months_interval        int check (months_interval > 0 and months_interval <= 240),
  severe_km_interval     int check (severe_km_interval > 0),
  severe_months_interval int check (severe_months_interval > 0 and severe_months_interval <= 240),
  year_from              int,
  year_to                int,
  usage_conditions       text,
  technical_notes        text,
  source_type            public.recommendation_source not null,
  source_reference       text,         -- ex.: "Manual do proprietário, ed. 2023, p. 212"
  confidence             public.confidence_level not null,
  is_active              boolean not null default true,
  created_by             uuid references public.profiles(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  -- exatamente um escopo
  check (num_nonnulls(model_id, version_id, vehicle_id) = 1),
  -- pelo menos um critério (km ou tempo)
  check (km_interval is not null or months_interval is not null),
  -- fontes oficiais precisam de referência
  check (source_type = 'user_defined' or source_reference is not null),
  -- intervalo de usuário só no escopo do veículo
  check (source_type <> 'user_defined' or vehicle_id is not null)
);
create unique index uq_interval_vehicle on public.maintenance_intervals(catalog_id, vehicle_id) where vehicle_id is not null and is_active;
create index idx_interval_version on public.maintenance_intervals(catalog_id, version_id) where version_id is not null;
create index idx_interval_model on public.maintenance_intervals(catalog_id, model_id) where model_id is not null;
create trigger trg_intervals_updated before update on public.maintenance_intervals
  for each row execute function public.set_updated_at();

-- Previsões calculadas pelo motor (uma por veículo x item do catálogo).
create table public.maintenance_schedules (
  id                    uuid primary key default gen_random_uuid(),
  vehicle_id            uuid not null references public.vehicles(id) on delete cascade,
  catalog_id            uuid not null references public.maintenance_catalog(id) on delete cascade,
  interval_id           uuid references public.maintenance_intervals(id) on delete set null,
  is_enabled            boolean not null default true,
  status                public.maintenance_status not null default 'not_configured',
  baseline_km           int,
  baseline_date         date,
  baseline_record_id    uuid,          -- FK abaixo
  cycle_key             text,          -- identifica o ciclo atual (dedupe de notificações)
  due_km                int,
  due_date_by_time      date,
  estimated_date_by_km  date,
  estimated_due_date    date,
  due_by                text check (due_by in ('km','time')),
  remaining_km          int,
  remaining_days        int,
  estimated_current_km  int,
  computed_at           timestamptz,
  created_at            timestamptz not null default now(),
  unique (vehicle_id, catalog_id)
);
create index idx_schedules_status on public.maintenance_schedules(status) where is_enabled;

-- Registro de serviço (prontuário). Imutável: correções por anulação.
create table public.maintenance_records (
  id                uuid primary key default gen_random_uuid(),
  vehicle_id        uuid not null references public.vehicles(id) on delete cascade,
  org_id            uuid not null references public.organizations(id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 160),
  performed_at      date not null check (performed_at <= current_date + 1),
  km                int not null check (km >= 0),
  performer_type    public.performer_type not null,
  workshop_id       uuid,                      -- FK em 0005
  service_order_id  uuid,                      -- FK em 0005
  provider_name     text check (char_length(provider_name) <= 160),
  labor_cost_cents  int not null default 0 check (labor_cost_cents >= 0),
  parts_cost_cents  int not null default 0 check (parts_cost_cents >= 0),
  total_cost_cents  int generated always as (labor_cost_cents + parts_cost_cents) stored,
  description       text check (char_length(description) <= 4000),
  notes             text check (char_length(notes) <= 2000),
  is_demo           boolean not null default false,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  voided_at         timestamptz,
  voided_by         uuid references public.profiles(id),
  void_reason       text,
  check ((voided_at is null) = (void_reason is null))
);
create index idx_records_vehicle on public.maintenance_records(vehicle_id, performed_at desc);
create index idx_records_org on public.maintenance_records(org_id, performed_at desc);

alter table public.maintenance_schedules
  add constraint fk_schedule_baseline_record foreign key (baseline_record_id)
  references public.maintenance_records(id) on delete set null;

-- Itens do catálogo cobertos pelo serviço (ex.: óleo + filtro de óleo)
create table public.maintenance_record_items (
  record_id  uuid not null references public.maintenance_records(id) on delete cascade,
  catalog_id uuid not null references public.maintenance_catalog(id),
  primary key (record_id, catalog_id)
);
create index idx_record_items_catalog on public.maintenance_record_items(catalog_id);

-- Peças utilizadas no serviço
create table public.maintenance_record_parts (
  id              uuid primary key default gen_random_uuid(),
  record_id       uuid not null references public.maintenance_records(id) on delete cascade,
  name            text not null,
  brand           text,
  reference       text,
  quantity        numeric(10,2) not null default 1 check (quantity > 0),
  unit_price_cents int check (unit_price_cents >= 0),
  warranty_months int check (warranty_months between 0 and 240),
  warranty_until  date,
  created_at      timestamptz not null default now()
);
create index idx_record_parts_record on public.maintenance_record_parts(record_id);

-- Anexos do serviço (NF, recibos, OS, laudos, fotos, PDFs, garantias)
create table public.maintenance_attachments (
  id           uuid primary key default gen_random_uuid(),
  record_id    uuid not null references public.maintenance_records(id) on delete cascade,
  vehicle_id   uuid not null references public.vehicles(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  doc_type     public.document_type not null default 'other',
  file_name    text not null,
  storage_path text not null unique,
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index idx_attachments_record on public.maintenance_attachments(record_id);
