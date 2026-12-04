-- =====================================================================================================
-- CR-009 part 1: knowledge files and chat attachments (RULE-074..RULE-077; FR-095..FR-098; ADR-019).
-- Design: data-model.md §2.6 (columns, table, triggers, duplicate indexes, backfill D-1..D-3).
-- The in-chat knowledge question (RULE-078: proposal.source_message_id, answer_message_id, choice, origin and
-- source_type `chat`, ops.channel_action kind `kb_question`) comes with CR-009 part 2.
--
-- Applied to staging by hand with the owner's approval (CR-009 D-10). Never edit this file after it has been
-- applied anywhere; add a new migration instead.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Columns and the per-file agent table
-- -----------------------------------------------------------------------------------------------------

-- RULE-074 / RULE-075: a chat attachment (`purpose = context`) belongs to one conversation; purging the
-- conversation purges its attachment rows (the purge deletes their stored objects first, chat module).
alter table public.document
  add column thread_id uuid,
  add column access_scope text not null default 'shared' check (access_scope in ('shared', 'agents')),  -- RULE-076
  add constraint document_thread_fk foreign key (thread_id, account_id)
    references public.thread (id, account_id) on delete cascade;
create index document_thread_idx on public.document (thread_id) where thread_id is not null;

-- RULE-076: the agents a knowledge file is for when its access is `agents`.
create table public.document_agent (
  document_id  uuid not null,
  agent_id     uuid not null,
  account_id   uuid not null,
  primary key (document_id, agent_id),
  foreign key (document_id, account_id) references public.document (id, account_id) on delete cascade,
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade
);
create index document_agent_agent_idx on public.document_agent (agent_id, document_id);

-- RULE-064 / RULE-076: the knowledge file an item (or a pending suggestion) was taken from. Purging the file
-- keeps the items and clears only this link (`set null` on the link column alone, account_id stays).
alter table public.kb_item
  add column source_document_id uuid,
  add constraint kb_item_source_document_fk foreign key (source_document_id, account_id)
    references public.document (id, account_id) on delete set null (source_document_id);
create index kb_item_source_document_idx on public.kb_item (source_document_id)
  where source_document_id is not null;

alter table public.proposal
  add column source_document_id uuid,
  add constraint proposal_source_document_fk foreign key (source_document_id, account_id)
    references public.document (id, account_id) on delete set null (source_document_id);
create index proposal_source_document_idx on public.proposal (source_document_id)
  where source_document_id is not null;

-- RLS like kb_item_agent (ADR-016) and the aal2 requirement of SEC-001 (20261201000000_security_hardening.sql).
alter table public.document_agent enable row level security;
create policy document_agent_owner_select on public.document_agent
  for select to authenticated using (account_id = (select app.current_account()));
create policy document_agent_owner_insert on public.document_agent
  for insert to authenticated
  with check (account_id = (select app.current_account()) and app.account_is_active(account_id));
create policy document_agent_owner_update on public.document_agent
  for update to authenticated
  using (account_id = (select app.current_account()) and app.account_is_active(account_id))
  with check (account_id = (select app.current_account()) and app.account_is_active(account_id));
create policy document_agent_owner_delete on public.document_agent
  for delete to authenticated
  using (account_id = (select app.current_account()) and app.account_is_active(account_id));
create policy document_agent_require_aal2 on public.document_agent as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
revoke all on public.document_agent from anon;
grant select, insert, update, delete on public.document_agent to authenticated;

-- RULE-011 as changed by CR-009 (EC-067): identical files are reused within one kind only.
alter table public.document drop constraint document_sha256_uk;

-- -----------------------------------------------------------------------------------------------------
-- 2. Helpers
-- -----------------------------------------------------------------------------------------------------

-- RULE-077: the name key of a knowledge file (Unicode NFC, trimmed, case-insensitive), as
-- `documentNameKey` in src/modules/documents/service.ts. Used by the backfill check (D-3) only: uniqueness
-- itself stays an application check under the per-account advisory lock (data-model.md §2.6).
create function app.document_name_key(p_filename text) returns text
language sql immutable
set search_path = ''
as $$ select lower(regexp_replace(normalize(p_filename, nfc), '^\s+|\s+$', '', 'g')) $$;

