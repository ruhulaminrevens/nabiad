-- Minimal stand-ins for the Tally summary objects, with compute stubs that count their calls. Test databases only.
create table public.tally_vouchers (company text, guid text, vdate date, vno text, amount numeric, entries jsonb, deleted boolean default false);
create table public.tally_ledgers (company text, name text);
create table public.tally_snapshot (key text primary key, data jsonb not null, refreshed_at timestamptz not null default now());
create table public.tally_shared_pairs (a text, b text);
create table public.t_calls (fn text primary key, n int not null);
create function public.t_hit(p text) returns void language sql as $$
  insert into public.t_calls values (p, 1) on conflict (fn) do update set n = t_calls.n + 1 $$;
create function public.tally_overview_compute(a text, b date, c date, d text) returns jsonb language plpgsql as $$ begin perform public.t_hit('overview'); return '{"x":1}'; end $$;
create function public.tally_filters_compute() returns jsonb language plpgsql as $$ begin perform public.t_hit('filters'); return '{}'; end $$;
create function public.tally_balance_compute(a text) returns jsonb language plpgsql as $$ begin perform public.t_hit('balance'); return '{}'; end $$;
create function public.tally_coverage_compute(n int) returns jsonb language plpgsql as $$ begin perform public.t_hit('coverage'); return '{}'; end $$;
create function public.tally_shared_pairs_live() returns setof public.tally_shared_pairs language plpgsql as $$ begin perform public.t_hit('shared'); return; end $$;
insert into public.tally_vouchers values ('A', 'g1', '2026-11-01', '1', 5, '[]', false), ('B', 'g1', '2026-11-01', '1', 5, '[]', false);
insert into public.tally_ledgers values ('A', 'Cash');
