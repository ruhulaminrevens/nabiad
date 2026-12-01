-- NABIAD v6.208: audit log for the Admin "view as user" read-only preview.
-- The app starts a preview only after admin_log_view_as(..., 'view_as_start') succeeds, and calls it again with 'view_as_end'.
-- Only an Admin can call it, only for an existing non-Admin user. It changes no data except adding one audit_log row.
-- Safe to run more than once. Take a manual backup first (select make_backup('manual');) and apply with the owner's approval.
begin;

create or replace function public.admin_log_view_as(p_target uuid, p_event text)
returns void language plpgsql security definer set search_path = '' as $$
declare target_email text; target_role text;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_event is null or p_event not in ('view_as_start', 'view_as_end') then raise exception 'bad_event' using errcode = '22023'; end if;
  select p.email, p.role into target_email, target_role from public.profiles p where p.id = p_target;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  if target_role = 'admin' or p_target = auth.uid() then raise exception 'user_not_previewable' using errcode = '42501'; end if;
  insert into public.audit_log(user_name, tbl, action, row_key, new)
    values ((select name from public.profiles where id = auth.uid()), 'users', 'update', target_email,
      jsonb_build_object('event', p_event, 'role', target_role, 'target_id', p_target));
end
$$;
revoke all on function public.admin_log_view_as(uuid, text) from public, anon;
grant execute on function public.admin_log_view_as(uuid, text) to authenticated;

commit;
