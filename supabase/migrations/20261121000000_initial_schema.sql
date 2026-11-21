-- =====================================================================================================
-- MoaazTech Squad v1 — initial schema
-- Source of truth: docs/04-design/data-model.md (v0.2), ADR-003, ADR-014, ADR-016.
--
-- Conventions (data-model.md §1):
--   * every business table carries account_id (ADR-016) and has row-level security for the
--     `authenticated` role: rows are visible only when account_id = app.current_account();
--   * child tables reference their parent with a composite (parent_id, account_id) foreign key, so a
--     row can never point at another account's data;
--   * enums are text + check; money is bigint micro-units; instants are timestamptz (UTC);
--   * schemas: public (app tables), secure (secrets, no client grants), ops (jobs, sessions, limits).
--
-- Deliberately NOT in this migration (added by the slice that needs them, as new migrations):
--   * pgvector columns / HNSW indexes for optional semantic KB search (knowledge slice, ADR-003 "optional");
--   * pg_cron + pg_net 15-second tick (scheduler slice, ADR-007);
--   * Realtime channel authorisation policies (chat slice, ADR-017);
--   * security-definer KB write functions that enforce RULE-016 (knowledge slice).
-- Never edit this file after it has been applied anywhere; add a new migration instead.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 0. Schemas and extensions
-- -----------------------------------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

create schema if not exists app;     -- helper functions used by policies and triggers
create schema if not exists secure;  -- envelope-encrypted secrets (ADR-014)
create schema if not exists ops;     -- jobs, idempotency, rate limits, sessions

revoke all on schema secure from public;
revoke all on schema ops from public;
revoke all on schema app from public;

-- -----------------------------------------------------------------------------------------------------
-- 1. Helper functions
-- -----------------------------------------------------------------------------------------------------

-- Maintains updated_at on every table that has it (data-model.md §1 "Audit").
create function app.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- RULE-008 / RULE-064: items stay in the Trash for 30 days.
create function app.set_purge_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trashed_at is null then
    new.purge_at := null;
  else
    new.purge_at := new.trashed_at + interval '30 days';
  end if;
  return new;
end
$$;

-- RULE-006: names and aliases are compared after normalisation.
-- NFKC, accents removed, lower case, Arabic letter folding (أ/إ/آ/ٱ→ا, ى→ي, ة→ه),
-- Arabic diacritics and tatweel removed, whitespace collapsed.
create function app.normalize_alias(p_alias text) returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      translate(
        regexp_replace(
          lower(extensions.unaccent('extensions.unaccent'::regdictionary, normalize(p_alias, NFKC))),
          '[ً-ٰٟـ]', '', 'g'
        ),
        'أإآٱىة',
        'اااايه'
      ),
      '\s+', ' ', 'g'
    )
  )
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. Account and identity
-- -----------------------------------------------------------------------------------------------------
create table public.account (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 200),
  status      text not null default 'active' check (status in ('active', 'deleting')),  -- RULE-062
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.app_user (
  id          uuid primary key references auth.users (id) on delete cascade,  -- equals auth.users.id
  account_id  uuid not null references public.account (id) on delete cascade,
  email       text not null check (char_length(email) between 3 and 320),
  role        text not null default 'owner' check (role in ('owner', 'admin', 'member')),  -- admin/member: v2
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index app_user_email_uk on public.app_user (lower(email));
create index app_user_account_idx on public.app_user (account_id);

-- Current caller's account for RLS (ADR-016). Security definer so the lookup itself is not subject to RLS.
create function app.current_account() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.account_id from public.app_user u where u.id = (select auth.uid())
$$;

-- RULE-062: an account in 'deleting' state accepts no writes.
create function app.account_is_active(p_account uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.account a where a.id = p_account and a.status = 'active')
$$;

create table public.owner_settings (
  account_id                 uuid primary key references public.account (id) on delete cascade,
  ui_language                text not null default 'ar' check (ui_language in ('ar', 'en')),
  report_language            text not null default 'ar' check (report_language in ('ar', 'en')),
  answer_language            text not null default 'auto' check (answer_language in ('auto', 'ar', 'en')),
  time_zone                  text not null default 'Asia/Riyadh' check (char_length(time_zone) between 1 and 64),
  daily_report_time          time not null default '21:00',
  daily_report_enabled       boolean not null default true,
  daily_report_channels      text[] not null default array['in_app']
                             check (daily_report_channels <@ array['in_app', 'email', 'telegram']),
  retention_days             integer not null default 365 check (retention_days between 30 and 730),  -- RULE-018
  telegram_expert_access     boolean not null default false,  -- RULE-043: off until the owner switches it on
  light_model_connection_id  uuid,  -- FK added below (ai_connection is created later)
  light_model_id             text check (light_model_id is null or char_length(light_model_id) <= 200),
  budget_unit                text check (budget_unit in ('usd', 'tokens')),  -- RULE-054
  budget_amount              bigint check (budget_amount > 0),
  budget_hard_stop           boolean not null default false,
  semantic_kb_search         boolean not null default false,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  constraint owner_settings_budget_pair check ((budget_unit is null) = (budget_amount is null))
);

-- -----------------------------------------------------------------------------------------------------
-- 3. Secrets and AI connections (ADR-010, ADR-014)
-- -----------------------------------------------------------------------------------------------------
create table secure.secret (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.account (id) on delete cascade,
  ciphertext   bytea not null,                                         -- AES-256-GCM output incl. tag
  iv           bytea not null check (octet_length(iv) = 12),            -- 96-bit IV
  wrapped_dek  bytea not null,                                         -- DEK wrapped with APP_KEK
  kek_version  integer not null check (kek_version > 0),
  created_at   timestamptz not null default now()
);
create index secret_account_idx on secure.secret (account_id);

create table public.ai_connection (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.account (id) on delete cascade,
  purpose     text not null check (purpose in ('chat', 'speech', 'embedding')),
  role        text not null check (role in ('primary', 'backup')),
  provider    text not null check (provider in ('anthropic', 'openai', 'google', 'openrouter', 'groq', 'openai_compatible')),
  label       text check (label is null or char_length(label) <= 100),
  key_last4   char(4) not null,                                        -- RULE-050: only the last 4 characters
  secret_id   uuid not null references secure.secret (id),
  base_url    text check (base_url is null or base_url ~ '^https://'),
  status      text not null default 'active' check (status in ('active', 'invalid', 'out_of_credit')),
  tested_at   timestamptz not null,                                    -- RULE-051: saved only after a passing test
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, account_id)
);
create index ai_connection_account_idx on public.ai_connection (account_id, purpose, role);

