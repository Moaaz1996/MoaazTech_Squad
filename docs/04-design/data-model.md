# Data Model — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options (owner, 2026-11-21) |
| 0.3 | 2026-11-21 | solution-architect | CR-004: ERD aligned with the slice 0 migration; later-slice features listed (§2.4) |

Database: **PostgreSQL 15+ on Supabase** ([ADR-003](adr/ADR-003-database-and-kb-search.md)). Large binary and long text
(documents, extracted document text, audio, exports, backups) live in **Cloudflare R2** ([ADR-006](adr/ADR-006-file-storage.md));
the database stores their keys and checksums. Secrets are in a separate schema with envelope encryption
([ADR-014](adr/ADR-014-secrets-and-encryption.md)). Every business table carries `account_id` for v2 tenancy
([ADR-016](adr/ADR-016-tenancy-ready-data-model.md)).

> **Plain language:** this is the list of "boxes" the app keeps information in, how they connect, which rules the
> database itself enforces (so a bug cannot break them), how long each kind of data is kept, and how sensitive it is.

## 1. Conventions

| Topic | Convention |
|---|---|
| Keys | `id uuid primary key default gen_random_uuid()` (UUID v4; v7 when available). Natural keys only as unique constraints |
| Tenancy | `account_id uuid not null references account(id) on delete cascade` on every business table; RLS policy `account_id = app.current_account()` for the `authenticated` role; server jobs use the service role and pass `account_id` explicitly |
| Time | `timestamptz` (UTC) for instants; local schedules as `time` + `text` IANA zone; `date` for local calendar dates |
| Soft delete / Trash | `trashed_at timestamptz null`, `purge_at timestamptz null` (RULE-064, 30 days); queries exclude trashed rows by default (partial indexes `where trashed_at is null`) |
| Enums | Postgres `text` + `check (col in (...))` (easier to extend than enum types) |
| Money | `bigint` USD micro-units (`*_micros_usd`) |
| Text search | `tsvector` generated columns: `simple` (all text) + `arabic` and `english` configs; GIN indexes; `pg_trgm` GIN for fuzzy names |
| Audit | `created_at default now()`, `updated_at` maintained by trigger |
| Schemas | `public` (app tables, not exposed to the browser: the Data API is restricted to nothing for `anon`), `secure` (secrets, no grants to client roles), `ops` (jobs, idempotency, rate limits) |

## 2. Entity-relationship diagrams

### 2.1 Account, agents, chat, documents, Knowledge Base

