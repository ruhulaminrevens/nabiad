-- Read-only catalog snapshot used by scripts/migration-evidence.py.
-- Run it in the Supabase SQL editor (or any read-only session) and save the
-- single JSON value as a file. It reads system catalogs only and changes nothing.
select json_build_object(
  'tables',    (select json_agg(table_name) from information_schema.tables where table_schema = 'public'),
  'columns',   (select json_agg(table_name || '.' || column_name) from information_schema.columns where table_schema = 'public'),
  'policies',  (select json_agg(tablename || ':' || policyname) from pg_policies where schemaname in ('public', 'storage')),
  'functions', (select json_agg(json_build_object('n', p.proname, 'md5', md5(regexp_replace(p.prosrc, '\s+', '', 'g'))))
                from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public')
) as catalog;