alter table public.owner_settings
  add constraint owner_settings_light_model_fk
  foreign key (light_model_connection_id) references public.ai_connection (id) on delete set null;

create table public.data_transfer_ack (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.account (id) on delete cascade,
  provider         text not null check (char_length(provider) between 1 and 50),
  notice_version   integer not null check (notice_version > 0),           -- RULE-012
  acknowledged_at  timestamptz not null default now(),
  unique (account_id, provider, notice_version)
);

-- -----------------------------------------------------------------------------------------------------
-- 4. Agents (FR-001..FR-004, FR-050)
-- -----------------------------------------------------------------------------------------------------
create table public.agent (
  id                   uuid primary key default gen_random_uuid(),
  account_id           uuid not null references public.account (id) on delete cascade,
  slug                 text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name_en              text not null check (char_length(name_en) between 1 and 60),
  name_ar              text not null check (char_length(name_ar) between 1 and 60),
  role_en              text not null check (char_length(role_en) between 1 and 300),
  role_ar              text not null check (char_length(role_ar) between 1 and 300),
  is_builtin           boolean not null default false,
  is_coordinator       boolean not null default false,
  enabled              boolean not null default true,
  disclaimer           text check (disclaimer in ('legal', 'finance', 'hr')),  -- RULE-058
  model_connection_id  uuid references public.ai_connection (id) on delete set null,
  model_id             text check (model_id is null or char_length(model_id) <= 200),
  current_version      integer not null default 1 check (current_version >= 1),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (account_id, slug),
  unique (id, account_id),
  constraint agent_coordinator_enabled check (not is_coordinator or enabled)  -- RULE-067
);
create unique index agent_one_coordinator_uk on public.agent (account_id) where is_coordinator;  -- RULE-067

-- RULE-067: at most 20 enabled agents per account (checked at commit so swaps inside one transaction work).
create function app.check_enabled_agent_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.agent a where a.account_id = new.account_id and a.enabled) > 20 then
    raise exception using errcode = 'check_violation', message = 'AGENT_LIMIT_REACHED', hint = 'RULE-067';
  end if;
  return null;
end
$$;
create constraint trigger agent_enabled_limit
  after insert or update of enabled on public.agent
  deferrable initially deferred
  for each row when (new.enabled)
  execute function app.check_enabled_agent_limit();

-- RULE-067: built-in agents can only be disabled, except when the whole account is deleted (RULE-062).
create function app.prevent_builtin_agent_delete() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_builtin and app.account_is_active(old.account_id) then
    raise exception using errcode = 'check_violation', message = 'BUILTIN_AGENT_NOT_DELETABLE', hint = 'RULE-067';
  end if;
  return old;
end
$$;
create trigger agent_builtin_not_deletable
  before delete on public.agent
  for each row execute function app.prevent_builtin_agent_delete();

create table public.agent_alias (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null,
  agent_id    uuid not null,
  alias       text not null check (char_length(alias) between 1 and 60),
  alias_norm  text generated always as (app.normalize_alias(alias)) stored,
  kind        text not null check (kind in ('name_en', 'name_ar', 'alias')),
  created_at  timestamptz not null default now(),
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade,
  constraint agent_alias_norm_uk unique (account_id, alias_norm)  -- RULE-006
);
create index agent_alias_agent_idx on public.agent_alias (agent_id);
create index agent_alias_norm_trgm on public.agent_alias using gin (alias_norm extensions.gin_trgm_ops);  -- RULE-005

create table public.agent_instruction_version (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null,
  agent_id       uuid not null,
  version_no     integer not null check (version_no >= 1),
  text           text not null check (char_length(text) between 1 and 8000),  -- RULE-047
  restored_from  integer check (restored_from is null or restored_from >= 1),
  created_at     timestamptz not null default now(),
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade,
  unique (agent_id, version_no)
);

-- RULE-047: every save is a new version; versions are never changed.
create function app.prevent_update() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'check_violation', message = 'APPEND_ONLY', hint = tg_table_name;
end
$$;
create trigger agent_instruction_version_append_only
  before update on public.agent_instruction_version
  for each row execute function app.prevent_update();

