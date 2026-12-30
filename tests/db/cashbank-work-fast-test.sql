-- schema_cashbank_work_fast.sql: the new work list gives exactly the old answer (made-up data only).
-- run.sh keeps the function of schema_tally_posting_reliability_v1.sql as public.old_cashbank_work().
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
-- both lists with their order; claimed_guids has no promised order inside
create function pg_temp.answer(f text) returns text language plpgsql as $$
declare r text;
begin
  execute format($q$select coalesce(string_agg(concat_ws('~', n, collection_id, kind, snapshot, coalesce(previous::text, 'null'), party, reserved, tally_guid,
      tally_master_id, tally_voucher_number, tally_alter_id, (select string_agg(g, ',' order by g) from unnest(claimed_guids) g)), E'\n' order by n), '')
    from (select row_number() over () n, w.* from public.%I() w) z$q$, f) into r;
  return r;
end $$;
create function pg_temp.kinds() returns text language sql as $$
  select string_agg(kind || '/' || reserved, ' ' order by kind, reserved) from (select distinct kind, reserved from public.list_cashbank_posting_work()) k $$;

set session_replication_role = replica;   -- any state can be set directly, without the guards
truncate dist_collections, distribution_posting_queue, cashbank_posting_queue cascade;
insert into dist_parties select md5('p' || g)::uuid, 'Party ' || g from generate_series(1, 5) g on conflict do nothing;
update distribution_posting_settings set eligible_from = '2026-11-01', automatic_enabled = true, cashbank_enabled = true, cashbank_from_date = '2026-11-01',
  pilot_bridge_user_id = '00000000-0000-0000-0000-00000000000b';
select set_config('t.role', 'bridge', false), set_config('t.uid', '00000000-0000-0000-0000-00000000000b', false), setseed(0.42);

-- 40 rounds of random states, 60 collections each (never more than the limit of 100), then one round over the limit
do $$
declare i int; n int; differ int := 0; rows_seen int := 0; seen text := ''; o text; w text;
begin
  for i in 1..41 loop
    n := case when i = 41 then 1500 else 60 end;
    delete from dist_collections; delete from distribution_posting_queue; delete from cashbank_posting_queue;
    insert into dist_collections (id, date, party_id, party, amount, account, status, created_at, updated_at)
      select md5(i || 'c' || g)::uuid, date '2026-10-28' + (random() * 20)::int, case when random() < .7 then md5('p' || (1 + (random() * 5)::int))::uuid end, 'Free ' || g,
             (random() * 5)::int * 100, (array['BBL-1', 'IBBL-2', ' Cash ', 'bKash 1', 'NAGAD-9', '', '  ', null, 'DBBL-3', 'BBL-1'])[1 + (random() * 9)::int],
             (array['approved', 'approved', 'approved', 'cancelled', 'pending'])[1 + (random() * 4)::int],
             timestamptz '2026-12-01' + (random() * 5)::int * interval '1 hour', clock_timestamp() - (case when random() < .3 then 1 else 60 end) * interval '1 second'
        from generate_series(1, n) g;
    insert into distribution_posting_queue (collection_id, snapshot, verified_at)
      select id, jsonb_build_object('date', date, 'party_id', party_id, 'amount', case when random() < .3 then amount + 1 else amount end, 'account', account, 'extra', 1),
             case when random() < .7 then now() end from dist_collections where random() < .6;
    insert into cashbank_posting_queue (collection_id, snapshot, send_reserved_at, review_reason, tally_guid, tally_voucher_number, tally_alter_id, tally_master_id, verified_at,
        matched_manual, correction_snapshot, correction_reserved_at, correction_review_reason, cancel_reserved_at, tally_cancelled_at, cancel_review_reason, manual_completed_at)
      select c.id, coalesce(case when random() < .6 then public.cashbank_source_snapshot(c.id) end, jsonb_build_object('date', c.date, 'party_id', c.party_id, 'amount', 7, 'account', c.account)),
             case when random() < .6 then now() end, case when random() < .3 then 'why' end, case when random() < .8 then 'g-' || c.id end, 'n', 'a', 'm',
             case when random() < .7 then now() end, random() < .15, '{"amount": 9, "date": "2026-11-02"}', case when random() < .2 then now() end, case when random() < .3 then 'why' end,
             case when random() < .1 then now() end, case when random() < .1 then now() end, case when random() < .3 then 'why' end, case when random() < .1 then now() end
        from dist_collections c where random() < .7;
    o := pg_temp.answer('old_cashbank_work'); w := pg_temp.answer('list_cashbank_posting_work');
    if o is distinct from w then differ := differ + 1; end if;
    rows_seen := rows_seen + (select count(*) from public.list_cashbank_posting_work());
    seen := seen || ' ' || coalesce(pg_temp.kinds(), '');
  end loop;
  perform pg_temp.check(differ = 0, 'same rows, values and order as before in 41 random rounds');
  perform pg_temp.check(rows_seen > 400 and seen like '%post/false%' and seen like '%post/true%' and seen like '%correct/false%' and seen like '%correct/true%'
    and seen like '%cancel/false%' and seen like '%cancel/true%', 'the rounds covered every kind of work');
  perform pg_temp.check((select count(*) from public.list_cashbank_posting_work()) = 100, 'the last round is cut at 100 rows');
end $$;

-- who gets an answer: every switch, alone
create function pg_temp.both_empty() returns boolean language sql as $$ select pg_temp.answer('old_cashbank_work') = '' and pg_temp.answer('list_cashbank_posting_work') = '' $$;
create table pg_temp.keep as select * from distribution_posting_settings;
update distribution_posting_settings set automatic_enabled = false, pilot_collection_id = (select collection_id from public.list_cashbank_posting_work() limit 1);
select pg_temp.check(pg_temp.both_empty(), 'automatic posting off, even for the pilot collection: no work');
update distribution_posting_settings set automatic_enabled = true, cashbank_enabled = false;  select pg_temp.check(pg_temp.both_empty(), 'Cash & Bank off: no work');
update distribution_posting_settings set cashbank_enabled = true, eligible_from = null;       select pg_temp.check(pg_temp.both_empty(), 'no Distribution start date: no work');
update distribution_posting_settings set eligible_from = '2026-11-01', cashbank_from_date = null;
select pg_temp.check(pg_temp.both_empty(), 'no Cash & Bank start date: no work');
update distribution_posting_settings s set cashbank_from_date = k.cashbank_from_date, cashbank_skip_accounts = '{}', pilot_collection_id = k.pilot_collection_id from pg_temp.keep k;
select pg_temp.check(pg_temp.answer('old_cashbank_work') = pg_temp.answer('list_cashbank_posting_work') and not pg_temp.both_empty(), 'no skipped accounts: same answer');
select set_config('t.uid', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.check(pg_temp.both_empty(), 'another Bridge login: no work');
select set_config('t.role', 'admin', false), set_config('t.uid', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.check(pg_temp.both_empty(), 'not the Bridge role: no work');
select pg_temp.check(has_function_privilege('authenticated', 'public.list_cashbank_posting_work()', 'execute')
  and not has_function_privilege('anon', 'public.list_cashbank_posting_work()', 'execute'), 'grants as before');
set session_replication_role = origin;
