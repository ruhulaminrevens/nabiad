-- App brand: logo, company name and tagline shown in the sidebar, login page and window title.
-- One row (id = 1). Everyone can read it (the login page shows it before sign-in); only the Admin
-- changes it, through app_brand_set(). The logo is a small JPEG/PNG/WebP data URL (same rule as
-- profile photos, SEC-01); null means the built-in logo.
-- Safe to run twice. Run after a backup: select make_backup('manual');
-- Rollback: drop function if exists public.app_brand_set(text, text, text, boolean); drop table if exists public.app_brand;
begin;

create table if not exists public.app_brand (
  id smallint primary key default 1 check (id = 1),
  name text not null default 'NABIAD' check (length(btrim(name)) between 1 and 40),
  tagline text not null default 'Smart Finance Suite' check (length(tagline) <= 60),
  logo text check (logo is null or (length(logo) <= 200000 and logo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')),
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.app_brand (id) values (1) on conflict (id) do nothing;

alter table public.app_brand enable row level security;
drop policy if exists p_brand_read on public.app_brand;
create policy p_brand_read on public.app_brand for select to anon, authenticated using (true);
revoke insert, update, delete on public.app_brand from anon, authenticated;
grant select on public.app_brand to anon, authenticated;

create or replace function public.app_brand_set(p_name text, p_tagline text, p_logo text, p_clear_logo boolean default false)
returns public.app_brand
language plpgsql security definer set search_path = public as $$
declare r public.app_brand; nm text;
begin
  if coalesce(my_role(), '') <> 'admin' then raise exception 'not allowed'; end if;
  select name into nm from profiles where id = auth.uid();
  update app_brand set
    name = btrim(coalesce(nullif(btrim(p_name), ''), name)),
    tagline = btrim(coalesce(p_tagline, tagline)),
    logo = case when p_clear_logo then null when p_logo is not null then p_logo else logo end,
    updated_at = now(),
    updated_by = coalesce(nm, 'admin')
  where id = 1
  returning * into r;
  insert into audit_log(user_name, tbl, action, row_key, old, new)
    values (coalesce(nm, 'admin'), 'app_brand', 'update', 'Brand ' || r.name, null,
            jsonb_build_object('name', r.name, 'tagline', r.tagline, 'logo', case when r.logo is null then 'default' else 'custom' end));
  return r;
end $$;
revoke execute on function public.app_brand_set(text, text, text, boolean) from public, anon;
grant execute on function public.app_brand_set(text, text, text, boolean) to authenticated;

commit;