-- -----------------------------------------------------------------------------------------------------
-- 5. Chat (FR-005..FR-012, ADR-017)
-- -----------------------------------------------------------------------------------------------------
create table public.thread (
  id                       uuid primary key default gen_random_uuid(),
  account_id               uuid not null references public.account (id) on delete cascade,
  title                    text check (title is null or char_length(title) <= 80),
  status                   text not null default 'active' check (status in ('active', 'archived')),
  pinned                   boolean not null default false,
  last_addressees          uuid[] not null default '{}',
  running_summary          text,
  summary_upto_message_id  uuid,  -- FK added below
  last_message_at          timestamptz,
  title_tsv                tsvector generated always as (
                             to_tsvector('simple', coalesce(title, ''))
                             || to_tsvector('arabic', coalesce(title, ''))
                             || to_tsvector('english', coalesce(title, ''))
                           ) stored,
  trashed_at               timestamptz,
  purge_at                 timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (id, account_id)
);
create index thread_list_idx on public.thread (account_id, status, last_message_at desc) where trashed_at is null;
create index thread_title_tsv_idx on public.thread using gin (title_tsv);
create index thread_purge_idx on public.thread (purge_at) where trashed_at is not null;

create table public.chat_turn (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null,
  thread_id         uuid not null,
  owner_message_id  uuid,  -- FK added below
  addressees        uuid[] not null check (cardinality(addressees) >= 1),
  discuss           boolean not null default false,
  current_round     integer not null default 1 check (current_round between 1 and 3),  -- RULE-004
  status            text not null default 'queued'
                    check (status in ('queued', 'running', 'stopping', 'stopped', 'completed', 'failed')),
  stop_requested    boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (thread_id, account_id) references public.thread (id, account_id) on delete cascade
);
create index chat_turn_thread_idx on public.chat_turn (thread_id, created_at desc);

create table public.message (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null,
  thread_id    uuid not null,
  turn_id      uuid references public.chat_turn (id) on delete set null,
  author_type  text not null check (author_type in ('owner', 'agent', 'system')),
  agent_id     uuid references public.agent (id) on delete set null,
  channel      text not null default 'web' check (channel in ('web', 'telegram')),
  content      text not null default '',
  status       text not null default 'complete'
               check (status in ('queued', 'streaming', 'complete', 'incomplete', 'stopped', 'failed')),
  mode         text check (mode in ('single', 'multi', 'review', 'consolidated')),
  round        integer check (round between 1 and 3),  -- RULE-004
  system_code  text check (system_code is null or system_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  tokens_in    integer check (tokens_in >= 0),
  tokens_out   integer check (tokens_out >= 0),
  tsv          tsvector generated always as (
                 to_tsvector('simple', content) || to_tsvector('arabic', content) || to_tsvector('english', content)
               ) stored,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (thread_id, account_id) references public.thread (id, account_id) on delete cascade,
  unique (id, account_id),
  -- RULE-009: owner messages are 1–20,000 characters (the "mentions only" check is in the domain layer).
  constraint message_owner_length check (author_type <> 'owner' or char_length(content) between 1 and 20000)
);
create index message_thread_idx on public.message (thread_id, created_at desc);
create index message_tsv_idx on public.message using gin (tsv);

alter table public.thread
  add constraint thread_summary_upto_fk
  foreign key (summary_upto_message_id) references public.message (id) on delete set null;
alter table public.chat_turn
  add constraint chat_turn_owner_message_fk
  foreign key (owner_message_id) references public.message (id) on delete set null;

-- -----------------------------------------------------------------------------------------------------
-- 6. Documents (FR-014, FR-015, ADR-006)
-- -----------------------------------------------------------------------------------------------------
create table public.document (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.account (id) on delete cascade,
  sha256            text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  filename          text not null check (char_length(filename) between 1 and 255),
  mime_type         text not null check (mime_type in (                         -- RULE-011
                      'application/pdf',
                      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                      'text/plain', 'text/markdown', 'text/csv', 'image/png', 'image/jpeg')),
  size_bytes        bigint not null check (size_bytes between 1 and 26214400),     -- RULE-011: 25 MB
  storage_key       text not null,
  text_key          text,                                                         -- extracted text in R2
  status            text not null default 'awaiting_upload'
                    check (status in ('awaiting_upload', 'processing', 'ready', 'no_text', 'rejected', 'failed')),
  rejection_reason  text check (rejection_reason in
                      ('FILE_TYPE_NOT_ALLOWED', 'FILE_TOO_LARGE', 'FILE_UNREADABLE', 'FILE_PASSWORD_PROTECTED')),
  no_text_reason    text check (no_text_reason in ('scanned_unreadable', 'model_cannot_read_images')),  -- RULE-073
  trashed_at        timestamptz,
  purge_at          timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, account_id),
  constraint document_sha256_uk unique (account_id, sha256)  -- RULE-011: identical file stored once
);

create table public.message_document (
  account_id   uuid not null,
  message_id   uuid not null,
  document_id  uuid not null,
  created_at   timestamptz not null default now(),
  primary key (message_id, document_id),
  foreign key (message_id, account_id) references public.message (id, account_id) on delete cascade,
  foreign key (document_id, account_id) references public.document (id, account_id) on delete cascade
);
create index message_document_document_idx on public.message_document (document_id);

create table public.document_chunk (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null,
  document_id  uuid not null,
  chunk_no     integer not null check (chunk_no >= 0),
  content      text not null,
  tsv          tsvector generated always as (
                 to_tsvector('simple', content) || to_tsvector('arabic', content) || to_tsvector('english', content)
               ) stored,
  created_at   timestamptz not null default now(),
  foreign key (document_id, account_id) references public.document (id, account_id) on delete cascade,
  unique (document_id, chunk_no)
);
create index document_chunk_tsv_idx on public.document_chunk using gin (tsv);