-- Marks the current transaction as a file-access sync (RULE-076) and returns the previous value, so a nested
-- call restores it. Item access may change only through this path for items taken from a file (D-5).
create function app.begin_kb_access_sync() returns text
language plpgsql
set search_path = ''
as $$
declare
  v_prev text := coalesce(current_setting('msq.kb_access_sync', true), '');
begin
  perform set_config('msq.kb_access_sync', 'on', true);
  return v_prev;
end
$$;

create function app.end_kb_access_sync(p_prev text) returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('msq.kb_access_sync', p_prev, true);
end
$$;

-- RULE-076: copies a knowledge file's access to every item taken from it (live or in the Trash) and to its
-- pending suggestions. A file left with no agent after its only agent was deleted (EC-075, D-9) keeps its
-- suggestions as they are (they cannot be accepted until the owner chooses agents) and never becomes shared.
create function app.sync_document_access(p_document uuid) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_scope text;
  v_agents uuid[];
  v_prev text;
begin
  select d.access_scope into v_scope from public.document d where d.id = p_document;
  if v_scope is null then
    return; -- the file is gone (purged or deleted with its account)
  end if;
  select coalesce(array_agg(da.agent_id order by da.agent_id), '{}') into v_agents
  from public.document_agent da where da.document_id = p_document;

  v_prev := app.begin_kb_access_sync();
  update public.kb_item k set scope = v_scope
  where k.source_document_id = p_document and k.scope <> v_scope;
  delete from public.kb_item_agent ka
  using public.kb_item k
  where ka.kb_item_id = k.id and k.source_document_id = p_document
    and (v_scope = 'shared' or not (ka.agent_id = any (v_agents)));
  if v_scope = 'agents' then
    insert into public.kb_item_agent (account_id, kb_item_id, agent_id)
    select k.account_id, k.id, a.agent_id
    from public.kb_item k cross join unnest(v_agents) as a (agent_id)
    where k.source_document_id = p_document
    on conflict do nothing;
  end if;
  if v_scope = 'shared' or cardinality(v_agents) > 0 then
    update public.proposal p
    set scope = v_scope, agent_ids = case when v_scope = 'shared' then '{}'::uuid[] else v_agents end
    where p.source_document_id = p_document and p.kind = 'kb_item' and p.status = 'pending';
  end if;
  perform app.end_kb_access_sync(v_prev);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------------------------------

-- RULE-076 / D-5: an item taken from a file gets its scope from the file (insert, or a new link on Replace,
-- RULE-077); changing the scope of such an item directly is refused (API-054 answers 409 before this).
create function app.kb_item_file_access() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source_document_id is null then
    return new;
  end if;
  if tg_op = 'INSERT' or new.source_document_id is distinct from old.source_document_id then
    select d.access_scope into new.scope from public.document d where d.id = new.source_document_id;
  elsif new.scope is distinct from old.scope
        and coalesce(current_setting('msq.kb_access_sync', true), '') <> 'on' then
    raise exception using errcode = 'check_violation', message = 'KB_ACCESS_FOLLOWS_FILE', hint = 'RULE-076';
  end if;
  return new;
end
$$;
create trigger kb_item_file_access
  before insert or update on public.kb_item
  for each row execute function app.kb_item_file_access();

-- ... and its agents from the file, once the row exists.
create function app.kb_item_file_agents() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_prev text;
begin
  v_prev := app.begin_kb_access_sync();
  delete from public.kb_item_agent ka
  where ka.kb_item_id = new.id
    and not exists (select 1 from public.document_agent da
                    join public.document d on d.id = da.document_id and d.access_scope = 'agents'
                    where da.document_id = new.source_document_id and da.agent_id = ka.agent_id);
  insert into public.kb_item_agent (account_id, kb_item_id, agent_id)
  select new.account_id, new.id, da.agent_id
  from public.document_agent da
  join public.document d on d.id = da.document_id and d.access_scope = 'agents'
  where da.document_id = new.source_document_id
  on conflict do nothing;
  perform app.end_kb_access_sync(v_prev);
  return null;
