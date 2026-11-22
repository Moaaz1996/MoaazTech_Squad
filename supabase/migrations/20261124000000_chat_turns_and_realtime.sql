-- =====================================================================================================
-- Slice 3 (chat): retry turns, one active turn per thread, and read-only Realtime access for live replies.
-- Design: ADR-010 (ModelGateway), ADR-017 (live replies over Supabase Realtime Broadcast), API-041..044,
-- RULE-004, RULE-052, EC-007, EC-017. Threads, messages and chat turns already exist in the initial schema.
-- =====================================================================================================

-- API-043: a retry turn regenerates one incomplete or failed agent reply in place (RULE-052, EC-017).
alter table public.chat_turn
  add column retry_message_id uuid,
  add constraint chat_turn_retry_message_fk
    foreign key (retry_message_id, account_id) references public.message (id, account_id) on delete cascade,
  add constraint chat_turn_retry_single check (retry_message_id is null or cardinality(addressees) = 1);

-- EC-007: turns of a thread run one at a time, in order. Finding the next queued turn and checking for a
-- running one is index-only.
create index chat_turn_active_idx on public.chat_turn (thread_id, created_at)
  where status in ('queued', 'running', 'stopping');

-- At most one running turn per thread, whatever code path starts it.
create unique index chat_turn_one_running_uk on public.chat_turn (thread_id)
  where status in ('running', 'stopping');

-- -----------------------------------------------------------------------------------------------------
-- Realtime (ADR-017, API-044). The browser token carries the role `msq_realtime`: it may only read
-- Broadcast messages on its own account's topics (`thread:<id>`, `notifications:<accountId>`). The role has
-- no grants on application tables, so the same token cannot read or write data through any other API.
-- -----------------------------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'msq_realtime') then
    create role msq_realtime nologin noinherit;
  end if;
  -- Let the Supabase services switch to this role for a request carrying it (no-op where they do not exist).
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant msq_realtime to authenticator;
  end if;
end
$$;

-- True when the current caller (JWT `sub`) may read the topic: one of its account's threads, not in the
-- Trash, or its account's notification topic. Security definer: the role itself has no table grants.
create function app.realtime_topic_allowed(p_topic text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_topic like 'thread:%' then exists (
      select 1 from public.thread t
      where 'thread:' || t.id::text = p_topic
        and t.trashed_at is null
        and t.account_id = (select u.account_id from public.app_user u where u.id = (select auth.uid())))
    when p_topic like 'notifications:%' then
      p_topic = 'notifications:' || coalesce(
        (select u.account_id::text from public.app_user u where u.id = (select auth.uid())), '-')
    else false
  end
$$;
revoke all on function app.realtime_topic_allowed(text) from public, anon, authenticated;
grant usage on schema app to msq_realtime;
grant execute on function app.realtime_topic_allowed(text) to msq_realtime, service_role;

-- Read-only Broadcast policy on Supabase's realtime.messages. No insert policy: the token cannot send.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'realtime')
     and to_regclass('realtime.messages') is not null then
    execute 'grant usage on schema realtime to msq_realtime';
    execute 'grant select on realtime.messages to msq_realtime';
    execute $p$
      create policy msq_realtime_read_own_topics on realtime.messages
        for select to msq_realtime
        using (realtime.messages.extension = 'broadcast' and app.realtime_topic_allowed((select realtime.topic())))
    $p$;
  end if;
end
$$;