-- -----------------------------------------------------------------------------------------------------
-- 7. Knowledge Base and proposals (FR-020..FR-026)
-- -----------------------------------------------------------------------------------------------------
create table public.kb_item (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.account (id) on delete cascade,
  title             text check (title is null or char_length(title) <= 200),
  body              text not null check (char_length(body) between 1 and 8000),
  scope             text not null default 'shared' check (scope in ('shared', 'agents')),  -- RULE-017
  source_type       text not null check (source_type in ('manual', 'daily_report', 'upload', 'correction')),
  source_ref        text check (source_ref is null or char_length(source_ref) <= 500),
  source_thread_id  uuid references public.thread (id) on delete set null,  -- EC-035: survives thread deletion
  valid_until       date,                                                    -- RULE-019: stale computed at query time
  content_hash      text not null,
  tsv               tsvector generated always as (
                      to_tsvector('simple', coalesce(title, '') || ' ' || body)
                      || to_tsvector('arabic', coalesce(title, '') || ' ' || body)
                      || to_tsvector('english', coalesce(title, '') || ' ' || body)
                    ) stored,
  trashed_at        timestamptz,
  purge_at          timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, account_id)
);
create index kb_item_tsv_idx on public.kb_item using gin (tsv);
create index kb_item_title_trgm on public.kb_item using gin (title extensions.gin_trgm_ops);
create index kb_item_hash_idx on public.kb_item (account_id, content_hash);
create index kb_item_valid_until_idx on public.kb_item (account_id, valid_until);

create table public.kb_item_agent (
  account_id  uuid not null,
  kb_item_id  uuid not null,
  agent_id    uuid not null,
  primary key (kb_item_id, agent_id),
  foreign key (kb_item_id, account_id) references public.kb_item (id, account_id) on delete cascade,
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade
);
create index kb_item_agent_agent_idx on public.kb_item_agent (agent_id, kb_item_id);

-- RULE-017: an item scoped to agents must name at least one agent (checked at commit).
create function app.check_kb_scope(p_kb_item uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.kb_item k
    where k.id = p_kb_item
      and k.scope = 'agents'
      and not exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id)
  ) then
    raise exception using errcode = 'check_violation', message = 'KB_SCOPE_REQUIRES_AGENTS', hint = 'RULE-017';
  end if;
end
$$;
create function app.kb_item_scope_trigger() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform app.check_kb_scope(new.id);
  return null;
end
$$;
create function app.kb_item_agent_scope_trigger() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform app.check_kb_scope(old.kb_item_id);
  return null;
end
$$;
create constraint trigger kb_item_agents_required
  after insert or update of scope on public.kb_item
  deferrable initially deferred
  for each row execute function app.kb_item_scope_trigger();
create constraint trigger kb_item_agent_agents_required
  after delete or update on public.kb_item_agent
  deferrable initially deferred
  for each row execute function app.kb_item_agent_scope_trigger();

create table public.daily_report (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.account (id) on delete cascade,
  report_date  date not null,
  kind         text not null check (kind in ('scheduled', 'on_demand')),
  covers_from  timestamptz not null,
  covers_to    timestamptz not null,
  ai_used      boolean not null default false,  -- RULE-023: no AI call on quiet days
  content      text not null,
  language     text not null check (language in ('ar', 'en')),
  status       text not null default 'generated' check (status in ('generated', 'sent', 'partially_sent')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint daily_report_period check (covers_to >= covers_from)
);
-- RULE-021: one scheduled report per local day.
create unique index daily_report_one_scheduled_per_day on public.daily_report (account_id, report_date)
  where kind = 'scheduled';

create table public.proposal (
  id                    uuid primary key default gen_random_uuid(),
  account_id            uuid not null references public.account (id) on delete cascade,
  kind                  text not null check (kind in ('kb_item', 'instruction_change')),
  origin                text not null check (origin in ('daily_report', 'correction', 'upload')),
  daily_report_id       uuid references public.daily_report (id) on delete set null,
  number                integer check (number >= 1),
  text                  text not null check (char_length(text) between 1 and 8000),
  scope                 text check (scope in ('shared', 'agents')),
  target_agent_id       uuid references public.agent (id) on delete set null,
  source_thread_id      uuid references public.thread (id) on delete set null,
  flag                  text not null default 'none' check (flag in ('none', 'duplicate', 'conflict')),  -- RULE-020
  related_kb_item_id    uuid references public.kb_item (id) on delete set null,
  status                text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'expired')),
  expires_at            timestamptz not null default (now() + interval '7 days'),  -- RULE-024
  decided_at            timestamptz,
  decided_via           text check (decided_via in ('web', 'telegram')),
  resulting_kb_item_id  uuid references public.kb_item (id) on delete set null,  -- EC-063: KB item outlives proposal
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint proposal_decided check (status not in ('accepted', 'rejected') or decided_at is not null)
);
create index proposal_inbox_idx on public.proposal (account_id, status, expires_at);
create unique index proposal_report_number_uk on public.proposal (daily_report_id, number)
  where daily_report_id is not null;

-- RULE-022: at most 10 proposals per daily report.
create function app.check_report_proposal_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.daily_report_id is not null
     and (select count(*) from public.proposal p where p.daily_report_id = new.daily_report_id) >= 10 then
    raise exception using errcode = 'check_violation', message = 'REPORT_PROPOSAL_LIMIT', hint = 'RULE-022';
  end if;
  return new;