```mermaid
erDiagram
  account ||--o{ app_user : has
  account ||--|| owner_settings : has
  account ||--o{ ai_connection : has
  ai_connection ||--|| secret : "key stored in"
  account ||--o{ data_transfer_ack : records
  account ||--o{ agent : has
  agent ||--o{ agent_alias : "named by"
  agent ||--o{ agent_instruction_version : versions
  account ||--o{ thread : has
  thread ||--o{ message : contains
  thread ||--o{ chat_turn : runs
  chat_turn ||--o{ message : produces
  agent ||--o{ message : writes
  message ||--o{ message_citation : cites
  message ||--o| answer_rating : "rated by"
  message ||--o{ message_document : attaches
  document ||--o{ message_document : "attached to"
  thread |o--o{ kb_item : "source of (EC-035)"
  account ||--o{ document : has
  document ||--o{ document_chunk : "split into"
  account ||--o{ kb_item : has
  kb_item ||--o{ kb_item_agent : "scoped to"
  agent ||--o{ kb_item_agent : sees
  account ||--o{ proposal : has
  proposal }o--o| kb_item : "creates or conflicts with"
  daily_report ||--o{ proposal : proposes

  account {
    uuid id PK
    text name
    text status "active or deleting"
    timestamptz created_at
  }
  app_user {
    uuid id PK "equals auth.users.id"
    uuid account_id FK
    text email UK
    text role "owner (admin, member reserved for v2)"
  }
  owner_settings {
    uuid account_id PK
    text ui_language
    text report_language
    text answer_language
    text time_zone
    time daily_report_time
    bool daily_report_enabled
    text_array daily_report_channels
    int retention_days "30 to 730"
    bool telegram_expert_access
    uuid light_model_connection_id FK
    text light_model_id
    text budget_unit
    bigint budget_amount
    bool budget_hard_stop
    bool semantic_kb_search
  }
  ai_connection {
    uuid id PK
    uuid account_id FK
    text purpose "chat speech embedding"
    text role "primary backup"
    text provider
    text label
    text key_last4
    uuid secret_id FK
    text base_url
    text status "active invalid out_of_credit"
    timestamptz tested_at
  }
  secret {
    uuid id PK "table secure.secret"
    uuid account_id FK
    bytea ciphertext
    bytea iv
    bytea wrapped_dek
    int kek_version
  }
  data_transfer_ack {
    uuid id PK
    uuid account_id FK
    text provider
    int notice_version
    timestamptz acknowledged_at
  }
  agent {
    uuid id PK
    uuid account_id FK
    text slug UK
    text name_en
    text name_ar
    text role_en
    text role_ar
    bool is_builtin
    bool is_coordinator
    bool enabled
    text disclaimer "legal finance hr or null"
    uuid model_connection_id FK
    text model_id
    int current_version
  }
  agent_alias {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    text alias
    text alias_norm UK "per account"
    text kind "name_en name_ar alias"
  }
  agent_instruction_version {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    int version_no
    text text "max 8000 chars"
    int restored_from
  }
  thread {
    uuid id PK
    uuid account_id FK
    text title "max 80"
    text status "active archived"
    bool pinned
    uuid_array last_addressees
    text running_summary
    uuid summary_upto_message_id
    timestamptz last_message_at
    timestamptz trashed_at
    timestamptz purge_at
  }
  chat_turn {
    uuid id PK
    uuid account_id FK
    uuid thread_id FK
    uuid owner_message_id FK
    uuid_array addressees
    bool discuss
    int current_round "1 to 3"
    text status
    bool stop_requested
  }
  message {
    uuid id PK
    uuid account_id FK
    uuid thread_id FK
    uuid turn_id FK
    text author_type "owner agent system"
    uuid agent_id FK
    text channel "web telegram"
    text content
    text status
    text mode "single multi review consolidated"
    int round
    text system_code
    int tokens_in
    int tokens_out
    timestamptz created_at
  }
  message_citation {
    uuid id PK
    uuid account_id FK
    uuid message_id FK
    text kind "web kb document"
    text title
    text url
    timestamptz accessed_at
    uuid kb_item_id FK
    uuid document_id FK
    bool stale
  }
  answer_rating {
    uuid message_id PK
    uuid account_id FK
    text rating "good needs_correction"
    text correction
    uuid proposal_id FK
  }
  document {
    uuid id PK
    uuid account_id FK
    text sha256 UK "per account"
    text filename
    text mime_type
    bigint size_bytes "max 25 MB"
    text storage_key
    text text_key "extracted text in R2"
    text status
    text rejection_reason
    text no_text_reason "scanned_unreadable or model_cannot_read_images"
    timestamptz trashed_at
    timestamptz purge_at
  }
  document_chunk {
    uuid id PK
    uuid account_id FK
    uuid document_id FK
    int chunk_no
    text content
    tsvector tsv
    vector embedding "optional, later migration (knowledge slice)"
  }
  kb_item {
    uuid id PK
    uuid account_id FK
    text title
    text body "max 8000 chars"
    text scope "shared agents"
    text source_type
    text source_ref
    uuid source_thread_id FK "set null on thread delete (EC-035)"
    date valid_until
    text content_hash
    tsvector tsv
    vector embedding "optional, later migration (knowledge slice)"
    timestamptz trashed_at
    timestamptz purge_at
  }
  kb_item_agent {
    uuid kb_item_id PK
    uuid agent_id PK
    uuid account_id FK
  }
  message_document {
    uuid message_id PK
    uuid document_id PK
    uuid account_id FK
    timestamptz created_at
  }
  proposal {
    uuid id PK
    uuid account_id FK
    text kind "kb_item instruction_change"
    text origin "daily_report correction upload"
    uuid daily_report_id FK
    int number
    text text
    text scope
    uuid target_agent_id FK
    uuid source_thread_id FK
    text flag "none duplicate conflict"
    uuid related_kb_item_id FK
    text status "pending accepted rejected expired"
    timestamptz expires_at
    timestamptz decided_at
    text decided_via
    uuid resulting_kb_item_id FK
  }
  daily_report {
    uuid id PK
    uuid account_id FK
    date report_date
    text kind "scheduled on_demand"
    timestamptz covers_from
    timestamptz covers_to
    bool ai_used
    text content
    text language
    text status
  }
```

