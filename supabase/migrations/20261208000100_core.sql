-- =====================================================================
-- EasyCARe — 0001 Núcleo: extensões, enums, perfis, organizações, planos
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- Enums ----------------------------------------------------
create type public.platform_role as enum ('user','support','moderator','finance','admin','super_admin');
create type public.org_kind as enum ('personal','family','company');
create type public.org_role as enum ('owner','admin','manager','driver','viewer');

create type public.vehicle_type as enum ('car','motorcycle','pickup','van','truck','bus','other');
create type public.fuel_type as enum ('gasoline','ethanol','flex','diesel','cng','electric','hybrid','other');
create type public.transmission_type as enum ('manual','automatic','automated','cvt','dct','other');
create type public.usage_type as enum ('urban','highway','mixed');

create type public.subscription_status as enum ('trialing','active','past_due','canceled','expired');
create type public.billing_cycle as enum ('monthly','yearly');
create type public.payment_status as enum ('pending','confirmed','received','overdue','refunded','failed','canceled');

-- ---------- Utilitários ----------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- Perfis (1:1 com auth.users) -------------------------------
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text check (char_length(full_name) <= 120),
  phone         text check (char_length(phone) <= 30),
  avatar_path   text,
  platform_role public.platform_role not null default 'user',
  is_demo       boolean not null default false,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- Organizações (conta pessoal, família ou empresa/frota) ----
create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  kind       public.org_kind not null default 'personal',
  name       text not null check (char_length(name) between 1 and 120),
  owner_id   uuid not null references public.profiles(id) on delete restrict,
  tax_id     text,                 -- CPF/CNPJ do titular da cobrança (opcional)
  is_demo    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_organizations_owner on public.organizations(owner_id);
create trigger trg_organizations_updated before update on public.organizations
  for each row execute function public.set_updated_at();

create table public.organization_members (
  org_id     uuid not null references public.organizations(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       public.org_role not null default 'viewer',
  invited_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index idx_org_members_user on public.organization_members(user_id);

create table public.organization_invitations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  email       text not null,
  role        public.org_role not null default 'viewer' check (role <> 'owner'),
  token_hash  text not null unique,     -- só o hash do token é armazenado
  invited_by  uuid not null references public.profiles(id),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);
create index idx_org_invites_org on public.organization_invitations(org_id);

-- ---------- Planos e assinaturas ---------------------------------------
create table public.subscription_plans (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (code ~ '^[a-z0-9_]+$'),
  name                text not null,
  description         text,
  min_vehicles        int  not null default 0 check (min_vehicles >= 0),
  max_vehicles        int  check (max_vehicles is null or max_vehicles >= min_vehicles), -- null = ilimitado
  max_members         int  check (max_members is null or max_members >= 1),
  storage_quota_mb    int  not null default 100 check (storage_quota_mb >= 0),
  price_monthly_cents int  not null default 0 check (price_monthly_cents >= 0),
  price_yearly_cents  int  not null default 0 check (price_yearly_cents >= 0),
  currency            char(3) not null default 'BRL',
  trial_days          int  not null default 0 check (trial_days >= 0),
  features            jsonb not null default '{}'::jsonb,
  is_public           boolean not null default true,
  is_active           boolean not null default true,
  sort_order          int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger trg_plans_updated before update on public.subscription_plans
  for each row execute function public.set_updated_at();

create table public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  org_id                   uuid not null references public.organizations(id) on delete cascade,
  plan_id                  uuid not null references public.subscription_plans(id),
  status                   public.subscription_status not null default 'active',
  billing_cycle            public.billing_cycle not null default 'monthly',
  current_period_start     timestamptz not null default now(),
  current_period_end       timestamptz,
  trial_ends_at            timestamptz,
  cancel_at_period_end     boolean not null default false,
  canceled_at              timestamptz,
  gateway                  text,              -- ex.: 'asaas'
  gateway_customer_id      text,
  gateway_subscription_id  text unique,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
-- Uma única assinatura vigente por organização
create unique index uq_subscriptions_current on public.subscriptions(org_id)
  where status in ('trialing','active','past_due');
create trigger trg_subscriptions_updated before update on public.subscriptions
  for each row execute function public.set_updated_at();

create table public.subscription_events (
  id              bigint generated always as identity primary key,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  org_id          uuid not null references public.organizations(id) on delete cascade,
  event           text not null,   -- created, upgraded, downgraded, canceled, renewed, payment_failed...
  from_plan_id    uuid references public.subscription_plans(id),
  to_plan_id      uuid references public.subscription_plans(id),
  actor_id        uuid references public.profiles(id),
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index idx_sub_events_sub on public.subscription_events(subscription_id);

-- Pagamentos: nunca armazenar dados de cartão. Apenas referências do gateway.
create table public.payments (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  subscription_id    uuid references public.subscriptions(id) on delete set null,
  amount_cents       int not null check (amount_cents >= 0),
  currency           char(3) not null default 'BRL',
  status             public.payment_status not null default 'pending',
  method             text,          -- pix, boleto, credit_card (token no gateway)
  due_date           date,
  paid_at            timestamptz,
  gateway            text not null,
  gateway_payment_id text not null,
  invoice_url        text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (gateway, gateway_payment_id)
);
create index idx_payments_org on public.payments(org_id);
create trigger trg_payments_updated before update on public.payments
  for each row execute function public.set_updated_at();

-- Webhooks recebidos (idempotência)
create table public.payment_webhook_events (
  id           bigint generated always as identity primary key,
  gateway      text not null,
  event_id     text not null,
  event_type   text not null,
  payload      jsonb not null,
  processed_at timestamptz,
  error        text,
  created_at   timestamptz not null default now(),
  unique (gateway, event_id)
);
