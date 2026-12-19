-- =====================================================================================================
-- CR-020 Wave C slice C1, step M3 `wave_c_private_items` (ADR-030 §1, §2; ADR-022 §3, §4; ADR-036 M3; SEC-057).
-- US-119, US-120 (groundwork), FR-137, RULE-118, RULE-126.
-- Design: data-model.md §2.12.1 ("owner_user_id uuid not null on private tables", "share_scope"), §2.12.3.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Apply after 20261219010000 (M2), as one transaction.
--
-- What it does to existing data (account 1, ADR-036):
--   * `owner_user_id` is added to every table that is private to a member and backfilled with the account owner's
--     user id (the only person of every account today); new rows take the user of the account context
--     (`default app.current_user_id()`), so a row written without a context fails instead of being ownerless;
--   * high-volume children carry the owner too, held equal to the parent's by a composite foreign key
--     `(parent_id, account_id, owner_user_id)`, so the policy is a column comparison;
--   * `kb_item` and `document` get `owner_user_id` (creator) and `share_scope` (`private` | `members` | `account`);
--     every existing item becomes `account` (individual accounts share everything with their one user);
--   * `ops.job.user_id`: the member a job runs as (backfilled with the owner); a request may queue work only for
--     itself in its own account (SEC-057).
-- STOP AND LIST: an account without an active owner (no one to give its rows to) stops the migration with the list.
--
-- Rollback (only before the C1 code is deployed): restore the M1 `*_tenant` policies of the listed tables, drop the
-- composite foreign keys, the `*_owner_uk` unique constraints and the new columns. Prefer a forward fix.
-- =====================================================================================================

do $$
declare
  conflicts text;
begin
  select string_agg('account ' || a.id || ': no active owner', '; ' order by a.id) into conflicts
  from public.account a
  where not exists (select 1 from public.membership m
                    where m.account_id = a.id and m.role = 'owner' and m.state = 'active');
  if conflicts is not null then
    raise exception 'WAVE_C_M3_CONFLICTS: %', conflicts
      using hint = 'ADR-036: nothing was changed. Resolve each listed account with the owner, then apply again.';
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 1. `owner_user_id` on private tables and knowledge (ADR-030 §1, §2)
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'thread', 'message', 'chat_turn', 'message_citation', 'message_document', 'answer_rating',
    'document', 'kb_item', 'reminder', 'task', 'note', 'meeting', 'meeting_chunk', 'mom',
    'scheduled_task', 'task_run', 'reported_item', 'daily_report', 'proposal',
    'notification', 'notification_delivery', 'channel_link', 'link_code', 'export_job']
  loop
    execute format('alter table public.%I add column owner_user_id uuid', t);
    execute format(
      'update public.%I x set owner_user_id = m.user_id from public.membership m '
      || 'where m.account_id = x.account_id and m.role = ''owner'' and m.state = ''active''', t);
    execute format('alter table public.%I alter column owner_user_id set default app.current_user_id()', t);
    execute format('alter table public.%I alter column owner_user_id set not null', t);
    execute format('create index %I on public.%I (account_id, owner_user_id)', t || '_owner_idx', t);
  end loop;
end
$$;

alter table public.kb_item
  add column share_scope text not null default 'account' check (share_scope in ('private', 'members', 'account'));
alter table public.document
  add column share_scope text not null default 'account' check (share_scope in ('private', 'members', 'account'));

-- -----------------------------------------------------------------------------------------------------
-- 2. Children follow their parent's owner (composite foreign keys, ADR-022 §4)
-- -----------------------------------------------------------------------------------------------------
alter table public.thread add constraint thread_owner_uk unique (id, account_id, owner_user_id);
alter table public.message add constraint message_owner_uk unique (id, account_id, owner_user_id);
alter table public.meeting add constraint meeting_owner_uk unique (id, account_id, owner_user_id);
alter table public.scheduled_task add constraint scheduled_task_owner_uk unique (id, account_id, owner_user_id);
alter table public.notification add constraint notification_owner_uk unique (id, account_id, owner_user_id);

alter table public.message add constraint message_thread_owner_fk
  foreign key (thread_id, account_id, owner_user_id) references public.thread (id, account_id, owner_user_id)
  on delete cascade;
alter table public.chat_turn add constraint chat_turn_thread_owner_fk
  foreign key (thread_id, account_id, owner_user_id) references public.thread (id, account_id, owner_user_id)
  on delete cascade;
alter table public.message_citation add constraint message_citation_message_owner_fk
  foreign key (message_id, account_id, owner_user_id) references public.message (id, account_id, owner_user_id)
  on delete cascade;
alter table public.message_document add constraint message_document_message_owner_fk
  foreign key (message_id, account_id, owner_user_id) references public.message (id, account_id, owner_user_id)
  on delete cascade;
alter table public.answer_rating add constraint answer_rating_message_owner_fk
  foreign key (message_id, account_id, owner_user_id) references public.message (id, account_id, owner_user_id)
  on delete cascade;
alter table public.meeting_chunk add constraint meeting_chunk_meeting_owner_fk
  foreign key (meeting_id, account_id, owner_user_id) references public.meeting (id, account_id, owner_user_id)
  on delete cascade;
alter table public.mom add constraint mom_meeting_owner_fk
  foreign key (meeting_id, account_id, owner_user_id) references public.meeting (id, account_id, owner_user_id)
  on delete cascade;
alter table public.task_run add constraint task_run_scheduled_task_owner_fk
  foreign key (scheduled_task_id, account_id, owner_user_id)
  references public.scheduled_task (id, account_id, owner_user_id) on delete cascade;