end
$$;
create trigger kb_item_file_agents
  after insert or update of source_document_id on public.kb_item
  for each row when (new.source_document_id is not null)
  execute function app.kb_item_file_agents();

-- D-5: agents are never added to an item taken from a file except through the file.
create function app.kb_item_agent_follows_file() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('msq.kb_access_sync', true), '') <> 'on'
     and exists (select 1 from public.kb_item k where k.id = new.kb_item_id and k.source_document_id is not null) then
    raise exception using errcode = 'check_violation', message = 'KB_ACCESS_FOLLOWS_FILE', hint = 'RULE-076';
  end if;
  return new;
end
$$;
create trigger kb_item_agent_follows_file
  before insert on public.kb_item_agent
  for each row execute function app.kb_item_agent_follows_file();

-- RULE-017 restore rule (20261123010000): an item with no agent left comes back shared, except an item taken
-- from a file, which keeps the file's access (RULE-076; the file never becomes shared by itself, D-9).
create or replace function app.kb_item_restore_scope() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trashed_at is null and old.trashed_at is not null and new.scope = 'agents'
     and new.source_document_id is null
     and not exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = new.id) then
    new.scope := 'shared';
  end if;
  return new;
end
$$;

-- RULE-076: a change of a file's access (scope or agents) reaches its items and pending suggestions in the
-- same transaction (EC-074: items added later read the file's access when they are stored).
create function app.document_access_changed() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform app.sync_document_access(coalesce(new.document_id, old.document_id));
  return null;
end
$$;
create trigger document_agent_sync
  after insert or delete on public.document_agent
  for each row execute function app.document_access_changed();

create function app.document_scope_changed() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform app.sync_document_access(new.id);
  return null;
end
$$;
create trigger document_scope_sync
  after update of access_scope on public.document
  for each row when (new.access_scope is distinct from old.access_scope)
  execute function app.document_scope_changed();

-- RULE-076: a knowledge file with access `agents` names at least one agent (checked at commit, as RULE-017).
-- The one exception is D-9 / EC-075: when the file's only agent is deleted, the file stays with no agent
-- ("choose agents") until the owner chooses; it never becomes shared by itself.
create function app.check_document_agents(p_document uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.document d
    where d.id = p_document and d.purpose = 'knowledge' and d.access_scope = 'agents'
      and not exists (select 1 from public.document_agent da where da.document_id = d.id)
  ) then
    raise exception using errcode = 'check_violation', message = 'DOCUMENT_ACCESS_REQUIRES_AGENTS',
      hint = 'RULE-076';
  end if;
end
$$;
create function app.document_agents_required() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform app.check_document_agents(new.id);
  return null;
end
$$;
create function app.document_agent_removed() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- An agent that no longer exists was deleted (RULE-067): the file waits for the owner's choice (D-9).
  if exists (select 1 from public.agent a where a.id = old.agent_id) then
    perform app.check_document_agents(old.document_id);
  end if;
  return null;
end
$$;
create constraint trigger document_agents_required
  after insert or update of access_scope, purpose on public.document
  deferrable initially deferred
  for each row execute function app.document_agents_required();
create constraint trigger document_agent_agents_required
  after delete on public.document_agent
  deferrable initially deferred
  for each row execute function app.document_agent_removed();

-- RULE-075 (OQ-16, OQ-17): a chat attachment moves to and from the Trash only with its conversation. The
-- conversation's Trash and restore set the same time on its attachments in the same transaction.
create function app.document_attachment_follows_thread() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.purpose = 'context' and new.trashed_at is distinct from old.trashed_at
     and new.trashed_at is distinct from (select t.trashed_at from public.thread t where t.id = new.thread_id) then
    raise exception using errcode = 'check_violation', message = 'ATTACHMENT_FOLLOWS_THREAD',
      hint = 'RULE-075';
  end if;
  return new;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Backfill of existing data (data-model.md §2.6; owner decisions D-1, D-2, D-3 of 2026-12-04)
-- -----------------------------------------------------------------------------------------------------
create function app.cr009_backfill() returns void
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_new uuid;
  v_list text;
begin
  -- Step 3 (D-1): files stored with "Upload only" and attached to no message become knowledge files. They
  -- have no knowledge items yet, so the Files tab shows them as "not added to knowledge yet".
  update public.document d set purpose = 'knowledge'
  where d.purpose = 'context' and d.thread_id is null
    and not exists (select 1 from public.message_document md where md.document_id = d.id);

  -- Step 6 (D-3): two live knowledge files with the same name stop the migration with a list.
  select string_agg(x.names, '; ' order by x.names) into v_list
  from (select d.account_id::text || ': ' || string_agg(d.filename, ' | ' order by d.created_at) as names
        from public.document d
        where d.purpose = 'knowledge' and d.trashed_at is null
        group by d.account_id, app.document_name_key(d.filename)
        having count(*) > 1) x;
  if v_list is not null then
    raise exception using errcode = 'unique_violation', message = 'CR009_DUPLICATE_KNOWLEDGE_FILE_NAMES',
      detail = v_list,
      hint = 'CR-009 D-3: keep one live knowledge file per name (Replace or delete the others), then apply again';
  end if;

  -- Step 1: a chat file belongs to the conversation of the first message it was attached to. Each further
  -- conversation gets its own copy (new row, chunks copied, its messages re-pointed); the stored objects are
  -- copied by a one-off `document.copy_object` job, so an object key is never shared.
  for r in
    select d.id as document_id, d.account_id, t.thread_id, t.rn
    from public.document d
    cross join lateral (
      select m.thread_id, row_number() over (order by min(m.created_at), m.thread_id) as rn
      from public.message_document md
      join public.message m on m.id = md.message_id
      where md.document_id = d.id
      group by m.thread_id
    ) t
    where d.purpose = 'context' and d.thread_id is null
    order by d.id, t.rn
  loop
    if r.rn = 1 then
      update public.document set thread_id = r.thread_id where id = r.document_id;
    else
      v_new := gen_random_uuid();
      insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, text_key,
                                   status, rejection_reason, no_text_reason, purpose, page_count, thread_id,
                                   created_at)
      select v_new, d.account_id, d.sha256, d.filename, d.mime_type, d.size_bytes,
             'documents/' || d.account_id || '/' || v_new,
             case when d.text_key is null then null else 'doc-text/' || d.account_id || '/' || v_new || '.txt' end,
             d.status, d.rejection_reason, d.no_text_reason, 'context', d.page_count, r.thread_id, d.created_at
      from public.document d where d.id = r.document_id;
      insert into public.document_chunk (account_id, document_id, chunk_no, content)
      select c.account_id, v_new, c.chunk_no, c.content
      from public.document_chunk c where c.document_id = r.document_id;
      update public.message_document md set document_id = v_new
      from public.message m
      where m.id = md.message_id and md.document_id = r.document_id and m.thread_id = r.thread_id;
      insert into ops.job (account_id, kind, payload, max_attempts)
      values (r.account_id, 'document.copy_object',
              jsonb_build_object('documentId', v_new, 'sourceDocumentId', r.document_id), 4);
    end if;
  end loop;

  -- Step 2: attachments are in the Trash exactly when their conversation is (RULE-075).
  update public.document d set trashed_at = t.trashed_at
  from public.thread t
  where d.purpose = 'context' and d.thread_id = t.id and d.trashed_at is distinct from t.trashed_at;

  -- Step 4 (D-2): every existing knowledge file is for the built-in Business Analyst of its account only.
  select string_agg(distinct d.account_id::text, ', ') into v_list
  from public.document d
  where d.purpose = 'knowledge'
    and not exists (select 1 from public.agent a where a.account_id = d.account_id and a.slug = 'business-analyst');
  if v_list is not null then
    raise exception using errcode = 'foreign_key_violation', message = 'CR009_BUSINESS_ANALYST_MISSING',
      detail = v_list, hint = 'CR-009 D-2: each account with knowledge files needs its built-in Business Analyst';
  end if;
  insert into public.document_agent (document_id, agent_id, account_id)
  select d.id, a.id, d.account_id
  from public.document d
  join public.agent a on a.account_id = d.account_id and a.slug = 'business-analyst'
  where d.purpose = 'knowledge'
  on conflict do nothing;
  update public.document set access_scope = 'agents' where purpose = 'knowledge' and access_scope <> 'agents';

  -- Step 5: items (and suggestions) taken from an upload are linked to the knowledge file with that name when
  -- exactly one matches (a live file first); they then follow the file's access (D-5). Others stay unlinked.
  update public.kb_item k set source_document_id = m.document_id
  from (
    select k2.id,
           case when count(d.id) filter (where d.trashed_at is null) = 1
                  then (array_agg(d.id) filter (where d.trashed_at is null))[1]
                when count(d.id) filter (where d.trashed_at is null) = 0 and count(d.id) = 1
                  then (array_agg(d.id))[1]
           end as document_id
    from public.kb_item k2
    join public.document d on d.account_id = k2.account_id and d.purpose = 'knowledge' and d.filename = k2.source_ref
    where k2.source_type = 'upload' and k2.source_document_id is null
    group by k2.id
  ) m
  where k.id = m.id and m.document_id is not null;

  update public.proposal p set source_document_id = m.document_id
  from (
    select p2.id,
           case when count(d.id) filter (where d.trashed_at is null) = 1
                  then (array_agg(d.id) filter (where d.trashed_at is null))[1]
                when count(d.id) filter (where d.trashed_at is null) = 0 and count(d.id) = 1
                  then (array_agg(d.id))[1]
           end as document_id
    from public.proposal p2
    join public.document d on d.account_id = p2.account_id and d.purpose = 'knowledge' and d.filename = p2.source_ref
    where p2.origin = 'upload' and p2.kind = 'kb_item' and p2.source_document_id is null
    group by p2.id
  ) m
  where p.id = m.id and m.document_id is not null;

  perform app.sync_document_access(d.id) from public.document d where d.purpose = 'knowledge';

  select string_agg(k.id::text, ', ' order by k.created_at) into v_list
  from public.kb_item k where k.source_type = 'upload' and k.source_document_id is null;
  if v_list is not null then
    raise notice 'CR-009 backfill: knowledge items from an upload left without a file link (no single file with that name): %',
      v_list;
  end if;
