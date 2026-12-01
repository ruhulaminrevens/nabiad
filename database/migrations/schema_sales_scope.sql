-- NABIAD v6.212: groundwork for Sales Person roles (SM / ASM / RSM), phase 1.
-- Adds a level and a manager to each sales person (dist_asms), lets the Admin link a login (profiles) to a sales person,
-- and adds the functions that decide which parties a sales person may see: their own parties (dist_parties.asm = their name)
-- plus the parties of everyone below them. Phase 1 uses this only for the Admin "view as user" preview; it creates no new
-- role and changes no existing access. Safe to run more than once. Manual backup first (select make_backup('manual');).
begin;

alter table public.dist_asms add column if not exists level text;
alter table public.dist_asms add column if not exists manager_id uuid references public.dist_asms(id) on delete set null;
do $$ begin
  alter table public.dist_asms add constraint dist_asms_level_chk check (level is null or level in ('SM','ASM','RSM'));
exception when duplicate_object then null; end $$;
create index if not exists dist_asms_manager on public.dist_asms(manager_id);

alter table public.profiles add column if not exists sales_person_id uuid references public.dist_asms(id) on delete set null;

-- a sales person cannot report to themself or to anyone below them
create or replace function public.dist_asm_manager_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.manager_id is null then return new; end if;
  if new.manager_id = new.id then raise exception 'sales_manager_self' using errcode = '23514'; end if;
  if exists (with recursive below(id, depth) as (
      select a.id, 1 from public.dist_asms a where a.manager_id = new.id
      union all select a.id, b.depth + 1 from public.dist_asms a join below b on a.manager_id = b.id where b.depth < 50)
    select 1 from below where id = new.manager_id) then
    raise exception 'sales_manager_loop' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists dist_asm_manager_guard_trg on public.dist_asms;
create trigger dist_asm_manager_guard_trg before insert or update of manager_id on public.dist_asms
  for each row execute function public.dist_asm_manager_guard();

-- the sales person and everyone below them (depth-limited, so a bad row can never loop)
create or replace function public.sales_team_ids(p_person uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with recursive team(id, depth) as (
    select a.id, 0 from public.dist_asms a where a.id = p_person
    union all select a.id, t.depth + 1 from public.dist_asms a join team t on a.manager_id = t.id where t.depth < 50)
  select distinct id from team
$$;

-- parties a login may see; empty when the login is not linked to a sales person
create or replace function public.sales_party_ids(p_user uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.dist_parties p
  where lower(btrim(p.asm)) in (
    select lower(btrim(a.name)) from public.dist_asms a
    where a.id in (select public.sales_team_ids(pr.sales_person_id) from public.profiles pr where pr.id = p_user and pr.sales_person_id is not null))
$$;

-- for the Admin "view as user" preview: the scope the target user would have
create or replace function public.admin_view_as_scope(p_target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare person uuid;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'admin_only' using errcode = '42501'; end if;
  select pr.sales_person_id into person from public.profiles pr where pr.id = p_target;
  if person is null then return jsonb_build_object('scoped', false); end if;
  return jsonb_build_object(
    'scoped', true,
    'person', (select jsonb_build_object('id', a.id, 'name', a.name, 'level', a.level) from public.dist_asms a where a.id = person),
    'team', coalesce((select jsonb_agg(a.name order by a.name) from public.dist_asms a where a.id in (select public.sales_team_ids(person))), '[]'::jsonb),
    'party_ids', coalesce((select jsonb_agg(x) from public.sales_party_ids(p_target) x), '[]'::jsonb));
end $$;

revoke all on function public.dist_asm_manager_guard() from public, anon, authenticated;
revoke all on function public.sales_team_ids(uuid) from public, anon, authenticated;
revoke all on function public.sales_party_ids(uuid) from public, anon, authenticated;
revoke all on function public.admin_view_as_scope(uuid) from public, anon;
grant execute on function public.admin_view_as_scope(uuid) to authenticated;

commit;
