-- Archive check: Tally's own "Profit & Loss A/c" is counted apart, like the income and expense ledgers.
-- Tally works its balance out itself (profit of the years before, stock included); no voucher makes it, so the check of
-- schema_tally_archive.sql called it different in every file that holds more than one year. Seen on the first real load, 2026-12-31.
-- Only this one function changes: no table, no row, no voucher. The other lines are those of schema_tally_archive.sql.
--
-- Before applying:  select make_backup('manual');
-- Check after applying (as Admin or Boss):  select public.tally_arc_check('<company>');   -- "different": 0
-- Rollback: run tally_arc_check from schema_tally_archive.sql again.
create or replace function public.tally_arc_check(p_company text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' and not is_tally_bridge() then raise exception 'admin or boss only' using errcode = '42501'; end if;
  return (
    with recursive s as (
      select a.id, a.source, a.d_from, a.d_to,
             (select coalesce(sum(bit_count(d.days::bit(32))), 0) from tally_arc_days d where d.src = a.id) = a.d_to - a.d_from + 1 as complete,
             exists (select 1 from tally_arc_ledgers l where l.src = a.id and l.closing is not null) as checked
        from tally_arc_sources a where a.company = p_company),
    pl(name) as (
      select unnest(array['Sales Accounts', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Direct Incomes', 'Indirect Incomes'])
      union select g.name from tally_groups g join pl on g.parent = pl.name where g.company = p_company),
    mv as (select src, ledger, sum(amount) as mv from tally_arc_lines where src in (select id from s where complete and checked) group by 1, 2),
    j as (select l.src, l.name, coalesce(l.opening, 0) + coalesce(mv.mv, 0) as closing, coalesce(l.closing, 0) as tally,
                 coalesce(l.parent, '') in (select name from pl) or (l.name = 'Profit & Loss A/c' and coalesce(l.parent, '') in ('', 'Primary')) as pl
            from tally_arc_ledgers l left join mv on mv.src = l.src and mv.ledger = l.id where l.src in (select id from s where complete and checked)),
    d as (select *, row_number() over (partition by src order by abs(closing - tally) desc, name) as rn from j where not pl and round(closing - tally, 2) <> 0)
    select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'from', s.d_from, 'to', s.d_to, 'complete', s.complete, 'checked', s.checked,
        'ledgers', (select count(*) from j where j.src = s.id and not pl), 'different', (select count(*) from d where d.src = s.id),
        'difference', (select coalesce(sum(abs(closing - tally)), 0) from d where d.src = s.id), 'pl_ledgers', (select count(*) from j where j.src = s.id and pl),
        'rows', (select coalesce(jsonb_agg(jsonb_build_object('ledger', name, 'closing', closing, 'tally', tally) order by rn), '[]'::jsonb) from d where d.src = s.id and rn <= 200)
      ) order by s.d_from), '[]'::jsonb) from s);
end $$;
