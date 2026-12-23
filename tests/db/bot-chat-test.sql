-- RAR-AI bot chat: each user reads and changes only their own rows. Runs as the API role "authenticated".
\o /dev/null
\set a '''00000000-0000-0000-0000-0000000000a1'''
\set b '''00000000-0000-0000-0000-0000000000b2'''
create table if not exists public.profiles (id uuid primary key, name text, email text, role text, active boolean default true);
insert into public.profiles(id, name, role) values (:a, 'Admin', 'admin'), (:b, 'Staff', 'staff');
\i database/migrations/schema_bot_chat.sql
\i database/migrations/schema_bot_chat.sql
grant usage on schema public, auth to anon, authenticated;

create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege then return true; end $$;
create function pg_temp.be(p uuid, r text) returns void language sql as $$
  select set_config('t.uid', coalesce(p::text, ''), false), set_config('t.role', coalesce(r, ''), false); $$;

set role authenticated;
select pg_temp.be(:b, 'staff');
insert into public.bot_messages(id, who, body) values ('10000000-0000-0000-0000-000000000001', 'me', 'staff secret 777');
insert into public.bot_messages(id, who, body) values ('10000000-0000-0000-0000-000000000001', 'me', 'sent again') on conflict (id) do nothing;
do $$ begin
  assert (select count(*) from public.bot_messages) = 1, 'own row is readable, a repeat adds nothing';
  assert (select user_id = auth.uid() from public.bot_messages), 'user_id is the caller';
  assert pg_temp.denied($q$insert into public.bot_messages(id, who, body, user_id) values (gen_random_uuid(), 'me', 'x', '00000000-0000-0000-0000-0000000000a1')$q$), 'user_id cannot be sent';
  assert pg_temp.denied($q$update public.bot_messages set body = 'x'$q$), 'text cannot be changed';
  assert pg_temp.denied($q$update public.bot_messages set user_id = '00000000-0000-0000-0000-0000000000a1'$q$), 'a row cannot be moved to another user';
end $$;
update public.bot_messages set meta = '{"done":"ok"}';
do $$ begin assert (select meta->>'done' from public.bot_messages) = 'ok', 'own meta can change'; end $$;

select pg_temp.be(:a, 'admin');
do $$ declare n int; begin
  assert (select count(*) from public.bot_messages) = 0, 'the Admin does not see a staff chat';
  update public.bot_messages set meta = '{}'; get diagnostics n = row_count; assert n = 0, 'the Admin cannot change it';
  delete from public.bot_messages; get diagnostics n = row_count; assert n = 0, 'the Admin cannot delete it';
end $$;
insert into public.bot_messages(id, who, body) values ('10000000-0000-0000-0000-000000000001', 'bot', 'same id') on conflict (id) do nothing;

select pg_temp.be(:b, null);
do $$ begin
  assert (select count(*) from public.bot_messages) = 0, 'inactive user or missing second step reads nothing';
  assert pg_temp.denied($q$insert into public.bot_messages(id, who, body) values (gen_random_uuid(), 'me', 'x')$q$), '... and writes nothing';
end $$;
select pg_temp.be(:b, 'sales');
do $$ begin
  assert (select count(*) from public.bot_messages) = 0 and pg_temp.denied($q$insert into public.bot_messages(id, who, body) values (gen_random_uuid(), 'me', 'x')$q$), 'a sales login has no chat';
end $$;
select pg_temp.be(:b, 'staff');
do $$ begin assert (select body from public.bot_messages) = 'staff secret 777', 'nobody changed the staff row'; end $$;
reset role;
set role anon;
do $$ begin assert pg_temp.denied('select * from public.bot_messages'), 'the public key reads nothing'; end $$;
reset role;

-- 300 newest rows are kept, and only this user's rows are pruned
set role authenticated;
select pg_temp.be(:a, 'admin');
insert into public.bot_messages(id, who, body) select gen_random_uuid(), 'me', 'n' || g from generate_series(1, 320) g;
do $$ begin
  assert (select count(*) from public.bot_messages) = 300 and (select body from public.bot_messages order by seq limit 1) = 'n21', 'keeps the newest 300';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.bot_messages where user_id = '00000000-0000-0000-0000-0000000000b2') = 1, 'other chats are not pruned';
  delete from public.profiles where id = '00000000-0000-0000-0000-0000000000b2';
  assert (select count(*) from public.bot_messages where user_id = '00000000-0000-0000-0000-0000000000b2') = 0, 'removing a user removes their chat';
  raise notice 'ok: bot chat rows are private to their user';
end $$;
