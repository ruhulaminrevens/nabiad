-- NABIAD v6.268: private chat history of the RAR-AI bot.
--
-- Each office user (Admin, Boss, Staff) has their own chat. Who can do what, enforced here and not only in the app:
--   * a user reads, adds and deletes only their own rows (user_id is always auth.uid(), set by the default; it cannot be sent);
--   * after a row is written only its "meta" can change (a reminder draft becomes saved or discarded), and only by its owner;
--   * nobody reads another person's chat through the app or the API: not the Admin, not a sales login, not the public key;
--   * my_role() is checked too, so an inactive user or an Admin without the second sign-in step reads nothing.
-- People with direct database access (SQL Editor, database backups) can still see the rows. The app's own "Full Data" export
-- and snapshots leave this table out on purpose.
-- The newest 300 messages per user are kept.
--
-- Until this file is applied the live app finds no table and does not show the bot. Nothing else changes.
-- Apply: owner approval, make_backup('manual') first, then run in the SQL Editor. New table only; no existing data is touched.
-- Safe to apply twice.
-- Turn the bot off for everyone, keeping the chats:  revoke select on public.bot_messages from authenticated;
-- Rollback (deletes the chats):  drop table public.bot_messages; drop function public.bot_messages_prune();
begin;

create table if not exists public.bot_messages (
  id uuid primary key,                                   -- made by the app, so sending the same line again after a lost answer adds nothing
  seq bigint generated always as identity,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  who text not null check (who in ('me', 'bot')),
  body text not null check (length(body) between 1 and 6000),
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object' and pg_column_size(meta) <= 4000),
  at timestamptz not null default now()
);
create index if not exists bot_messages_user_seq on public.bot_messages (user_id, seq desc);

alter table public.bot_messages enable row level security;
revoke all on public.bot_messages from anon, authenticated;
grant select, delete on public.bot_messages to authenticated;
grant insert (id, who, body, meta) on public.bot_messages to authenticated;
grant update (meta) on public.bot_messages to authenticated;

drop policy if exists bot_messages_own on public.bot_messages;
create policy bot_messages_own on public.bot_messages for all to authenticated
  using (user_id = (select auth.uid()) and (select public.my_role()) in ('admin', 'boss', 'staff'))
  with check (user_id = (select auth.uid()) and (select public.my_role()) in ('admin', 'boss', 'staff'));

create or replace function public.bot_messages_prune() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.bot_messages m
   where m.user_id = new.user_id
     and m.seq <= (select b.seq from public.bot_messages b where b.user_id = new.user_id order by b.seq desc offset 300 limit 1);
  return null;
end $$;
revoke all on function public.bot_messages_prune() from public, anon, authenticated;
drop trigger if exists bot_messages_prune on public.bot_messages;
create trigger bot_messages_prune after insert on public.bot_messages for each row execute function public.bot_messages_prune();

commit;
