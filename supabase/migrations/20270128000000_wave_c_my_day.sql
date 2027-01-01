-- CR-043 (US-183..US-185; RULE-189..RULE-192; FR-205..FR-208; ADR-052): My day.
--   1. public.task gets details, its origin and the time when it was done.
--   2. Every live note is copied into a task with the SAME id (RULE-192). The notes stay where they are; only those in the Trash
--      are still used. A task that is deleted for good takes its old note with it.
--   3. public.calendar_link: the event in Outlook or Google that belongs to a task or reminder (RULE-190). No content.
--   4. public.app_action also holds the cards of the Coordinator for own entries (RULE-191), which need no connected calendar,
--      and changes of events that the person makes on the page My day, which belong to no message.
--   5. The time of the last look into a calendar, and how often we look (platform.setting), for each provider.
-- The deployed code keeps working with it.
-- Rollback: drop table public.calendar_link; drop trigger task_note_gone and function app.task_note_gone(); delete the tasks whose id is
-- also an id in public.note; drop the new columns and constraints; delete the rows of public.app_action without a connection or message
-- and with the new kinds, then put `not null` and the old check app_action_kind_check back; drop function app.calendar_look_minutes().

-- 1. Tasks --------------------------------------------------------------------------------------------------------------
alter table public.task
  add column details text check (details is null or char_length(details) between 1 and 20000),
  add column created_via text not null default 'web'
    check (created_via in ('web', 'voice', 'chat', 'telegram', 'teams', 'meeting')),
  add column source_message_id uuid,
  add column done_at timestamptz,
  add constraint task_owner_uk unique (id, account_id, owner_user_id);
update public.task set created_via = 'meeting' where source_meeting_id is not null;
update public.task set done_at = updated_at where status = 'done';
alter table public.reminder add constraint reminder_owner_uk unique (id, account_id, owner_user_id);

-- 2. Notes become tasks without a date (RULE-192, EC-385) -------------------------------------------------------------------
insert into public.task (id, account_id, owner_user_id, title, details, created_via, created_at, updated_at)
select n.id, n.account_id, n.owner_user_id, left(x.line, 300),
       case when btrim(n.body, E' \t\r\n') = x.line and char_length(x.line) <= 300 then null else n.body end,
       n.created_via, n.created_at, n.updated_at
from public.note n
cross join lateral (
  select coalesce((select btrim(l.line, E' \t\r') from regexp_split_to_table(n.body, E'\n') with ordinality l (line, pos)
                   where btrim(l.line, E' \t\r') <> '' order by l.pos limit 1), '—') as line) x
where n.trashed_at is null
  -- While data is being deleted, public.task refuses new rows, and so does this copy.
  and not exists (select 1 from public.account a where a.id = n.account_id and a.status = 'deleting')
on conflict (id) do nothing;

create function app.task_note_gone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.note n where n.id = old.id and n.account_id = old.account_id and n.trashed_at is null;
  return null;
end
$$;
revoke execute on function app.task_note_gone() from public;
create trigger task_note_gone after delete on public.task for each row execute function app.task_note_gone();

-- 3. The event that belongs to an entry ------------------------------------------------------------------------------------
create table public.calendar_link (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.account (id) on delete cascade,
  owner_user_id   uuid not null default app.current_user_id(),
  connection_id   uuid not null,
  task_id         uuid unique,
  reminder_id     uuid unique,
  event_id        text check (char_length(event_id) between 1 and 1000),   -- null until the event was made
  event_version   text check (char_length(event_version) <= 500),          -- the provider's mark that we know
  state           text not null default 'pending' check (state in ('pending', 'ok', 'ask')),  -- ask: the person must act (DEF-055)
  unlink          boolean not null default false,                           -- the tick was taken away: remove the event, keep the entry
  changed_at      timestamptz not null,                                     -- our last change, to compare with the calendar's (EC-387)
  busy_until      timestamptz,                                              -- one request at a time talks to the provider
  created_at      timestamptz not null default now(),
  check (num_nonnulls(task_id, reminder_id) = 1),
  foreign key (connection_id, account_id) references public.app_connection (id, account_id) on delete cascade,
  foreign key (task_id, account_id, owner_user_id) references public.task (id, account_id, owner_user_id) on delete cascade,
  foreign key (reminder_id, account_id, owner_user_id) references public.reminder (id, account_id, owner_user_id) on delete cascade
);
create index calendar_link_connection_idx on public.calendar_link (connection_id, account_id);
create index calendar_link_account_idx on public.calendar_link (account_id, owner_user_id);
alter table public.calendar_link enable row level security;
revoke all on public.calendar_link from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_link to msq_app;
create policy calendar_link_require_aal2 on public.calendar_link as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy calendar_link_tenant on public.calendar_link for all to msq_app
  using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy calendar_link_account_writable_insert on public.calendar_link as restrictive for insert to msq_app
  with check (app.account_writable(account_id));

-- 4. Cards -------------------------------------------------------------------------------------------------------------------
alter table public.app_action
  alter column connection_id drop not null,
  alter column message_id drop not null,
  drop constraint app_action_kind_check,
  add constraint app_action_kind_check check (kind in ('event_create', 'event_update', 'event_cancel', 'mail', 'reply',
                                                       'entry_add', 'entry_change', 'entry_done', 'entry_delete')),
  add constraint app_action_connection_check check (connection_id is not null or kind like 'entry\_%'),
  add constraint app_action_message_check check (message_id is not null or kind like 'event\_%');

-- 5. How often we look --------------------------------------------------------------------------------------------------------
alter table public.app_connection add column looked_at timestamptz;
alter table platform.setting
  add column look_minutes_microsoft smallint not null default 5 check (look_minutes_microsoft between 1 and 1440),
  add column look_minutes_google smallint not null default 30 check (look_minutes_google between 1 and 1440);
create function app.calendar_look_minutes(p_provider text) returns integer
language sql stable security definer set search_path = ''
as $$
  select case p_provider when 'google' then s.look_minutes_google else s.look_minutes_microsoft end::integer
  from platform.setting s
$$;
revoke execute on function app.calendar_look_minutes(text) from public;
grant execute on function app.calendar_look_minutes(text) to msq_app;
