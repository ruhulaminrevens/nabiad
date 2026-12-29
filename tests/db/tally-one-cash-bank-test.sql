-- After schema_tally_one_cash_bank.sql has really run (see run.sh).
\set ON_ERROR_STOP 1
\o /dev/null
select tt.expect(not exists (select 1 from public.tally_vouchers where company = 'NABIAD-CASH & BANK' or counter_company = 'NABIAD-CASH & BANK')
  and not exists (select 1 from public.tally_ledgers where company = 'NABIAD-CASH & BANK') and not exists (select 1 from public.tally_sync_runs where company = 'NABIAD-CASH & BANK'), 'the copy is gone');
select tt.expect((select counter_company from public.tally_vouchers where company = 'Depo' and guid = 'other') = 'Nabiad-Cash & Bank', 'the other side is named as the app knows it');
select tt.expect(not exists ((select * from public.tally_vouchers where company = 'Nabiad-Cash & Bank' except select * from tt.cb) union all (select * from tt.cb except select * from public.tally_vouchers where company = 'Nabiad-Cash & Bank'))
  and (select count(*) from tt.cb) > 0, 'the real book is untouched');
