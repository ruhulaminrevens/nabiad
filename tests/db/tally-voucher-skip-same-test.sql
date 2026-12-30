-- schema_tally_voucher_skip_same.sql on a throw-away database (made-up data only). Runs after the other Tally checks.
\set ON_ERROR_STOP 1
\o /dev/null
alter table public.tally_vouchers add column if not exists alter_id bigint;
alter table public.tally_vouchers alter column amount type numeric(16,2);
drop policy if exists skip_b on public.tally_vouchers;
create policy skip_b on public.tally_vouchers to authenticated using (is_tally_bridge()) with check (is_tally_bridge());
grant select, insert, update on public.tally_vouchers to authenticated;
-- what the Bridge sends: an upsert of whole vouchers with a new synced_at (PostgREST, resolution=merge-duplicates)
create function tt.send(g text, amt numeric, ledger text, alt bigint, narr text default 'n', canc boolean default false) returns void language sql as $$
  insert into public.tally_vouchers (company, guid, vdate, vtype, vno, narration, amount, entries, counter_company, alter_id, cancelled, deleted, synced_at)
    values ('Skip Co', g, '2026-11-05', 'Receipt', '1', narr, amt, jsonb_build_array(jsonb_build_object('ledger', ledger, 'amount', -amt), jsonb_build_object('ledger', 'Sales', 'amount', amt)),
            null, alt, canc, false, clock_timestamp())
    on conflict (company, guid) do update set vdate = excluded.vdate, vtype = excluded.vtype, vno = excluded.vno, narration = excluded.narration, amount = excluded.amount,
      entries = excluded.entries, counter_company = excluded.counter_company, alter_id = excluded.alter_id, cancelled = excluded.cancelled, deleted = excluded.deleted, synced_at = excluded.synced_at $$;
grant usage on schema tt to authenticated; grant execute on all functions in schema tt to authenticated;
create table tt.skip_seen as select ctid as at, synced_at, guid from public.tally_vouchers where false;
create function tt.written(g text) returns boolean language plpgsql security definer as $$   -- was a new row version stored since the last look?
declare r boolean;
begin
  select v.ctid is distinct from t.at into r from public.tally_vouchers v left join tt.skip_seen t on t.guid = v.guid where v.company = 'Skip Co' and v.guid = g;
  delete from tt.skip_seen where guid = g; insert into tt.skip_seen select ctid, synced_at, guid from public.tally_vouchers where company = 'Skip Co' and guid = g;
  return r;
end $$;
grant execute on function tt.written(text) to authenticated;

set t.role = 'bridge'; set role authenticated;
select tt.send('a', 100, 'Bank', 1), tt.send('b', 50, 'Bank', 2);
select tt.expect(tt.written('a') and tt.written('b'), 'new vouchers are stored');
select tt.send('a', 100, 'Bank', 1), tt.send('b', 50.00, 'Bank', 2);
select tt.expect(not tt.written('a') and not tt.written('b'), 'the same vouchers again: nothing is written');
select tt.send('a', 100, 'Bank new name', 1);
select tt.expect(tt.written('a') and (select entries->0->>'ledger' = 'Bank new name' from public.tally_vouchers where company = 'Skip Co' and guid = 'a'), 'ledger renamed, same alter_id: written');
select tt.send('a', 101, 'Bank new name', 3);                    select tt.expect(tt.written('a'), 'amount changed: written');
select tt.send('a', 101, 'Bank new name', 4);                    select tt.expect(tt.written('a'), 'only alter_id changed: written');
select tt.send('a', 101, 'Bank new name', 4, null);              select tt.expect(tt.written('a'), 'narration removed (null): written');
select tt.send('a', 101, 'Bank new name', 4, null);              select tt.expect(not tt.written('a'), 'same with a null: not written');
select tt.send('a', 101, 'Bank new name', 4, null, true);        select tt.expect(tt.written('a'), 'cancelled: written');
update public.tally_vouchers set deleted = true, synced_at = clock_timestamp() where company = 'Skip Co' and guid = 'b';
select tt.expect(tt.written('b'), 'marked deleted: written');
select tt.send('b', 50, 'Bank', 2);
select tt.expect(tt.written('b') and (select not deleted from public.tally_vouchers where company = 'Skip Co' and guid = 'b'), 'back in Tally: written, no longer deleted');
reset role;

-- "last synced" of a company
create function tt.last(c text) returns timestamptz language sql as $$ select last_synced_at from public.tally_bi_company where company = c $$;
update public.tally_vouchers set vno = 'x', synced_at = '2026-11-10' where company = 'Skip Co';
select public.tally_bi_refresh(true);
select tt.expect(tt.last('Skip Co') = '2026-11-10', 'no sync run known: the newest voucher');
insert into public.tally_sync_runs (company, kind, started_at, finished_at, ok) values ('Skip Co', 'daybook', '2026-11-11 18:00+00', '2026-11-11 18:05+00', true), ('Skip Co', 'daybook', '2026-11-12 18:00+00', '2026-11-12 18:05+00', false);
select pg_stat_force_next_flush(); select pg_sleep(0.1);
select public.tally_bi_refresh(true);
select tt.expect(tt.last('Skip Co') = '2026-11-11 18:05+00', 'a sync that brought nothing new counts, a failed one does not');
insert into public.tally_sync_runs (company, kind, started_at, finished_at, ok) values ('Skip Co', 'daybook', '2026-11-13 18:00+00', '2026-11-13 18:05+00', true);
create table tt.skip_state as select skipped, computed_at from public.tally_refresh_state where job = 'group_bi';
select public.tally_bi_refresh();
select tt.expect((select s.skipped = t.skipped + 1 and s.computed_at = t.computed_at from public.tally_refresh_state s, tt.skip_state t where job = 'group_bi') and tt.last('Skip Co') = '2026-11-13 18:05+00',
  'summary not computed again, last synced still moves');
set t.role = 'bridge'; set role authenticated;
select public.tally_live_touch('Skip Co', array[date '2026-11-01']);
reset role;
create table tt.skip_live as select tt.last('Skip Co') as at;
select public.tally_bi_refresh(true);
select tt.expect((select at > now() - interval '1 minute' and at = tt.last('Skip Co') from tt.skip_live), 'a rebuild does not move a live time back');
select tt.expect(not has_function_privilege('authenticated', 'public.tally_bi_mark_synced()', 'execute') and not has_function_privilege('anon', 'public.tally_bi_mark_synced()', 'execute'), 'helper has no API access');
