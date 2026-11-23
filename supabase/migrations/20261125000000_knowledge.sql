-- =====================================================================================================
-- Slice 4 (knowledge): documents, Knowledge Base, proposals, web lookups and training.
-- Design: data-model.md §2.1, §2.4, §3; ADR-003 (FTS + trigram; pgvector stays optional and off), ADR-006,
-- ADR-009; api-documentation.md API-045..059, API-106/107. Most tables already exist in the initial schema.
-- =====================================================================================================

-- Documents: why the file was uploaded (API-046 `purpose`), page/slide/sheet count (Document.pageCount) and
-- when processing started (a stuck extraction can be retried).
alter table public.document
  add column purpose text not null default 'context' check (purpose in ('context', 'knowledge')),
  add column page_count integer check (page_count is null or page_count >= 0),
  add column processing_started_at timestamptz;

create index document_list_idx on public.document (account_id, created_at desc) where trashed_at is null;
create index document_purge_idx on public.document (purge_at) where trashed_at is not null;

-- Proposals carry what the KB item would look like (Proposal.agentIds, validity, source) until the owner
-- decides (RULE-016, RULE-020, RULE-048).
alter table public.proposal
  add column agent_ids uuid[] not null default '{}',
  add column title text check (title is null or char_length(title) <= 200),
  add column valid_until date,
  add column source_ref text check (source_ref is null or char_length(source_ref) <= 500),
  add constraint proposal_agents_scope
    check (kind <> 'kb_item' or scope is distinct from 'agents' or cardinality(agent_ids) >= 1),  -- RULE-017
  add constraint proposal_instruction_target
    check (kind <> 'instruction_change' or target_agent_id is not null or status <> 'pending');
create index proposal_list_idx on public.proposal (account_id, status, created_at desc);

-- RULE-020 duplicate check: trigram similarity on the item text (title already has a trigram index).
create index kb_item_body_trgm on public.kb_item using gin (body extensions.gin_trgm_ops);
create index kb_item_list_idx on public.kb_item (account_id, created_at desc) where trashed_at is null;
create index kb_item_purge_idx on public.kb_item (purge_at) where trashed_at is not null;

-- RULE-016: items enter the Knowledge Base only through an owner action. The `kb` module's owner-action
-- functions mark their transaction with `msq.kb_owner_action = on` (set_config, transaction-local); any
-- other insert (an agent tool, a job, a stray query) is refused by the database.
create function app.kb_item_owner_action() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('msq.kb_owner_action', true), '') <> 'on' then
    raise exception using errcode = 'insufficient_privilege', message = 'KB_WRITE_REQUIRES_OWNER_ACTION',
      hint = 'RULE-016';
  end if;
  return new;
end
$$;
create trigger kb_item_owner_action
  before insert on public.kb_item
  for each row execute function app.kb_item_owner_action();

-- RULE-018 purge notices are in-app notifications (type system_alert, source thread_purge); one per thread.
create index notification_source_idx on public.notification (account_id, source_type, source_id);
create index thread_retention_idx on public.thread (account_id, last_message_at)
  where trashed_at is null and not pinned;

-- ADR-009 follow-up: monthly web-lookup counter per search service (quota alert later). No content stored.
create table ops.web_search_usage (
  account_id   uuid not null references public.account (id) on delete cascade,
  usage_month  date not null,
  provider     text not null check (provider in ('tavily', 'brave')),
  lookups      integer not null default 0 check (lookups >= 0),
  failures     integer not null default 0 check (failures >= 0),
  primary key (account_id, usage_month, provider)
);
alter table ops.web_search_usage enable row level security;
revoke all on ops.web_search_usage from anon, authenticated;
grant all on ops.web_search_usage to service_role;