### 2.2 Coordinator, scheduler, meetings

```mermaid
erDiagram
  account ||--o{ scheduled_task : has
  agent ||--o{ scheduled_task : runs
  scheduled_task ||--o{ task_run : "run history"
  scheduled_task ||--o{ reported_item : "already reported"
  account ||--o{ reminder : has
  account ||--o{ task : has
  account ||--o{ note : has
  account ||--o{ meeting : has
  meeting ||--o{ meeting_chunk : "audio chunks"
  meeting ||--o| mom : "minutes"
  meeting ||--o{ task : "action items"

  scheduled_task {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    text topic "max 300"
    text frequency "daily weekly monthly"
    time local_time
    smallint_array weekdays
    smallint month_day "1 to 28"
    text_array channels
    text status "active paused deleted"
    text paused_reason
    timestamptz next_run_at
  }
  task_run {
    uuid id PK
    uuid account_id FK
    uuid scheduled_task_id FK
    date local_date UK "one per task per day"
    timestamptz scheduled_for
    int attempt "1 to 4"
    text status
    text error_code
    int new_items
    uuid notification_id FK
  }
  reported_item {
    uuid scheduled_task_id PK
    text item_key PK "normalised url or title"
    uuid account_id FK
    timestamptz first_reported_at
  }
  reminder {
    uuid id PK
    uuid account_id FK
    text text
    timestamptz due_at
    text time_zone
    int_array advance_notices "15 60 1440"
    text_array channels
    text status "scheduled delivered done cancelled"
    timestamptz snoozed_until
    bool resent
    text created_via
  }
  task {
    uuid id PK
    uuid account_id FK
    text title
    timestamptz due_at
    text priority "high medium low"
    text status "todo in_progress done"
    uuid source_meeting_id FK
    timestamptz trashed_at
    timestamptz purge_at
  }
  note {
    uuid id PK
    uuid account_id FK
    text body
    text created_via
    tsvector tsv
    timestamptz trashed_at
    timestamptz purge_at
  }
  meeting {
    uuid id PK
    uuid account_id FK
    text title
    text source "recorded uploaded"
    text status
    timestamptz consent_confirmed_at "not null"
    text language_hint
    int duration_seconds "max 10800"
    bool keep_audio
    timestamptz transcribed_at
    timestamptz audio_delete_after
    text transcript_key "R2"
    text summary
    timestamptz trashed_at
    timestamptz purge_at
  }
  meeting_chunk {
    uuid id PK
    uuid account_id FK
    uuid meeting_id FK
    int seq UK "0 to 35 per meeting"
    text storage_key
    int duration_seconds "max 300"
    text status
    text transcript_text
  }
  mom {
    uuid meeting_id PK
    uuid account_id FK
    text status "draft saved"
    jsonb content "title participants topics decisions action_items open_issues"
    text language
    timestamptz saved_at
  }
```

### 2.3 Notifications, channels, usage, security and operations

