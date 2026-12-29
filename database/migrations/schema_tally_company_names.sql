-- NABIAD: company names as Tally has them now, and a light "something new arrived" mark (Bridge 1.9.1, app v6.305).
--
-- Why:
--   * A company renamed in Tally had to be corrected by hand in the Bridge, the database and the app. The first name of a
--     company stays its key everywhere (vouchers, ledgers, posting, reconcile, saved filters); this table holds the name
--     Tally uses now, and the app shows that one. Nothing else has to change, so a rename can never lose or double a row.
--   * An open app page showed the figures it had read up to 5 minutes ago. tally_live_mark() is one tiny read that tells the
--     page when the last change came from Tally, so it reads again only then.
--
-- What this adds (no existing row changes when the file is run):
--   * tally_company_names (company = first name, tally_name = name in Tally now). No direct access; the functions below only.
--   * tally_set_company_names(names jsonb): the Bridge login gives the full list {first name: name now}; an empty list = all
--     companies have their first name. Also notes when a Bridge of 1.9.1 or later was last seen (tally_refresh_state 'names').
--   * tally_live_mark(): {"at": time of the last change from Tally, "names": {...}} for signed-in office users (not Sales).
--
-- Apply: owner approval, fresh backup first:  select make_backup('manual');   Safe to run twice.
-- Needs schema_tally_bridge.sql, schema_tally_snapshot_skip_unchanged.sql, schema_tally_live_sync.sql.
-- Verify afterwards (read-only):  select proname from pg_proc where proname in ('tally_set_company_names', 'tally_live_mark');   -- 2 rows
-- Rollback:
--   drop function public.tally_live_mark(); drop function public.tally_set_company_names(jsonb); drop table public.tally_company_names;

create table if not exists public.tally_company_names (
  company text primary key,
  tally_name text not null check (length(tally_name) between 1 and 200),
  updated_at timestamptz not null default now()
);
alter table public.tally_company_names enable row level security;
revoke all on public.tally_company_names from public, anon, authenticated;

create or replace function public.tally_set_company_names(p_names jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare changed boolean; n integer;
begin
  if not is_tally_bridge() then raise exception 'bridge only' using errcode = '42501'; end if;
  if jsonb_typeof(p_names) is distinct from 'object' then raise exception 'bad names' using errcode = '22023'; end if;
  if (select count(*) from jsonb_each(p_names)) > 100
     or exists (select 1 from jsonb_each(p_names) e where jsonb_typeof(e.value) <> 'string' or btrim(e.value #>> '{}') = '' or length(e.value #>> '{}') > 200) then
    raise exception 'bad names' using errcode = '22023';
  end if;
  delete from tally_company_names where not p_names ? company;
  get diagnostics n = row_count; changed := n > 0;
  insert into tally_company_names as t (company, tally_name)
    select e.key, btrim(e.value) from jsonb_each_text(p_names) e
    on conflict (company) do update set tally_name = excluded.tally_name, updated_at = now() where t.tally_name <> excluded.tally_name;
  get diagnostics n = row_count; changed := changed or n > 0;
  insert into tally_refresh_state (job, sig, computed_at, checked_at) values ('names', 'names', now(), now())
    on conflict (job) do update set checked_at = now(), computed_at = case when changed then now() else tally_refresh_state.computed_at end;
end $$;

create or replace function public.tally_live_mark()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(my_role(), 'sales') = 'sales' then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'at', (select max(computed_at) from tally_refresh_state where job in ('live', 'group_bi', 'names')),
    'names', coalesce((select jsonb_object_agg(company, tally_name) from tally_company_names), '{}'::jsonb));
end $$;

revoke all on function public.tally_set_company_names(jsonb) from public, anon;
revoke all on function public.tally_live_mark() from public, anon;
grant execute on function public.tally_set_company_names(jsonb) to authenticated;
grant execute on function public.tally_live_mark() to authenticated;
