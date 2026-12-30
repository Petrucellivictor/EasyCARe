-- =====================================================================
-- EasyCARe — 0004 Notificações (in-app, e-mail, push; WhatsApp futuro)
-- =====================================================================
create type public.notification_channel as enum ('in_app','email','push','whatsapp');
create type public.delivery_status as enum ('pending','sent','failed','skipped');
create type public.notification_kind as enum (
  'maintenance_due','maintenance_overdue','warranty_expiring','document_expiring',
  'appointment','chat','service_order','billing','system'
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  org_id      uuid references public.organizations(id) on delete cascade,
  vehicle_id  uuid references public.vehicles(id) on delete cascade,
  schedule_id uuid references public.maintenance_schedules(id) on delete set null,
  kind        public.notification_kind not null,
  title       text not null,
  body        text not null,
  link        text,
  data        jsonb not null default '{}'::jsonb,
  -- Chave de deduplicação: usuário + agenda + ciclo + gatilho.
  dedupe_key  text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create unique index uq_notifications_dedupe on public.notifications(dedupe_key) where dedupe_key is not null;
create index idx_notifications_user on public.notifications(user_id, created_at desc);
create index idx_notifications_unread on public.notifications(user_id) where read_at is null;

create table public.notification_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  notification_id     uuid not null references public.notifications(id) on delete cascade,
  channel             public.notification_channel not null,
  status              public.delivery_status not null default 'pending',
  attempts            int not null default 0,
  last_error          text,
  provider_message_id text,
  sent_at             timestamptz,
  created_at          timestamptz not null default now(),
  unique (notification_id, channel)
);
create index idx_deliveries_pending on public.notification_deliveries(status) where status = 'pending';

create table public.notification_preferences (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  in_app          boolean not null default true,
  email           boolean not null default true,
  push            boolean not null default false,
  whatsapp        boolean not null default false check (whatsapp = false), -- habilitar só após integração autorizada
  days_before     int[] not null default '{30,20,15,7,1,0}',
  km_before       int[] not null default '{1000,500,200}',
  overdue_repeat_days int not null default 7 check (overdue_repeat_days between 1 and 90),
  updated_at      timestamptz not null default now()
);
create trigger trg_notif_prefs_updated before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_push_user on public.push_subscriptions(user_id);