end
$$;
create trigger proposal_report_limit
  before insert on public.proposal
  for each row execute function app.check_report_proposal_limit();

create table public.message_citation (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null,
  message_id   uuid not null,
  kind         text not null check (kind in ('web', 'kb', 'document')),
  title        text check (title is null or char_length(title) <= 500),
  url          text check (url is null or url ~ '^https?://'),
  accessed_at  timestamptz,
  kb_item_id   uuid references public.kb_item (id) on delete set null,
  document_id  uuid references public.document (id) on delete set null,
  stale        boolean not null default false,  -- stale at the time the answer was written (RULE-019)
  created_at   timestamptz not null default now(),
  foreign key (message_id, account_id) references public.message (id, account_id) on delete cascade
);
create index message_citation_message_idx on public.message_citation (message_id);

create table public.answer_rating (
  message_id   uuid primary key,
  account_id   uuid not null,
  rating       text not null check (rating in ('good', 'needs_correction')),
  correction   text check (correction is null or char_length(correction) <= 8000),
  proposal_id  uuid references public.proposal (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (message_id, account_id) references public.message (id, account_id) on delete cascade
);

-- -----------------------------------------------------------------------------------------------------
-- 8. Scheduled tracking (FR-028..FR-031, ADR-007)
-- -----------------------------------------------------------------------------------------------------
create table public.scheduled_task (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null,
  agent_id       uuid not null,
  topic          text not null check (char_length(topic) between 1 and 300),
  frequency      text not null check (frequency in ('daily', 'weekly', 'monthly')),
  local_time     time not null,                                                -- owner's zone (RULE-027)
  weekdays       smallint[] not null default '{}'
                 check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),   -- 0 = Sunday … 6 = Saturday
  month_day      smallint check (month_day between 1 and 28),                  -- RULE-026
  channels       text[] not null default array['in_app'] check (channels <@ array['in_app', 'email', 'telegram']),
  status         text not null default 'active' check (status in ('active', 'paused', 'deleted')),
  paused_reason  text check (paused_reason in ('owner', 'agent_disabled')),
  next_run_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade,
  unique (id, account_id),
  constraint scheduled_task_weekly check (frequency <> 'weekly' or cardinality(weekdays) >= 1),   -- RULE-026
  constraint scheduled_task_monthly check (frequency <> 'monthly' or month_day is not null)      -- RULE-026
);
create index scheduled_task_due_idx on public.scheduled_task (next_run_at) where status = 'active';

-- RULE-026: at most 20 active tracking tasks per account (checked at commit).
create function app.check_active_task_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.scheduled_task t where t.account_id = new.account_id and t.status = 'active') > 20 then
    raise exception using errcode = 'check_violation', message = 'TASK_LIMIT_REACHED', hint = 'RULE-026';
  end if;
  return null;
end
$$;
create constraint trigger scheduled_task_active_limit
  after insert or update of status on public.scheduled_task
  deferrable initially deferred
  for each row when (new.status = 'active')
  execute function app.check_active_task_limit();

-- -----------------------------------------------------------------------------------------------------
-- 9. Notifications (FR-040..FR-042, FR-047, ADR-015)
-- -----------------------------------------------------------------------------------------------------
create table public.notification (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.account (id) on delete cascade,
  type         text not null check (type in ('reminder', 'daily_report', 'scheduled_report', 'system_alert')),
  title        text not null check (char_length(title) <= 200),
  body         text,
  link         text check (link is null or char_length(link) <= 2048),
  source_type  text check (source_type is null or char_length(source_type) <= 50),
  source_id    uuid,
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  unique (id, account_id)
);
create index notification_centre_idx on public.notification (account_id, created_at desc);
create index notification_unread_idx on public.notification (account_id) where read_at is null;

create table public.notification_delivery (
  id                   uuid primary key default gen_random_uuid(),
  account_id           uuid not null,
  notification_id      uuid not null,
  channel              text not null check (channel in ('in_app', 'email', 'telegram')),
  status               text not null default 'pending'
                       check (status in ('pending', 'sent', 'retrying', 'failed', 'fallback_used')),
  attempts             integer not null default 0 check (attempts between 0 and 4),  -- RULE-044: 1 + 3 retries
  next_attempt_at      timestamptz,
  last_error_code      text,
  provider_message_id  text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (notification_id, account_id) references public.notification (id, account_id) on delete cascade,
  unique (notification_id, channel)
);
create index notification_delivery_retry_idx on public.notification_delivery (status, next_attempt_at);

create table public.notification_preference (
  account_id  uuid not null references public.account (id) on delete cascade,
  type        text not null check (type in ('reminder', 'daily_report', 'scheduled_report', 'system_alert')),
  channel     text not null check (channel in ('in_app', 'email', 'telegram')),
  enabled     boolean not null,
  updated_at  timestamptz not null default now(),
  primary key (account_id, type, channel),
  constraint notification_preference_in_app_on check (channel <> 'in_app' or enabled)  -- RULE-038
);

