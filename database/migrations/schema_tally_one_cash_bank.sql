-- NABIAD: remove the second copy of the Cash & Bank book from the Tally mirror (one-off data correction).
--
-- Why: the Bridge had one Tally book in its list twice, "Nabiad-Cash & Bank" and "NABIAD-CASH & BANK" (Tally does not tell
-- capital letters apart), so every entry was kept twice, and the other companies' entries with Cash & Bank were marked with
-- the upper-case name. The inter-company reconcile looks for "Nabiad-Cash & Bank" and therefore missed them.
--
-- What it does, in one transaction:
--   1. tally_vouchers.counter_company: the upper-case name becomes "Nabiad-Cash & Bank" (about 39,500 vouchers).
--   2. Deletes the rows kept under the upper-case name (vouchers, ledgers, groups, stock, monthly summary, sync history).
--      Your real Cash & Bank entries under "Nabiad-Cash & Bank" are not touched. Tally is not touched.
-- It stops without changing anything when the Bridge is not updated yet (1.9.1 or later), when any copied voucher, ledger, group or stock value has no
-- twin under "Nabiad-Cash & Bank", or when an app setting points at the upper-case name.
--
-- Apply AFTER schema_tally_company_names.sql and after Bridge 1.9.1 has run on the Tally PC with live sync on.
-- Owner approval, no full sync running, fresh backup first:  select make_backup('manual');   Safe to run twice.
-- Verify afterwards (read-only):
--   select count(*) from tally_vouchers where company = 'NABIAD-CASH & BANK' or counter_company = 'NABIAD-CASH & BANK';   -- 0
-- Rollback: not needed for the copy (every row has a twin; add the name in an old Bridge to read it again).

begin;
set local statement_timeout = '10min';
set local lock_timeout = '10s';

do $$
declare
  one constant text := 'Nabiad-Cash & Bank'; copy constant text := 'NABIAD-CASH & BANK';
  seen timestamptz; n bigint; m bigint;
begin
  if not exists (select 1 from tally_vouchers where company = copy or counter_company = copy) and not exists (select 1 from tally_ledgers where company = copy)
     and not exists (select 1 from tally_groups where company = copy) and not exists (select 1 from tally_stock where company = copy) then
    raise notice 'Nothing to do: the copy is already gone.';
  else
    select checked_at into seen from tally_refresh_state where job = 'names';
    if seen is null or exists (select 1 from tally_sync_runs where company = copy and started_at > seen) then
      raise exception 'STOP: update the Bridge on the Tally PC to 1.9.1 first and let live sync run for a minute. Nothing was changed.';
    end if;
    lock table tally_vouchers in share row exclusive mode;     -- the Bridge waits until this is done
    select count(*) into n from tally_vouchers a where a.company = copy
      and not exists (select 1 from tally_vouchers b where b.company = one and b.guid = a.guid and (a.deleted or not b.deleted));
    select count(*) into m from tally_ledgers a where a.company = copy
      and not exists (select 1 from tally_ledgers b where b.company = one and b.name = a.name);
    if n > 0 or m > 0 then
      raise exception 'STOP: % vouchers and % ledgers exist only in the copy. Nothing was changed.', n, m;
    end if;
    select count(*) into n from tally_groups a where a.company = copy
      and not exists (select 1 from tally_groups b where b.company = one and b.name = a.name);
    select count(*) into m from tally_stock a where a.company = copy
      and not exists (select 1 from tally_stock b where b.company = one and b.as_of = a.as_of);
    if n > 0 or m > 0 then
      raise exception 'STOP: % groups and % stock values exist only in the copy. Nothing was changed.', n, m;
    end if;
    if exists (select 1 from tally_roi_rules where company = copy) or exists (select 1 from sales_group_access where company = copy)
       or exists (select 1 from bank_tally_map where company = copy) or exists (select 1 from ic_links where unit_company = copy)
       or exists (select 1 from cashbook_ledgers where ic_company = copy) then
      raise exception 'STOP: an app setting points at the copy. Nothing was changed.';
    end if;
    update tally_vouchers set counter_company = one where counter_company = copy and company <> copy;
    get diagnostics n = row_count;
    delete from tally_vouchers where company = copy;
    get diagnostics m = row_count;
    raise notice '% vouchers corrected, % copied vouchers removed', n, m;
  end if;
  delete from tally_ledgers where company = copy;
  delete from tally_groups where company = copy;
  delete from tally_stock where company = copy;
  delete from tally_ledger_month where company = copy;
  delete from tally_bi_company where company = copy;
  delete from tally_sync_runs where company = copy;
end $$;

commit;