alter table public.reported_item add constraint reported_item_scheduled_task_owner_fk
  foreign key (scheduled_task_id, account_id, owner_user_id)
  references public.scheduled_task (id, account_id, owner_user_id) on delete cascade;
alter table public.notification_delivery add constraint notification_delivery_notification_owner_fk
  foreign key (notification_id, account_id, owner_user_id)
  references public.notification (id, account_id, owner_user_id) on delete cascade;

-- -----------------------------------------------------------------------------------------------------
-- 3. Tenant policies: private rows only for their owner; knowledge by scope (ADR-022 §4, ADR-030 §2)
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'thread', 'message', 'chat_turn', 'message_citation', 'message_document', 'answer_rating',
    'reminder', 'task', 'note', 'meeting', 'meeting_chunk', 'mom',
    'scheduled_task', 'task_run', 'reported_item', 'daily_report', 'proposal',
    'notification', 'notification_delivery', 'channel_link', 'link_code', 'export_job']
  loop
    execute format('drop policy %I on public.%I', t || '_tenant', t);
    execute format(
      'create policy %I on public.%I for all to msq_app '
      || 'using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id())) '
      || 'with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))',
      t || '_tenant', t);
  end loop;
end
$$;

-- Knowledge read rule (ADR-030 §2): `account` → every active member; `members` → creator, owner and admins (the
-- chosen-member list arrives with C6); `private` → creator only. Writes: the creator, or owner and admins for
-- shared items (C6 adds the "members insert only private items" refinement).
drop policy kb_item_tenant on public.kb_item;
create policy kb_item_tenant on public.kb_item for all to msq_app
  using (account_id = (select app.current_account())
         and (share_scope = 'account'
              or owner_user_id = (select app.current_user_id())
              or (share_scope = 'members' and (select app.current_member_role()) in ('owner', 'admin'))))
  with check (account_id = (select app.current_account())
              and (owner_user_id = (select app.current_user_id())
                   or (share_scope <> 'private' and (select app.current_member_role()) in ('owner', 'admin'))));

-- Documents: knowledge files follow the knowledge rule; chat attachments (`context`) are private to their owner.
drop policy document_tenant on public.document;
create policy document_tenant on public.document for all to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (purpose = 'knowledge'
                  and (share_scope = 'account'
                       or (share_scope = 'members' and (select app.current_member_role()) in ('owner', 'admin'))))))
  with check (account_id = (select app.current_account())
              and (owner_user_id = (select app.current_user_id())
                   or (purpose = 'knowledge' and share_scope <> 'private'
                       and (select app.current_member_role()) in ('owner', 'admin'))));

-- -----------------------------------------------------------------------------------------------------
-- 4. Jobs run as the member who queued them (ADR-022 §3, SEC-057)
-- -----------------------------------------------------------------------------------------------------
alter table ops.job add column user_id uuid;
update ops.job j set user_id = m.user_id from public.membership m
  where m.account_id = j.account_id and m.role = 'owner' and m.state = 'active';
-- Jobs of accounts deleted meanwhile cannot run any more; they keep a null user and the claim skips them.
alter table ops.job alter column user_id set default app.current_user_id();
create index job_account_user_idx on ops.job (account_id, user_id);

drop policy job_tenant_select on ops.job;
drop policy job_tenant_insert on ops.job;
create policy job_tenant_select on ops.job for select to msq_app
  using (account_id = (select app.current_account()) and user_id = (select app.current_user_id()));
create policy job_tenant_insert on ops.job for insert to msq_app
  with check (account_id = (select app.current_account()) and user_id = (select app.current_user_id()));

-- Deviation D-C1-3 (progress.md §C1; question Q-C1-2 in the C1 PR): features cancel or bring forward their own
-- queued work (reminders, tracking tasks, document parsing, exports, delete everything). `msq_app` may change only
-- the scheduling columns of its own jobs, and only to `queued` or `cancelled`: it can never change who a job runs
-- as, its kind or its payload, which is the risk SEC-057 closes.
grant update (status, last_error_code, run_at, lock_token, updated_at) on ops.job to msq_app;
create policy job_tenant_update on ops.job for update to msq_app
  using (account_id = (select app.current_account()) and user_id = (select app.current_user_id())
         and status in ('queued', 'running'))
  with check (account_id = (select app.current_account()) and user_id = (select app.current_user_id())
              and status in ('queued', 'cancelled'));

-- The owner of an account, for the system steps that queue account-level work (ADR-022 §3: run with the owner's id).
create function app.account_owner(p_account uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.membership m
  where m.account_id = p_account and m.role = 'owner' and m.state = 'active'
$$;
revoke execute on function app.account_owner(uuid) from public, msq_app;
grant execute on function app.account_owner(uuid) to msq_system;

-- -----------------------------------------------------------------------------------------------------
-- 5. Realtime: a thread topic is open only to the thread's owner (ADR-022 §6)
-- -----------------------------------------------------------------------------------------------------
create or replace function app.realtime_topic_allowed(p_topic text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_topic like 'thread:%' then exists (
      select 1 from public.thread t
      join public.membership m on m.account_id = t.account_id
      where 'thread:' || t.id::text = p_topic
        and t.trashed_at is null
        and t.owner_user_id = (select auth.uid())
        and m.user_id = (select auth.uid()) and m.state = 'active')
    when p_topic like 'notifications:%' then exists (
      select 1 from public.membership m
      where p_topic = 'notifications:' || m.account_id::text
        and m.user_id = (select auth.uid()) and m.state = 'active')
    else false
  end
$$;
