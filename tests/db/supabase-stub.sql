-- Minimal stand-ins for the Supabase objects the posting migrations use. Test databases only.
do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create function public.my_role() returns text language sql stable as $$ select nullif(current_setting('t.role', true), '') $$;
create function public.is_tally_bridge() returns boolean language sql stable as $$ select current_setting('t.role', true) = 'bridge' $$;
create table public.dist_collections (id uuid primary key, date date, party_id uuid, party text, account text, amount numeric,
  status text, decided_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());
create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger touch_dist_col before update on public.dist_collections for each row execute function public.touch_updated_at();
create table public.dist_parties(id uuid primary key, name text);