```mermaid
erDiagram
  account ||--o{ notification : has
  notification ||--o{ notification_delivery : "sent via"
  account ||--o{ notification_preference : sets
  account ||--o{ channel_link : links
  account ||--o{ link_code : issues
  account ||--o{ ai_usage : meters
  account ||--o{ budget_alert : raises
  account ||--o{ activity_log : records
  account ||--o{ export_job : requests
  account ||--o{ deletion_request : requests
  account ||--o{ job : schedules

  notification {
    uuid id PK
    uuid account_id FK
    text type "reminder daily_report scheduled_report system_alert"
    text title
    text body
    text link
    text source_type
    uuid source_id
    timestamptz read_at
  }
  notification_delivery {
    uuid id PK
    uuid account_id FK
    uuid notification_id FK
    text channel UK "per notification"
    text status
    int attempts
    timestamptz next_attempt_at
    text last_error_code
    text provider_message_id
  }
  notification_preference {
    uuid account_id PK
    text type PK
    text channel PK
    bool enabled
  }
  channel_link {
    uuid id PK
    uuid account_id FK
    text channel "telegram (whatsapp teams in v2)"
    text external_user_id UK "per channel when active"
    uuid chat_secret_id FK "encrypted chat id"
    text display_name
    text status "active unlinked"
    timestamptz linked_at
  }
  link_code {
    uuid id PK
    uuid account_id FK
    text channel
    text code_hash UK
    timestamptz expires_at "10 minutes"
    timestamptz used_at
  }
  unlinked_contact {
    text channel PK
    text external_user_hash PK
    timestamptz last_generic_reply_at
  }
  inbound_event {
    text channel PK
    text external_event_id PK "telegram update_id"
    timestamptz received_at
  }
  ai_usage {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    uuid connection_id FK
    text job_kind
    text model_id
    int tokens_in
    int tokens_out
    bigint cost_micros_usd
    date usage_month
  }
  budget_alert {
    uuid account_id PK
    date usage_month PK
    int threshold PK "80 or 100"
    timestamptz sent_at
  }
  activity_log {
    uuid id PK
    uuid account_id FK
    text event
    text ip_hash
    text user_agent
    jsonb metadata "no content"
    timestamptz created_at
  }
  export_job {
    uuid id PK
    uuid account_id FK
    text status
    text storage_key
    timestamptz ready_at
    timestamptz expires_at "7 days"
  }
  deletion_request {
    uuid id PK
    uuid account_id FK
    timestamptz requested_at
    timestamptz completed_at
    timestamptz backups_purge_by "30 days"
  }
  job {
    uuid id PK "table ops.job"
    uuid account_id FK
    text kind
    jsonb payload "ids only"
    timestamptz run_at
    text status "queued running succeeded failed cancelled dead"
    int attempts
    int max_attempts
    timestamptz locked_until
    uuid lock_token
    text dedupe_key UK
    text last_error_code
  }
```

Also in `ops` (not drawn): `idempotency_key (account_id, key, request_hash, status, response_status, response, expires_at)`, `rate_limit_bucket
(key, tokens, refilled_at)`, `login_attempt (id, email_hash, ip_hash, succeeded, created_at)`, `user_session (id,
account_id, user_id, last_activity_at, revoked_at)`, `mfa_recovery_code (id, user_id, code_hash, used_at)`, `model_price (account_id,
connection_id, model_id, input_micros_per_mtok, output_micros_per_mtok)`, `oauth_pkce_state (state_hash, account_id, verifier_ciphertext,
expires_at)`. The Realtime channel authorisation policies come in a later migration (§2.4).

### 2.4 Matches the initial migration; what comes later

The diagrams above match the slice 0 migration `supabase/migrations/20261121000000_initial_schema.sql` (CR-004). In particular:
- every business table, including child tables, carries `account_id`;
- children reference their parent with a composite `(parent_id, account_id)` foreign key, so a row can never point at another
  account's data;
- `document` has the Trash columns;
- `kb_item.source_thread_id` is `on delete set null` (EC-035);
- message attachments use the `message_document` join table.

These parts of the design are **added by later slice migrations**, each with its own tests. They are not missing from the design:

| Feature | Design reference | Added in |
|---|---|---|
| pgvector `embedding` columns and HNSW indexes (optional semantic KB search) | ADR-003 ("optional"), §4 | Knowledge slice (slice 4), only when the owner turns semantic search on |
| `pg_cron` + `pg_net` 15-second scheduler tick | ADR-007 | Jobs/notifications slice (slice 5) |
| Realtime channel authorisation policies (`realtime.messages`) | ADR-017 | Chat slice (slice 3) |
| Security-definer functions for KB writes (only owner actions insert `kb_item`, RULE-016) | §3 | Knowledge slice (slice 4) |

## 3. Constraints that enforce business rules