end
$$;
revoke all on function app.cr009_backfill() from public, anon, authenticated;

select app.cr009_backfill();
-- Checks the deferred access rules (RULE-017, RULE-076) on the backfilled rows now, before the constraints below.
set constraints all immediate;
-- A one-off: running it again later would reset every file's access to the Business Analyst.
drop function app.cr009_backfill();

-- -----------------------------------------------------------------------------------------------------
-- 5. Constraints that need the backfilled data
-- -----------------------------------------------------------------------------------------------------

-- RULE-074: a chat attachment has its conversation; a knowledge file has none.
alter table public.document
  add constraint document_purpose_thread_ck check ((purpose = 'context') = (thread_id is not null));

-- RULE-011 / EC-067: identical knowledge files once per account; identical attachments once per conversation.
create unique index document_knowledge_sha256_uk on public.document (account_id, sha256)
  where purpose = 'knowledge';
create unique index document_attachment_sha256_uk on public.document (account_id, thread_id, sha256)
  where purpose = 'context';

create trigger document_attachment_follows_thread
  before update of trashed_at on public.document
  for each row execute function app.document_attachment_follows_thread();

revoke all on all functions in schema app from public, anon;
grant execute on function app.document_name_key(text) to authenticated, service_role;
grant execute on function app.begin_kb_access_sync() to authenticated, service_role;
grant execute on function app.end_kb_access_sync(text) to authenticated, service_role;
grant execute on function app.sync_document_access(uuid) to authenticated, service_role;
grant execute on function app.check_document_agents(uuid) to authenticated, service_role;
