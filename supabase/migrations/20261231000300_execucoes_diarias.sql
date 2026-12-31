-- =====================================================================
-- EasyCARe — Registro das execuções da tarefa diária (DT-027)
-- =====================================================================
-- Só contagens por tarefa: nenhum id, nome ou mensagem de erro. Uma linha sem finished_at
-- é uma execução que não terminou (tempo esgotado, por exemplo).
create table public.job_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  ok          boolean not null default false,
  tasks       jsonb not null default '{}'::jsonb check (jsonb_typeof(tasks) = 'object'),
  check (not ok or finished_at is not null)
);
create index idx_job_runs_started on public.job_runs(started_at desc);

-- Nenhuma política libera acesso: só a chave secreta do servidor lê e grava. A mfa_required é
-- restritiva (não concede nada) e existe em toda tabela do projeto.
alter table public.job_runs enable row level security;
create policy mfa_required on public.job_runs as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
revoke all on public.job_runs from public, anon, authenticated;
grant select, insert, update, delete on public.job_runs to service_role;