| Rule | Enforcement in the database (plus domain-layer checks) |
|---|---|
| RULE-006 unique names and aliases | `agent_alias(account_id, alias_norm)` **unique**; `alias_norm = lower(unaccent(normalize(alias, NFKC)))` with Arabic letter normalisation (أ/إ/آ→ا, ة→ه, ى→ي, remove tatweel and diacritics) done by an immutable SQL function; English and Arabic names are inserted as `kind = name_en/name_ar` rows so one index covers all |
| RULE-067 ≤ 20 enabled agents; built-ins not deletable; Coordinator always enabled | Deferred constraint trigger counting `enabled` agents per account; `check (not is_coordinator or enabled)`; partial unique index `agent(account_id) where is_coordinator`; `before delete` trigger rejecting `is_builtin` |
| RULE-047 instructions ≤ 8,000 chars, every save versioned | `check (char_length(text) <= 8000)`; `unique (agent_id, version_no)`; no UPDATE grant on versions (append-only) |
| RULE-009 message 1–20,000 chars | `check (author_type <> 'owner' or char_length(content) between 1 and 20000)` (mention-only check in domain layer) |
| RULE-004 ≤ 3 rounds | `check (round between 1 and 3)`; `chat_turn.current_round between 1 and 3` |
| RULE-008 / RULE-064 Trash 30 days | `purge_at = trashed_at + interval '30 days'` set by trigger; nightly purge job; `kb_item.source_thread_id` is `on delete set null` so accepted KB items survive thread deletion (EC-035) |
| RULE-011 file limits, dedupe | `check (size_bytes between 1 and 26214400)`; `check (mime_type in (...))`; `unique (account_id, sha256)` |
| RULE-017 KB scope | `check (scope in ('shared','agents'))`; trigger: `scope = 'agents'` requires ≥ 1 `kb_item_agent` row at commit (deferred); retrieval SQL filters `scope = 'shared' or exists (kb_item_agent where agent_id = $agent)` |
| RULE-019 stale | `stale` is computed at query time (`valid_until < local_today`), never stored, so it is always correct |
| RULE-020 nothing stored until owner chooses | Duplicate/conflict checks run before insert; flagged items go to `proposal` (`flag in ('duplicate','conflict')`), not `kb_item` |
| RULE-016 agents never write KB | Only the `kb` module's owner-action functions insert into `kb_item`; agent tool calls can only create `proposal` rows; the job role has no INSERT on `kb_item` outside these functions (security-definer functions, added in the knowledge slice migration, §2.4) |
| RULE-024 proposals expire after 7 days | `expires_at = created_at + 7 days`; hourly job sets `status = 'expired'` where pending and past |
| RULE-025 first decision wins | Decision = `update proposal set status=… where id=$1 and status='pending' returning *`; 0 rows → `PROPOSAL_ALREADY_DECIDED` |
| RULE-021 one scheduled report per local day | `unique (account_id, report_date) where kind = 'scheduled'` |
| RULE-022 ≤ 10 proposals per report | `check` via trigger on `proposal` insert with `daily_report_id` (count ≤ 10) |
| RULE-026 ≤ 20 active tasks; schedule shape | Deferred trigger counting `status='active'`; `check (month_day between 1 and 28)`; `check (frequency <> 'weekly' or cardinality(weekdays) >= 1)`; `check (frequency <> 'monthly' or month_day is not null)` |
| RULE-026 at most once per day per task | `task_run unique (scheduled_task_id, local_date)` |
| RULE-029 only new items | `reported_item primary key (scheduled_task_id, item_key)`; both normalised URL and normalised title are inserted as keys; insert … on conflict do nothing tells which items are new |
| RULE-030 future reminders; notice offsets | Domain check against `now()` (a DB check cannot use `now()` reliably); `check (advance_notices <@ array[15,60,1440])` |
| RULE-031 re-send at most once | `resent bool`; re-send job only `where not resent` |
| RULE-033 consent before recording | `meeting.consent_confirmed_at timestamptz not null` |
| RULE-071 uploaded meeting audio ≤ 300 MB and ≤ 3 h (CR-003) | API-083 checks size (`file.sizeBytes ≤ 314572800`); the split job re-checks duration and sets `meeting.status = failed` with `MEETING_LIMIT_REACHED` if over 3 h (EC-061) |
| RULE-073 image text only with a vision-capable model (CR-003) | `document.no_text_reason = model_cannot_read_images` when the chat model cannot read images; retrieval excludes `no_text` documents, so agents cannot claim to have read them (EC-062) |
| RULE-072 retention (CR-003) | Nightly job deletes `activity_log` older than 365 days, decided `proposal` rows 90 days after `decided_at` (the foreign key points from `proposal.resulting_kb_item_id` to `kb_item`, so deleting the proposal leaves the KB item unchanged, EC-063), and `notification` + `notification_delivery` 90 days after creation |
| RULE-034 ≤ 3 h | `check (duration_seconds <= 10800)`; `meeting_chunk check (seq between 0 and 35)`, `unique (meeting_id, seq)` |
| RULE-036 audio deletion | `audio_delete_after = transcribed_at + 30 days` unless `keep_audio`; daily purge job deletes chunk objects and sets keys null |
| RULE-037 task defaults | `priority default 'medium'`, `status default 'todo'`, checks on allowed values; `overdue` computed at query time |
| RULE-038 in-app always on | `check (channel <> 'in_app' or enabled)` on `notification_preference`; deliveries always include in-app (the `notification` row itself) |
| RULE-042 link codes 10 min, single use | `code_hash unique`; claim = `update link_code set used_at=now() where code_hash=$1 and used_at is null and expires_at > now()`; generic reply throttled by `unlinked_contact.last_generic_reply_at` (24 h) |
| RULE-044 retries | `notification_delivery.attempts <= 4` (1 + 3 retries); `unique (notification_id, channel)` |
| RULE-050 secrets | `secure.secret` holds only ciphertext; no SELECT grant for `authenticated`/`anon`; `ai_connection.key_last4 char(4)` |
| RULE-051 test before save | `ai_connection` insert only through the `ai` module after a passing test (`tested_at not null` check) |
| RULE-054 alerts once per threshold | `budget_alert primary key (account_id, usage_month, threshold)` |
| RULE-062 delete everything | `account.status = 'deleting'` blocks all writes (RLS check) and all job claims; `job` rows cancelled in the same transaction |
| RULE-063 export expiry | `export_job.expires_at = ready_at + 7 days`; R2 lifecycle on `exports/` |
| RULE-065/066 sessions and lockout | `user_session.last_activity_at` (idle check), `login_attempt` index on `(email_hash, created_at)` for the 15-minute window |
| RULE-018 retention | Nightly job: notify 7 days before purge (`thread.last_message_at + retention_days - 7`), purge non-pinned threads after `retention_days` |

