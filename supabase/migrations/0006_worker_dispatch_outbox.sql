-- Migration 0006: durable dispatch outbox for browser-apply tasks.
--
-- One outbox row per browser-apply task records whether the on-demand worker
-- has been signalled. No task data or user data is duplicated here: the
-- queue remains the source of truth. Server-side code uses the service-role
-- connection; anon/authenticated clients get no access at all.

create table if not exists public.worker_dispatch_outbox (
  id text primary key,
  task_id text not null unique references public.automation_tasks(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending', 'leased', 'accepted', 'failed')),
  attempts integer not null default 0,
  next_retry_at timestamptz,
  last_attempt_at timestamptz,
  error_category text,
  created_at timestamptz,
  updated_at timestamptz,
  workflow_run_id text,
  execution_status text,
  tasks_processed integer,
  tasks_succeeded integer,
  tasks_failed integer
);

create index if not exists idx_worker_dispatch_outbox_state on public.worker_dispatch_outbox(state);
create index if not exists idx_worker_dispatch_outbox_next_retry_at on public.worker_dispatch_outbox(next_retry_at);
create index if not exists idx_worker_dispatch_outbox_state_next_retry on public.worker_dispatch_outbox(state, next_retry_at);
create index if not exists idx_worker_dispatch_outbox_task_id on public.worker_dispatch_outbox(task_id);

alter table public.worker_dispatch_outbox enable row level security;

-- Supabase provides anon/authenticated roles; plain local PostgreSQL does not.
-- Guard the REVOKE so the migration is portable to disposable local databases.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.worker_dispatch_outbox from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.worker_dispatch_outbox from authenticated';
  end if;
end
$$;
