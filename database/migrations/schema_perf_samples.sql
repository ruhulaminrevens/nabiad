-- NABIAD: speed samples recorded by the app itself (performance P2, owner's choice 2026-12-01: "Auto measure in app").
--
-- From v6.213 the app measures, for every page it opens, the time from the page change until the page shows content
-- (and once per load the start-up time), and sends these numbers here in small batches. Nothing else is stored:
-- no amounts, party names, record ids, query text or tokens. Demo mode, offline use and Admin "view as user" send nothing.
--
-- Who can do what:
--   * any signed-in active user can INSERT rows for themselves only (user_id is always auth.uid(), set by the default);
--   * only the Admin can read them (Admin Panel / SQL Editor); nobody can update or delete through the API;
--   * rows older than 90 days are removed by a daily cron job.
-- Until this file is applied the app notices the missing table once and stops sending; nothing breaks.
--
-- Apply: owner approval, then run in the SQL Editor (no backup needed: new table only, no existing data touched).
-- Safe to apply twice. Rollback: select cron.unschedule('perf_samples_prune'); drop table public.perf_samples;
--   drop function public.perf_summary(int);
-- Read (Admin, SQL Editor):  select * from public.perf_summary(7);

create table if not exists public.perf_samples (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null default auth.uid(),
  app_version text not null check (length(app_version) between 1 and 20),
  kind text not null check (kind in ('start', 'page')),
  route text not null check (route ~ '^[a-z0-9_]{1,30}$'),
  ms integer not null check (ms between 0 and 120000),
  first_visit boolean not null default false,
  requests smallint not null default 0 check (requests between 0 and 500),
  device text check (length(device) <= 40),
  net text check (length(net) <= 10)
);
create index if not exists perf_samples_at on public.perf_samples (at);
alter table public.perf_samples enable row level security;
revoke all on public.perf_samples from anon, authenticated;
grant insert (app_version, kind, route, ms, first_visit, requests, device, net) on public.perf_samples to authenticated;
grant select on public.perf_samples to authenticated;
drop policy if exists perf_samples_ins on public.perf_samples;
create policy perf_samples_ins on public.perf_samples for insert to authenticated
  with check (user_id = auth.uid() and (select my_role()) is not null);
drop policy if exists perf_samples_read on public.perf_samples;
create policy perf_samples_read on public.perf_samples for select to authenticated
  using ((select my_role()) = 'admin');

-- p50 / p95 per page for the last N days (Admin only)
create or replace function public.perf_summary(p_days int default 7)
returns table (kind text, route text, first_visit boolean, samples bigint, users bigint, p50_ms int, p95_ms int, max_ms int, avg_requests numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if (select my_role()) is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  return query
    select s.kind, s.route, s.first_visit, count(*), count(distinct s.user_id),
           (percentile_cont(0.5) within group (order by s.ms))::int, (percentile_cont(0.95) within group (order by s.ms))::int,
           max(s.ms), round(avg(s.requests), 1)
      from perf_samples s
     where s.at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 90)))
     group by 1, 2, 3 order by 1, 2, 3;
end $$;
revoke all on function public.perf_summary(int) from public, anon;
grant execute on function public.perf_summary(int) to authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('perf_samples_prune', '20 3 * * *', $c$delete from public.perf_samples where at < now() - interval '90 days'$c$);
  end if;
end $$;