## 4. Indexes

| Table | Index | Purpose |
|---|---|---|
| `thread` | `(account_id, status, last_message_at desc) where trashed_at is null`; GIN `title_tsv` | Thread list, search (FR-005) |
| `message` | `(thread_id, created_at desc)`; GIN `tsv` (generated from `content`, `simple` + `arabic` + `english`) | Paging, search (FR-005) |
| `kb_item` | GIN `tsv`; GIN `title gin_trgm_ops`; `(account_id, content_hash)`; HNSW `embedding vector_cosine_ops` (only when semantic search on; later migration, §2.4); `(account_id, valid_until)` | Retrieval, duplicate check, stale list |
| `kb_item_agent` | `(agent_id, kb_item_id)` | Scope filter |
| `document` | `unique (account_id, sha256)` | Dedupe |
| `document_chunk` | `(document_id, chunk_no)`; GIN `tsv`; HNSW `embedding` (optional; later migration, §2.4) | Document retrieval |
| `proposal` | `(account_id, status, expires_at)`; `(daily_report_id, number)` | Inbox, expiry, "accept 2" commands |
| `job` | `(status, run_at) where status = 'queued'`; `unique (dedupe_key) where dedupe_key is not null` | Tick claim |
| `reminder` | `(account_id, status, due_at)` | Agenda, scheduling |
| `task` | `(account_id, status, due_at) where trashed_at is null` | Agenda, overdue |
| `notification` | `(account_id, created_at desc)`; `(account_id) where read_at is null` | Centre, unread count |
| `notification_delivery` | `(status, next_attempt_at)` | Retries |
| `channel_link` | `unique (channel, external_user_id) where status = 'active'` | Inbound lookup (v2: one bot, many accounts) |
| `ai_usage` | `(account_id, usage_month, agent_id)` | Dashboard, budget |
| `activity_log` | `(account_id, created_at desc)` | Log view |
| `agent_alias` | `unique (account_id, alias_norm)`; GIN `alias_norm gin_trgm_ops` | Mention matching, suggestions (RULE-005) |

## 5. Data retention and deletion

