-- App brand theme: colour template / custom palette chosen by the Admin on Admin -> Brand (v6.244).
-- Adds one nullable column app_brand.theme (null = built-in NABIAD Indigo) and app_brand_set_theme(),
-- Admin only and audit-logged. The value is a small JSON object of #rrggbb colours:
--   {"k": "ocean" | "custom" | ..., "p": "#2563eb", "s": "#0891b2", "a": "#22d3ee", "side": "brand" | "dark"}
-- Everyone can already read app_brand (the login page shows the brand before sign-in).
-- Needs schema_app_brand.sql first. Safe to run twice. Run after a backup: select make_backup('manual');
-- Rollback: drop function if exists public.app_brand_set_theme(jsonb); alter table public.app_brand drop column if exists theme;
begin;

alter table public.app_brand add column if not exists theme jsonb;
alter table public.app_brand drop constraint if exists app_brand_theme_chk;
alter table public.app_brand add constraint app_brand_theme_chk check (
  theme is null or (
    jsonb_typeof(theme) = 'object'
    and length(theme::text) <= 300
    and coalesce(theme->>'k', '') ~ '^[a-z]{1,16}$'
    and coalesce(theme->>'p', '') ~ '^#[0-9a-f]{6}$'
    and coalesce(theme->>'s', '') ~ '^#[0-9a-f]{6}$'
    and coalesce(theme->>'a', '') ~ '^#[0-9a-f]{6}$'
    and coalesce(theme->>'side', 'brand') in ('brand', 'dark')
  ));

create or replace function public.app_brand_set_theme(p_theme jsonb)
returns public.app_brand
language plpgsql security definer set search_path = public as $$
declare r public.app_brand; nm text; t jsonb;
begin
  if coalesce(my_role(), '') <> 'admin' then raise exception 'not allowed'; end if;
  select name into nm from profiles where id = auth.uid();
  -- keep only the known keys, lower-case colours; json null or {} means the built-in theme
  if p_theme is null or jsonb_typeof(p_theme) <> 'object' or p_theme = '{}'::jsonb then
    t := null;
  else
    t := jsonb_build_object('k', lower(p_theme->>'k'), 'p', lower(p_theme->>'p'), 's', lower(p_theme->>'s'),
                            'a', lower(p_theme->>'a'), 'side', coalesce(p_theme->>'side', 'brand'));
  end if;
  update app_brand set theme = t, updated_at = now(), updated_by = coalesce(nm, 'admin')
  where id = 1
  returning * into r;
  insert into audit_log(user_name, tbl, action, row_key, old, new)
    values (coalesce(nm, 'admin'), 'app_brand', 'update', 'Brand theme', null,
            coalesce(t, jsonb_build_object('k', 'nabiad')));
  return r;
end $$;
revoke execute on function public.app_brand_set_theme(jsonb) from public, anon;
grant execute on function public.app_brand_set_theme(jsonb) to authenticated;

commit;
