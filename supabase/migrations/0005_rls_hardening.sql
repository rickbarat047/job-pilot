-- Migration 0005: close RLS gaps on privileged/system tables.
--
-- These tables contain password hashes, worker heartbeats, cron cursors and
-- review data. They must never be readable or writable through PostgREST by
-- anon/authenticated clients. The application's service-role connection
-- bypasses RLS, so server-side behaviour is unchanged.

-- company_reviews is also created by the app bootstrap (src/lib/schema.ts and
-- src/lib/bootstrap.ts). Declaring it here makes this migration self-contained:
-- it can be applied on its own, and repeated application is harmless.
create table if not exists public.company_reviews (
  id text primary key,
  company_id text not null references public.companies(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  rating integer not null check (rating >= 1 and rating <= 5),
  title text,
  comment text,
  pros text,
  cons text,
  would_recommend integer not null default 0,
  created_at text not null,
  updated_at text not null,
  unique (user_id, company_id)
);
create index if not exists idx_company_reviews_company on public.company_reviews(company_id);

alter table public.users enable row level security;
alter table public.company_career_pages enable row level security;
alter table public.worker_status enable row level security;
alter table public.app_meta enable row level security;
alter table public.company_reviews enable row level security;

-- No policies are created: RLS is default-deny for anon and authenticated.
revoke all on public.users from anon, authenticated;
revoke all on public.company_career_pages from anon, authenticated;
revoke all on public.worker_status from anon, authenticated;
revoke all on public.app_meta from anon, authenticated;
revoke all on public.company_reviews from anon, authenticated;