| Data | Kept | Deleted by | Rule |
|---|---|---|---|
| Threads, messages, citations | 365 days after last message (owner: 30–730); pinned kept | Nightly retention job; 7-day notice | RULE-018 |
| Trashed threads/items | 30 days in Trash | Nightly purge job | RULE-008, RULE-064 |
| KB items | Until the owner deletes them | Owner (Trash 30 days) | RULE-016 |
| Proposals | Pending ≤ 7 days; decided proposals kept 90 days for audit, then removed | Hourly/nightly jobs | RULE-024, RULE-072 (CR-003), EC-063: the KB item stays |
| Documents (file + extracted text) | Until deleted by the owner; text follows the file | Owner (Trash 30 days) | RULE-064 |
| Meeting audio | 30 days after transcription unless "keep audio" | Daily purge job | RULE-036 |
| Transcripts, summaries, MoM | Like daily memory (365 days default) | Retention job | RULE-036, RULE-018 |
| Daily reports | Like daily memory | Retention job | RULE-018 |
| Notifications + deliveries | 90 days | Nightly job | RULE-072 (CR-003) |
| Activity log | 365 days | Nightly job | FR-067, RULE-072 (CR-003) |
| `ai_usage` | 24 months (counts only) | Nightly job | FR-052 |
| Jobs, idempotency keys, rate buckets, login attempts | 30 days / 24 h / 1 h / 30 days | Nightly job | — |
| Exports | 7 days | R2 lifecycle + job | RULE-063 |
| Backups | 30 days rolling | R2 lifecycle | RULE-062, NFR-014 |
| Everything on "Delete everything" | Removed from active use immediately; rows and objects deleted by a job within minutes; backups age out within 30 days | `delete_everything` job | RULE-062 |

## 6. PII and sensitivity classification

| Class | Meaning | Examples (tables/fields) | Controls |
|---|---|---|---|
| **S — Secret** | Credentials that grant access | `secure.secret` (AI keys, OpenRouter key), Telegram chat id ciphertext, PKCE verifiers, TOTP factors (in Supabase Auth), recovery code hashes | Envelope encryption (AES-256-GCM, KEK outside DB); never logged/exported; `keyLast4` only |
| **C — Confidential content** | The owner's own content, possibly employer/client confidential and third-party personal data (PDPL) | `message.content`, `thread.title/running_summary`, documents and text, `kb_item`, `proposal.text`, transcripts, audio, `mom`, `note`, `task.title`, `reminder.text`, `daily_report.content`, `scheduled_task.topic` | Encrypted at rest (provider), RLS, never in logs/analytics (NFR-008), sent only to the owner's chosen AI provider with the transfer notice (RULE-012), minimised context (RULE-070), exported on request, deleted per §5 |
| **P — Personal (owner identity)** | Identifies the owner | `app_user.email`, Telegram `display_name`, `external_user_id`, IP **hashes** (salted SHA-256), user agent (truncated) | Minimal storage; IPs never stored raw; email used only for notifications |
| **O — Operational** | Counts and states without content | `ai_usage`, `job` (payload holds IDs only), `notification_delivery`, `task_run.error_code`, `activity_log.event` | May appear in logs/Sentry as IDs and codes |

Meeting participants' voices and names appear in **C** data; consent is recorded per meeting (RULE-033).

## 7. Encryption at rest for keys

1. On save, the server creates a random 256-bit data key (DEK) and encrypts the secret with AES-256-GCM (random 96-bit IV).
2. The DEK is wrapped (AES-256-GCM) with the key-encryption key `APP_KEK` (environment secret, `kek_version` recorded).
3. `secure.secret` stores `ciphertext`, `iv`, `wrapped_dek`, `kek_version`. The database never sees the plaintext or the KEK.
4. Reveal happens in memory, per call, only inside the `ai` and `channels` modules; plaintext is never returned by any API.
5. Rotation: deploy a new KEK version, re-wrap all DEKs in a job, then remove the old version.
6. "Delete everything" deletes the `secret` rows; backups containing ciphertext become useless without the KEK and expire within 30 days.

## 8. Seed data

- One `account`, one `app_user` (owner, created by a CLI seed script; no sign-up), default `owner_settings` (Asia/Riyadh,
  21:00 report, 365-day retention, Telegram expert access **off** until the owner switches it on after reading the terms (RULE-043; owner decided experts are ON in v1)), default notification preferences (in-app on for all types).
- The 8 built-in agents (FR-001) with English/Arabic names, aliases, role texts, version-1 instructions, protected safety
  baseline keys, and disclaimers for Legal, Finance and HR (RULE-058).

## 9. Open questions

| # | Question | Answer |
|---|---|---|
| DQ-1 | Activity log retention (not set in phase 03) | ✅ 365 days (RULE-072, CR-003, merged) |
| DQ-2 | Keep decided proposals for audit | ✅ 90 days (RULE-072, CR-003) |
| DQ-3 | Notification history retention | ✅ 90 days (RULE-072, CR-003) |