create table public.task_run (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null,
  scheduled_task_id  uuid not null,
  local_date         date not null,
  scheduled_for      timestamptz not null,
  attempt            integer not null default 1 check (attempt between 1 and 4),  -- RULE-028
  status             text not null default 'pending'
                     check (status in ('pending', 'running', 'succeeded', 'retrying', 'failed', 'skipped')),
  error_code         text,
  new_items          integer check (new_items >= 0),
  notification_id    uuid references public.notification (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (scheduled_task_id, account_id) references public.scheduled_task (id, account_id) on delete cascade,
  constraint task_run_once_per_day unique (scheduled_task_id, local_date)  -- RULE-026
);

create table public.reported_item (
  account_id         uuid not null,
  scheduled_task_id  uuid not null,
  item_key           text not null check (char_length(item_key) between 1 and 2048),
  first_reported_at  timestamptz not null default now(),
  primary key (scheduled_task_id, item_key),  -- RULE-029: only new items
  foreign key (scheduled_task_id, account_id) references public.scheduled_task (id, account_id) on delete cascade
);

-- -----------------------------------------------------------------------------------------------------
-- 10. Coordinator: reminders, tasks, notes, meetings (FR-032..FR-039)
-- -----------------------------------------------------------------------------------------------------
create table public.reminder (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.account (id) on delete cascade,
  text             text not null check (char_length(text) between 1 and 1000),
  due_at           timestamptz not null,           -- "in the future" is a domain check (RULE-030)
  time_zone        text not null check (char_length(time_zone) between 1 and 64),
  advance_notices  integer[] not null default '{}' check (advance_notices <@ array[15, 60, 1440]),  -- RULE-030
  channels         text[] not null default array['in_app'] check (channels <@ array['in_app', 'email', 'telegram']),
  status           text not null default 'scheduled' check (status in ('scheduled', 'delivered', 'done', 'cancelled')),
  snoozed_until    timestamptz,
  resent           boolean not null default false,  -- RULE-031: re-sent at most once
  created_via      text not null default 'web' check (created_via in ('web', 'telegram', 'chat')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index reminder_agenda_idx on public.reminder (account_id, status, due_at);

create table public.meeting (
  id                    uuid primary key default gen_random_uuid(),
  account_id            uuid not null references public.account (id) on delete cascade,
  title                 text check (title is null or char_length(title) <= 200),
  source                text not null check (source in ('recorded', 'uploaded')),
  status                text not null default 'recording'
                        check (status in ('recording', 'uploading', 'transcribing', 'summarising', 'ready', 'failed')),
  consent_confirmed_at  timestamptz not null,                                          -- RULE-033
  language_hint         text not null default 'auto' check (language_hint in ('ar', 'en', 'mixed', 'auto')),
  duration_seconds      integer check (duration_seconds between 0 and 10800),         -- RULE-034: 3 hours
  keep_audio            boolean not null default false,
  transcribed_at        timestamptz,
  audio_delete_after    timestamptz,                                                   -- RULE-036, set by trigger
  transcript_key        text,
  summary               text,
  trashed_at            timestamptz,
  purge_at              timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, account_id)
);
create index meeting_list_idx on public.meeting (account_id, created_at desc) where trashed_at is null;

-- RULE-036: audio is deleted 30 days after transcription unless the owner keeps it.
create function app.set_audio_delete_after() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.keep_audio or new.transcribed_at is null then
    new.audio_delete_after := null;
  else
    new.audio_delete_after := new.transcribed_at + interval '30 days';
  end if;
  return new;
end
$$;
create trigger meeting_audio_delete_after
  before insert or update of transcribed_at, keep_audio on public.meeting
  for each row execute function app.set_audio_delete_after();

create table public.meeting_chunk (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null,
  meeting_id        uuid not null,
  seq               integer not null check (seq between 0 and 35),                    -- RULE-034
  storage_key       text,                                                             -- null after audio purge
  duration_seconds  integer check (duration_seconds between 1 and 300),               -- 5-minute chunks
  status            text not null default 'uploaded'
                    check (status in ('uploaded', 'transcribing', 'transcribed', 'failed')),
  transcript_text   text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (meeting_id, account_id) references public.meeting (id, account_id) on delete cascade,
  unique (meeting_id, seq)
);

create table public.mom (
  meeting_id  uuid primary key,
  account_id  uuid not null,
  status      text not null default 'draft' check (status in ('draft', 'saved')),
  content     jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  language    text not null check (language in ('ar', 'en')),
  saved_at    timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (meeting_id, account_id) references public.meeting (id, account_id) on delete cascade,
  constraint mom_saved check (status <> 'saved' or saved_at is not null)
);

create table public.task (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null references public.account (id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 500),
  due_at             timestamptz,
  priority           text not null default 'medium' check (priority in ('high', 'medium', 'low')),  -- RULE-037
  status             text not null default 'todo' check (status in ('todo', 'in_progress', 'done')), -- RULE-037
  source_meeting_id  uuid references public.meeting (id) on delete set null,
  trashed_at         timestamptz,
  purge_at           timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index task_agenda_idx on public.task (account_id, status, due_at) where trashed_at is null;

create table public.note (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.account (id) on delete cascade,
  body         text not null check (char_length(body) between 1 and 20000),
  created_via  text not null default 'web' check (created_via in ('web', 'telegram', 'voice', 'chat')),
  tsv          tsvector generated always as (
                 to_tsvector('simple', body) || to_tsvector('arabic', body) || to_tsvector('english', body)
               ) stored,
  trashed_at   timestamptz,
  purge_at     timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index note_tsv_idx on public.note using gin (tsv);
create index note_list_idx on public.note (account_id, created_at desc) where trashed_at is null;

-- -----------------------------------------------------------------------------------------------------
-- 11. Channels (FR-043, FR-045, ADR-012, ADR-015)
-- -----------------------------------------------------------------------------------------------------
create table public.channel_link (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.account (id) on delete cascade,
  channel           text not null check (channel in ('telegram')),   -- whatsapp, teams: v2
  external_user_id  text not null check (char_length(external_user_id) between 1 and 100),
  chat_secret_id    uuid references secure.secret (id),               -- encrypted chat id
  display_name      text check (display_name is null or char_length(display_name) <= 100),
  status            text not null default 'active' check (status in ('active', 'unlinked')),
  linked_at         timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
-- Unique per external user globally, so one bot can serve many accounts in v2 (ADR-016, FR-088).
create unique index channel_link_active_uk on public.channel_link (channel, external_user_id) where status = 'active';

create table public.link_code (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.account (id) on delete cascade,
  channel     text not null check (channel in ('telegram')),
  code_hash   text not null,
  expires_at  timestamptz not null,   -- 10 minutes after issue (RULE-042)
  used_at     timestamptz,            -- single use (RULE-042)
  created_at  timestamptz not null default now(),
  constraint link_code_hash_uk unique (code_hash),
  constraint link_code_expiry check (expires_at > created_at)
);

-- Not account data: an unlinked sender and raw update ids. Service role only.
create table public.unlinked_contact (
  channel                text not null,
  external_user_hash     text not null,
  last_generic_reply_at  timestamptz not null,   -- RULE-042: one generic reply per 24 h
  primary key (channel, external_user_hash)
);

create table public.inbound_event (
  channel            text not null,
  external_event_id  text not null,              -- Telegram update_id (dedupe)
  received_at        timestamptz not null default now(),
  primary key (channel, external_event_id)
);

-- -----------------------------------------------------------------------------------------------------
-- 12. Usage, security log, privacy (FR-052, FR-056, FR-064, FR-065, FR-067)
-- -----------------------------------------------------------------------------------------------------
create table public.ai_usage (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.account (id) on delete cascade,
  agent_id         uuid references public.agent (id) on delete set null,
  connection_id    uuid references public.ai_connection (id) on delete set null,
  job_kind         text not null check (char_length(job_kind) between 1 and 50),
  model_id         text not null check (char_length(model_id) between 1 and 200),
  tokens_in        integer not null default 0 check (tokens_in >= 0),
  tokens_out       integer not null default 0 check (tokens_out >= 0),
  cost_micros_usd  bigint not null default 0 check (cost_micros_usd >= 0),   -- integer micro-units, never float
  usage_month      date not null check (extract(day from usage_month) = 1),
  created_at       timestamptz not null default now()
);
create index ai_usage_dashboard_idx on public.ai_usage (account_id, usage_month, agent_id);

create table public.budget_alert (
  account_id   uuid not null references public.account (id) on delete cascade,
  usage_month  date not null,
  threshold    integer not null check (threshold in (80, 100)),
  sent_at      timestamptz not null default now(),
  primary key (account_id, usage_month, threshold)   -- RULE-054: once per threshold per month
);

create table public.activity_log (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.account (id) on delete cascade,
  event       text not null check (event in (
                'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
                'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
                'delete_everything', 'settings_changed')),
  ip_hash     text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),   -- salted SHA-256, never raw IPs
  user_agent  text check (user_agent is null or char_length(user_agent) <= 120),
  metadata    jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),  -- no content
  created_at  timestamptz not null default now()
);
create index activity_log_list_idx on public.activity_log (account_id, created_at desc);

create table public.export_job (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.account (id) on delete cascade,
  status       text not null default 'queued' check (status in ('queued', 'building', 'ready', 'expired', 'failed')),
  storage_key  text,
  ready_at     timestamptz,
  expires_at   timestamptz,     -- ready_at + 7 days (RULE-063), set by trigger
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- RULE-063 / EXPORT_IN_PROGRESS: one export being built at a time.
create unique index export_job_one_in_progress on public.export_job (account_id) where status in ('queued', 'building');

create function app.set_export_expiry() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.ready_at is null then
    new.expires_at := null;
  else
    new.expires_at := new.ready_at + interval '7 days';
  end if;
  return new;
end
$$;
create trigger export_job_expiry
  before insert or update of ready_at on public.export_job
  for each row execute function app.set_export_expiry();

create table public.deletion_request (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.account (id) on delete cascade,
  requested_at      timestamptz not null default now(),
  completed_at      timestamptz,
  backups_purge_by  timestamptz,   -- requested_at + 30 days (RULE-062), set by trigger
  created_at        timestamptz not null default now()
);

create function app.set_backups_purge_by() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.backups_purge_by := new.requested_at + interval '30 days';
  return new;
end
$$;
create trigger deletion_request_backups_purge_by
  before insert or update of requested_at on public.deletion_request
  for each row execute function app.set_backups_purge_by();

-- -----------------------------------------------------------------------------------------------------
-- 13. Operations schema (ADR-004, ADR-007, data-model.md §2.3 "Also in ops")
-- -----------------------------------------------------------------------------------------------------
create table ops.job (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.account (id) on delete cascade,
  kind             text not null check (char_length(kind) between 1 and 64),
  payload          jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),  -- ids only
  run_at           timestamptz not null default now(),
  status           text not null default 'queued'
                   check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled', 'dead')),
  attempts         integer not null default 0 check (attempts >= 0),
  max_attempts     integer not null default 4 check (max_attempts between 1 and 10),
  locked_until     timestamptz,
  lock_token       uuid,
  dedupe_key       text,
  last_error_code  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint job_attempts_cap check (attempts <= max_attempts)
);
create index job_due_idx on ops.job (status, run_at) where status = 'queued';
create unique index job_dedupe_uk on ops.job (dedupe_key) where dedupe_key is not null;
create index job_account_idx on ops.job (account_id, status);

create table ops.idempotency_key (
  account_id       uuid not null references public.account (id) on delete cascade,
  key              uuid not null,
  request_hash     text not null,
  status           text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  response_status  integer,
  response         jsonb,
  expires_at       timestamptz not null default (now() + interval '24 hours'),
  created_at       timestamptz not null default now(),
  primary key (account_id, key)
);
create index idempotency_key_expiry_idx on ops.idempotency_key (expires_at);

create table ops.rate_limit_bucket (
  key          text primary key,
  tokens       double precision not null check (tokens >= 0),
  refilled_at  timestamptz not null default now()
);

create table ops.login_attempt (
  id          uuid primary key default gen_random_uuid(),
  email_hash  text not null,
  ip_hash     text,
  succeeded   boolean not null,
  created_at  timestamptz not null default now()
);
create index login_attempt_window_idx on ops.login_attempt (email_hash, created_at);  -- RULE-066

create table ops.user_session (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.account (id) on delete cascade,
  user_id           uuid not null references public.app_user (id) on delete cascade,
  last_activity_at  timestamptz not null default now(),   -- RULE-065 idle check
  revoked_at        timestamptz,
  created_at        timestamptz not null default now()
);
create index user_session_user_idx on ops.user_session (user_id) where revoked_at is null;

create table ops.mfa_recovery_code (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.app_user (id) on delete cascade,
  code_hash   text not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now(),
  unique (user_id, code_hash)
);

create table ops.model_price (
  account_id               uuid not null,
  connection_id            uuid not null,
  model_id                 text not null check (char_length(model_id) between 1 and 200),
  input_micros_per_mtok    bigint not null check (input_micros_per_mtok >= 0),
  output_micros_per_mtok   bigint not null check (output_micros_per_mtok >= 0),
  updated_at               timestamptz not null default now(),
  primary key (account_id, connection_id, model_id),
  foreign key (connection_id, account_id) references public.ai_connection (id, account_id) on delete cascade
);

create table ops.oauth_pkce_state (
  state_hash           text primary key,
  account_id           uuid not null references public.account (id) on delete cascade,
  verifier_ciphertext  bytea not null,
  expires_at           timestamptz not null,
  created_at           timestamptz not null default now()
);

-- -----------------------------------------------------------------------------------------------------
-- 14. Triggers applied to many tables
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  r record;
begin
  -- updated_at on every table that has the column
  for r in
    select c.table_schema, c.table_name
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.column_name = 'updated_at'
      and c.table_schema in ('public', 'ops', 'secure')
      and t.table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger %I before update on %I.%I for each row execute function app.set_updated_at()',
      r.table_name || '_set_updated_at', r.table_schema, r.table_name
    );
  end loop;

  -- purge_at on every Trash-capable table (RULE-008, RULE-064)
  for r in
    select c.table_name
    from information_schema.columns c
    where c.column_name = 'trashed_at' and c.table_schema = 'public'
  loop
    execute format(
      'create trigger %I before insert or update of trashed_at on public.%I for each row execute function app.set_purge_at()',
      r.table_name || '_set_purge_at', r.table_name
    );
  end loop;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 15. Row-level security and grants (ADR-016)
-- -----------------------------------------------------------------------------------------------------
-- Every table in public, ops and secure has RLS enabled. Only public tables with account_id get policies,
-- and only for the `authenticated` role. The server's service role bypasses RLS and always passes
-- account_id explicitly (repository functions require it). `anon` gets nothing.
do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name, c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'ops', 'secure')
  loop
    execute format('alter table %I.%I enable row level security', r.schema_name, r.table_name);
  end loop;

  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'account_id' and t.table_type = 'BASE TABLE'
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (account_id = (select app.current_account()))',
      r.table_name || '_owner_select', r.table_name);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check '
      || '(account_id = (select app.current_account()) and app.account_is_active(account_id))',
      r.table_name || '_owner_insert', r.table_name);
    execute format(
      'create policy %I on public.%I for update to authenticated using '
      || '(account_id = (select app.current_account()) and app.account_is_active(account_id)) with check '
      || '(account_id = (select app.current_account()) and app.account_is_active(account_id))',
      r.table_name || '_owner_update', r.table_name);
    execute format(
      'create policy %I on public.%I for delete to authenticated using '
      || '(account_id = (select app.current_account()) and app.account_is_active(account_id))',
      r.table_name || '_owner_delete', r.table_name);
  end loop;
end
$$;

create policy account_owner_select on public.account
  for select to authenticated using (id = (select app.current_account()));

-- Grants
revoke all on all tables in schema public from anon;
revoke all on all tables in schema ops from anon, authenticated;
revoke all on all tables in schema secure from anon, authenticated;
revoke all on all functions in schema app from public, anon;

grant usage on schema app to authenticated, service_role;
grant execute on function app.current_account() to authenticated, service_role;
grant execute on function app.account_is_active(uuid) to authenticated, service_role;
grant execute on function app.normalize_alias(text) to authenticated, service_role;
grant execute on function app.check_kb_scope(uuid) to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.account from authenticated;
revoke update on public.agent_instruction_version from authenticated;   -- RULE-047 append-only
revoke all on public.unlinked_contact, public.inbound_event from authenticated;

grant usage on schema ops, secure to service_role;
grant all on all tables in schema public, ops, secure to service_role;

-- Future tables are not exposed to anon by default.
alter default privileges in schema public revoke all on tables from anon;
