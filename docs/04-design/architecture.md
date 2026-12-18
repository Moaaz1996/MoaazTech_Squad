# Architecture — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options: owner accepted all recommendations on 2026-11-21 ([tech-options.md §0.1](tech-options.md#01-owner-decisions-2026-11-21)); ADRs accepted |
| 0.3 | 2026-11-27 | solution-architect | CR-005: aligned with phase 05 as built (job runner, turn hand-over, Realtime role, CSP, Supabase CI job, mediabunny, own Telegram Bot API client, e2e fake stack, secrets lint rule) |
| 0.4 | 2026-11-28 | solution-architect | CR-007: phase 07 security decisions (12-hour maximum session, re-authentication for linking and export, `__Host-` cookie, 15-minute export links) and database protections (`aal2` policies, deletion wait and trigger) |
| 0.5 | 2026-12-03 | solution-architect | CR-008: phase 08 changes. One Vercel project per environment; staging migrations by hand until phase 09; Supabase Storage as an alternative to R2 (`STORAGE_PROVIDER`); database client settings and job run-time limit (DEF-017); AI provider error classes and per-provider budgets; the `__Host-msq_session` note (phase 08 edit, PR #25) |
| 0.6 | 2026-12-04 | solution-architect | CR-009: knowledge files and chat attachments ([ADR-019](adr/ADR-019-knowledge-files-and-attachments.md)); module responsibilities, job kind `document.replace`, risk AR-10. To be built after the CR is merged |
| 0.7 | 2026-12-05 | solution-architect | CR-010: CR-009 as built (PR #41, #43, #44): job kinds `kb.chat_check` (own job after the turn), `telegram.kb_question`, `document.copy_object` |
| 0.8 | 2026-12-05 | solution-architect | CR-011: visual design system "Night Studio" ([ADR-020](adr/ADR-020-visual-design-system.md), [design-system.md](design-system.md)): fonts, Light / Dark / Auto themes from settings, side menu state per device, CSS-only motion |
| 0.9 | 2026-12-06 | solution-architect | CR-012: Undo of deletions ([ADR-021](adr/ADR-021-undo-deletions.md), §8.13); owner enhancements (display name, agent colours, pinned conversations, restore several, table sorting and filters, daily chart) need no new container, service or library |
| 0.10 | 2026-12-17 | solution-architect | CR-020 (**proposed**): Wave C design of the CR-019 requirements: tenant isolation in the database, accounts and organizations, two data regions with a global identity plane, global login and regional sessions, sign-up and social sign-in, platform staff and audit, platform owner knowledge access, agent catalogue, knowledge scopes, AI key resolution, account lifecycle, Logs page, job fairness, hosting step 1, release migration of account 1 (ADR-022..ADR-036, §13). Nothing is built until the slices C1..C7 |

## 0. Plain-language summary (for the owner)

MoaazTech Squad is **one web application** (screens and server code together) hosted on Vercel. When you send a message,
the server stores it, works out which agents you mentioned, and starts a background job that writes the agents' replies one after another. Each
step builds a short, focused prompt (your agent's instructions, a few relevant Knowledge Base items, the last messages,
and any document parts that matter). It sends the prompt to **your own AI provider** and streams the answer back to your
screen as it is written. Everything is kept in a database (Supabase) in Frankfurt; files and meeting audio are kept in
Cloudflare R2 or, where you chose no payment card, in Supabase Storage in the same Frankfurt project (CR-008). A built-in clock in the database "ticks" every 15 seconds so reminders, the daily report and tracking tasks
run on time even when you are not using the app. Telegram and email are "channels" plugged into one common notification
service, so WhatsApp and Teams can be added in v2 without changing the agents. Keys are encrypted twice, logs never
contain your content, and you can export or delete everything.

**CR-009 (2026-12-04, built in PR #41, #43 and #44):** files are of two kinds. A **knowledge file**, added on the Knowledge page, becomes
knowledge for the agents you choose for that file; deleting it keeps the knowledge. A **chat attachment** is used only in its
conversation and is deleted with it. When you tell an agent something that repeats or contradicts what it knows, it asks you in
the same chat (also on Telegram, with buttons) which is correct.

**CR-020 (2026-12-17, proposed, Wave C):** the app becomes a service for many customers. Each customer **account** (one person, or an
organization with members) lives in **one data region** chosen at sign-up: the EU (Frankfurt) or, when it is open, Saudi Arabia. One
**global part** in the EU holds only logins, sessions, the list of accounts and the admin portal. The database itself makes sure a
person can only read rows of an account they belong to, even if the code forgets a filter. Platform staff see numbers and settings,
never customer content; only you, the platform owner, can open a customer's knowledge, with a reason, and every such look is recorded.
Details in §13.

## 1. Summary of decisions

| Concern | Choice | ADR |
|---|---|---|
| Frontend | Next.js (React, App Router) + TypeScript + Tailwind CSS + next-intl, accessible Radix-based components | [ADR-001](adr/ADR-001-frontend.md) |
| Backend / API | Next.js Route Handlers, modular monolith, REST `/api/v1`, Zod, OpenAPI contract | [ADR-002](adr/ADR-002-backend-api.md) |
| Database & KB search | Supabase Postgres (Free, Frankfurt); full-text (Arabic + English) + trigram; optional pgvector | [ADR-003](adr/ADR-003-database-and-kb-search.md) |
| Auth | Supabase Auth, password + TOTP, sign-up disabled, own lockout/idle/re-auth logic | [ADR-004](adr/ADR-004-auth.md) |
| Hosting | Vercel Hobby (`fra1`) + Supabase Free (`eu-central-1`); Azure Saudi Arabia East = v2/residency path | [ADR-005](adr/ADR-005-hosting.md) |
| File storage | Cloudflare R2 (EU jurisdiction), signed direct uploads; **or Supabase Storage** (private buckets, `eu-central-1`) chosen per environment with `STORAGE_PROVIDER` (CR-008) | [ADR-006](adr/ADR-006-file-storage.md) |
| Background jobs / scheduler | Postgres `ops.job` table + `pg_cron` tick every 15 s → job runner endpoints; jobs created by a request start at once with `after()` (CR-005, §6.1) | [ADR-007](adr/ADR-007-jobs-and-scheduler.md) |
| Speech-to-text | Owner's speech connection (Groq Whisper suggested), 5-minute chunks; uploaded files split in TypeScript with `mediabunny`, no ffmpeg (CR-005) | [ADR-008](adr/ADR-008-speech-to-text.md) |
| Web search | Tavily, Brave fallback, platform-built ≤ 200-char queries | [ADR-009](adr/ADR-009-web-search.md) |
| AI access | In-app `ModelGateway` on the AI SDK library; BYO keys + OpenRouter PKCE; backup connection; budgets | [ADR-010](adr/ADR-010-ai-gateway.md) |
| Notifications: email | Resend | [ADR-011](adr/ADR-011-email.md) |
| Notifications: Telegram | Bot API webhook with a small Bot API client of our own (no grammY, CR-005) | [ADR-012](adr/ADR-012-telegram.md) |
| Notifications: SMS / push | Not in v1 | — |
| Payments | Not in v1 (v2: web only, BR-033) | [ADR-016](adr/ADR-016-tenancy-ready-data-model.md) (v2 notes) |
| Observability | Content-free logs, Sentry (EU), in-app ops views, uptime check | [ADR-013](adr/ADR-013-observability.md) |
| Secrets & encryption | Envelope encryption (AES-256-GCM), KEK in environment secrets | [ADR-014](adr/ADR-014-secrets-and-encryption.md) |
| Channel layer | `ChannelAdapter` interface + `NotificationService` + `ConversationService` | [ADR-015](adr/ADR-015-channel-layer.md) |
| Tenancy | `account_id` on every row + RLS | [ADR-016](adr/ADR-016-tenancy-ready-data-model.md) |
| Live replies | Supabase Realtime Broadcast from background turns; browser token with the data-less role `msq_realtime`; polling fallback (CR-005) | [ADR-017](adr/ADR-017-realtime-streaming.md) |
| Backups | Nightly encrypted `pg_dump` to R2 (GitHub Actions, phase 09) | [ADR-018](adr/ADR-018-backups.md) |
| Tenancy (CR-020, Wave C) | Database-enforced isolation: RLS-bound role `msq_app` with per-transaction account context; `msq_system`, `msq_staff`, `msq_global` for the few cross-account paths | [ADR-022](adr/ADR-022-tenant-isolation-in-the-database.md) |
| Accounts (CR-020) | Individual and organization accounts, one owner, admins and members, invitations, ownership transfer, upgrade | [ADR-023](adr/ADR-023-account-model.md) |
| Regions (CR-020) | Regional cells `eu` and `sa` + a global identity plane in the EU; region fixed at sign-up | [ADR-024](adr/ADR-024-two-data-regions.md) |
| Sessions (CR-020) | Global login session + regional session by a one-time hand-off; `X-Account-Id` | [ADR-025](adr/ADR-025-global-login-and-sessions.md) |
| Sign-up and social sign-in (CR-020) | Self sign-up with e-mailed code; Google and Microsoft through Supabase Auth with server-side PKCE | [ADR-026](adr/ADR-026-sign-up-and-social-sign-in.md) |
| Platform staff (CR-020) | Platform owner + sub-admins with a closed permission list; append-only staff audit log | [ADR-027](adr/ADR-027-platform-staff-and-audit.md) |
| Knowledge access (CR-020) | Platform owner only, reason, 15-minute grant, regional definer function, audit first | [ADR-028](adr/ADR-028-platform-owner-knowledge-access.md) |
| Agent catalogue (CR-020) | Global catalogue published to every region; customers choose availability only | [ADR-029](adr/ADR-029-agent-catalogue.md) |
| Knowledge scopes (CR-020) | Private items per member; knowledge shared `private` / `members` / `account` | [ADR-030](adr/ADR-030-knowledge-scopes-and-private-items.md) |
| AI keys (CR-020) | Account key or member's own key, by organization policy; no platform AI keys | [ADR-031](adr/ADR-031-ai-key-resolution.md) |
| Account lifecycle (CR-020) | `read_only` → `active` → `deactivated` / `deleting` (30 days) with one guard | [ADR-032](adr/ADR-032-account-lifecycle.md) |
| Logs page (CR-020) | Closed-column error events per region, grouped in the global plane, search by reference | [ADR-033](adr/ADR-033-error-log-and-logs-page.md) |
| Job fairness (CR-020) | Priority classes and per-account caps in the job claim | [ADR-034](adr/ADR-034-job-fairness.md) |
| Hosting step 1 (CR-020) | Vercel Pro + Supabase Pro for the EU cell and the global plane; Saudi cell chosen by a hosting spike | [ADR-035](adr/ADR-035-hosting-step-1.md) |
| Release migration (CR-020) | Account 1 (the owner's data) moved into the new model in steps M1..M7, rehearsed on a staging copy | [ADR-036](adr/ADR-036-release-migration-account-1.md) |

## 2. System context (C4 level 1)

```mermaid
flowchart LR
  owner([Owner<br/>web browser and phone])
  tgUser([Owner on Telegram])
  stranger([Unlinked Telegram user])
  participants([Meeting participants<br/>recorded with consent])
  msq[MoaazTech Squad<br/>private AI expert team]
  ai[(Owner's AI providers<br/>Claude, GPT, Gemini, OpenRouter)]
  stt[(Owner's speech provider<br/>e.g. Groq Whisper)]
  search[(Web search<br/>Tavily, Brave)]
  web[(Public web pages<br/>SAMA, CMA, news)]
  mail[(Email provider<br/>Resend)]
  tg[(Telegram Bot API)]
  sentry[(Sentry<br/>errors only)]

  owner -->|HTTPS| msq
  tgUser --> tg
  stranger --> tg
  tg -->|webhook| msq
  msq -->|sendMessage| tg
  participants -.->|voices in recordings| owner
  msq -->|prompts with minimal context| ai
  msq -->|audio chunks| stt
  msq -->|short queries only| search
  search --> web
  msq -->|notifications| mail
  mail -->|to owner inbox| owner
  msq -->|stack traces, no content| sentry
```

## 3. Containers (C4 level 2)

```mermaid
flowchart TB
  subgraph Browser["Owner's browser (responsive web app)"]
    ui[Next.js React UI<br/>ar RTL / en LTR]
    rec[Recorder<br/>voice + 5-min meeting chunks]
  end

  subgraph Vercel["Vercel Hobby, region fra1"]
    pages[Next.js server rendering]
    api[REST API /api/v1<br/>route handlers]
    runner[Job runner<br/>/internal/jobs/tick and /run]
    hook[Webhooks<br/>Telegram, email]
    subgraph Domain["Domain layer (TypeScript modules)"]
      conv[ConversationService<br/>routing, turns, discuss]
      gw[ModelGateway<br/>BYO AI, fallback, budget]
      kbm[KB and retrieval]
      sched[Scheduler and reminders]
      notif[NotificationService<br/>+ channel adapters]
      priv[Privacy: export, delete]
    end
  end

  subgraph Supabase["Supabase Free, eu-central-1"]
    db[(Postgres<br/>RLS, FTS, trigram)]
    auth[Supabase Auth<br/>password + TOTP]
    rt[Realtime Broadcast]
    cron[pg_cron + pg_net<br/>tick every 15 s]
  end

  r2[(Object storage, EU<br/>Cloudflare R2 or Supabase Storage<br/>documents, audio, exports)]
  ext[(AI, speech, search, email,<br/>Telegram, Sentry)]

  ui -->|HTTPS JSON, cookie| api
  ui -->|SSR| pages
  ui -->|WebSocket, read-only token| rt
  rec -->|signed PUT| r2
  api --> Domain
  runner --> Domain
  hook --> Domain
  Domain -->|SQL over TLS, pooled| db
  api --> auth
  cron -->|HMAC POST| runner
  Domain -->|broadcast deltas| rt
  Domain -->|S3 API| r2
  Domain --> ext
```

### 3.1 Components inside the app (domain modules)

| Module | Responsibility | Main tables | APIs |
|---|---|---|---|
| `auth` | Sign-in, TOTP, lockout, idle timeout, re-auth, activity log | `ops.user_session`, `ops.auth_challenge`, `ops.auth_lockout`, `ops.reauth_grant`, `ops.login_attempt`, `activity_log` | API-002..008, API-105 |
| `settings` | Language, zone, report, retention, budget, preferences, processor list | `owner_settings`, `notification_preference` | API-009..013 |
| `ai` (ModelGateway, SpeechGateway) | Connections, PKCE, key tests, model lists (cached in `ops.model_list_cache`), calls, retries, fallback, metering in the owner's month (also audio seconds) | `ai_connection`, `secure.secret`, `ai_usage`, `ops.model_list_cache` | API-014..023 |
| `agents` | Agent config, aliases, instruction versions, protected safety baseline computed in code (DEV-19), delete with KB Trash/transfer (DEV-20) | `agent`, `agent_alias`, `agent_instruction_version` | API-026..033 |
| `chat` (ConversationService) | Threads, mention parsing, routing, confirmation, turns, discuss rounds, streaming, stop, queue, summaries, auto-titles | `thread`, `message`, `chat_turn`, `message_citation` | API-034..044 |
| `retrieval` | KB/document search (FTS + trigram + optional vectors), context budget | `kb_item`, `document_chunk` | (internal) |
| `web` | `web_search` tool, query guard (RULE-013), untrusted wrapping, citations, monthly counter | `message_citation`, `ops.web_search_usage` | (internal) |
| `documents` | Upload slots, checks, extraction (PDF, DOCX, XLSX, PPTX, TXT/MD/CSV; images only when a vision-capable model is connected, else "no text" (RULE-073, CR-003)), dedupe. CR-009: knowledge files vs chat attachments, unique knowledge-file names with Replace, file access | `document`, `document_chunk`, `document_agent` (CR-009) | API-046..050, API-110/111 (CR-009) |
| `kb` | KB CRUD, duplicate/conflict checks, proposals, decisions, expiry. CR-009: items follow their file's access; in-chat knowledge questions (`origin = chat`) | `kb_item`, `kb_item_agent`, `proposal` | API-051..059, API-112 (CR-009) |
| `training` | Ratings, corrections → proposals | `answer_rating`, `proposal` | API-045, API-058 |
| `reports` | Daily report build (0 AI calls on quiet days), proposals, delivery | `daily_report` | API-060..062 |
| `scheduler` | Tracking tasks, runs, retries, only-new items, DST/zone math | `scheduled_task`, `task_run`, `reported_item` | API-063..067 |
| `coordinator` | Reminders, parse, snooze, tasks, agenda, notes | `reminder`, `task`, `note` | API-068..082 |
| `meetings` | Consent, chunk uploads, file split (`mediabunny`), transcription, transcript, summary, MoM, tasks from MoM (assignee) | `meeting`, `meeting_chunk`, `mom` | API-083..092 |
| `speech` | Voice transcription via speech connection | — | API-093 |
| Job runner (`src/jobs`) | Claim, lock token, retry policies, recurring jobs, dispatch; handlers call the modules above | `ops.job` | API-108/109 |
| `notifications` (NotificationService) | Notification centre, deliveries, retries, fallback | `notification`, `notification_delivery` | API-094..096 |
| `channels` | Linking, inbound commands, Telegram chat, expert switch; adapters live in `src/channels/{email,telegram}` (Resend REST, own Bot API client) | `channel_link`, `link_code`, `unlinked_contact`, `inbound_event`, `ops.channel_inbound`, `ops.channel_action` | API-097..101 |
| `privacy` | Transfer notices, export, delete everything, Trash, **retention and housekeeping** (`RetentionService` runs every nightly step, also meeting audio, DEV-53) | `data_transfer_ack`, `export_job`, `deletion_request` | API-022/023, API-102..107 |
| `usage` | Dashboard aggregates, price table, budget alerts (80 % / 100 %), hard-stop check, web quota alert (DEV-54) | `ai_usage`, `budget_alert`, `ops.model_price` | API-024/025 |

## 4. Environments

| Env | Purpose | URL | Data | Deploy trigger |
|---|---|---|---|---|
| dev | Local development and tests | `localhost:3000`; database tests run on PGlite (in-process Postgres 17) with a test-only Supabase shim, and the Supabase CLI stack (Docker) is optional locally and used in the `supabase` CI job for `pg_cron`, `pg_net`, Vault, Realtime and Auth (CR-004, CR-005); end-to-end tests run against the **e2e fake stack** (§6.3); object storage is faked in memory (no MinIO) | Seed data only (8 agents, fake owner) | — |
| staging | Owner UAT (phase 08), integration with real providers | Its own Vercel project **`moaaztech-squad-staging`**, fixed address `https://moaaztech-squad-staging.vercel.app` (CR-008, PR #26) | Separate Supabase free project (`eu-central-1`), separate file storage (R2 bucket or private Supabase Storage buckets in the staging project, CR-008), **separate Telegram bot**, owner's test AI key; synthetic data only, no confidential documents | Every merge to `main`, or by hand (Actions → Deploy, `staging`); GitHub secret `VERCEL_PROJECT_ID`. **Database migrations applied by hand with owner approval until phase 09** |
| production | Live owner use | Its own Vercel project **`moaaztech-squad`**, created in phase 09; owner domain (TQ-4) or its `.vercel.app` address | Real data; its own Supabase project and file storage | Owner-only manual workflow, version typed twice, refuses unless gates 01–08 are on `main` (CLAUDE.md §2.8); GitHub secret `VERCEL_PROJECT_ID_PRODUCTION` (phase 09); refuses if it equals the staging project id. Phase 09 adds the migration step to the pipeline |

Secrets per environment live in Vercel environment variables (and GitHub environment secrets for workflows), never in the repo.

**CR-008 (owner decision 2026-11-28, PR #26):** staging and production are **two Vercel projects**, each deployed as that
project's production deployment to a fixed address with its own environment variables; Vercel preview deployments are not
used (they changed address on every deploy and sat behind a Vercel login, so webhooks, the job tick and the OpenRouter
callback could not reach them). Neither project has a Git connection; `.github/workflows/deploy.yml` deploys both
([ADR-005](adr/ADR-005-hosting.md) amendment). **Database migrations:** the pipeline does not run them yet; new files in
`supabase/migrations/` are applied to staging by hand with owner approval and recorded in
`docs/08-qa-uat/staging-status.md`, until **phase 09** adds a migration step ([ADR-007](adr/ADR-007-jobs-and-scheduler.md)
amendment).

## 5. Deployment topology

```mermaid
flowchart LR
  subgraph EU["EU (Frankfurt)"]
    v[Vercel functions fra1<br/>+ global CDN for static files]
    s[(Supabase eu-central-1<br/>Postgres, Auth, Realtime, cron)]
    r[(Object storage EU<br/>R2 or Supabase Storage)]
  end
  gh[GitHub Actions<br/>CI, nightly backup]
  b[(Owner browser, KSA)]
  t[(Telegram)]
  p[(AI and speech providers<br/>location per provider)]
  b -->|TLS| v
  b -->|WSS| s
  b -->|signed PUT/GET| r
  t -->|webhook TLS| v
  v --> s
  v --> r
  v --> p
  s -->|pg_net tick| v
  gh -->|pg_dump, age-encrypted| r
```

Latency: KSA → Frankfurt ≈ 80–120 ms round trip (estimate), which is small next to AI generation time and fits NFR-001.
The CDN serves static assets close to the owner.

## 6. Key runtime flows (summary)

Full diagrams: [api-sequence-diagrams.md](api-sequence-diagrams.md).

1. **Chat turn:** `POST /messages` → validate → parse mentions → route (RULE-001..006) → store message + `chat_turn` +
   a `chat.run_thread` job → `202` → `after()` runs the job at once → for each agent and round: `ModelGateway.stream()`
   with assembled context → partial text written about every 150 ms and Realtime deltas → final message with citations
   and disclaimers → consolidated answer (RULE-004: round 1, one review round, consolidation). **Hand-over (CR-005,
   DEV-46):** after about 200 s of work, between replies, the job queues a follow-up `chat.run_thread` job that resumes the
   same turn in a new invocation and skips replies that already exist; each invocation writes at least one reply. A
   heartbeat and the unique "one running turn per thread" index keep the order; the tick re-queues a thread whose runner
   died.
2. **Scheduler:** `pg_cron` every 15 s → `POST /internal/jobs/tick` (HMAC) → recurring steps → claim due jobs
   `FOR UPDATE SKIP LOCKED` → `POST /internal/jobs/{id}/run` per job → handler → success/retry/dead (details in §6.1).
3. **Notification:** domain event → `NotificationService.notify` → `notification` (in-app) + deliveries → `deliver` jobs
   → adapter → retries (RULE-044) → fallback.
4. **Inbound Telegram:** webhook → verify → dedupe → linked chat: store in `ops.channel_inbound` and enqueue a
   `telegram.inbound` job → quick commands or `ChatService.sendFromChannel` (same routing as the web, expert switch) →
   replies sent by `telegram.reply` jobs. `/start <code>` and unlinked senders are answered in the webhook invocation after
   the response (CR-005, DEV-80).

### 6.1 Job runner (as built, CR-005)

- **Table:** `ops.job (kind, payload with ids only, run_at, status, attempts, max_attempts, locked_until, lock_token,
  dedupe_key, last_error_code)`; no browser grants.
- **Tick (API-108):** `ops.jobs_tick()` is scheduled by `pg_cron` every 15 seconds and posts an HMAC-signed empty body
  through `pg_net` (app URL and secret read from Supabase Vault; nothing is called until both exist). The tick first runs
  **recurring steps**, each idempotent by `dedupe_key` and each isolated so a failing step never stops the tick:
  `maintenance.nightly` (03:00 owner time, once per local day), `maintenance.hourly` (once per UTC hour), `report.daily`
  (once the owner's report time has passed, once per local date), `scheduled_task.run` (when a task's `next_run_at` is
  reached; `next_run_at` then moves on) and re-queuing chat threads whose runner died (DEV-48, DEV-65). It then claims up
  to 20 due jobs with `FOR UPDATE SKIP LOCKED`, a 6-minute lock and a fresh lock token, skipping accounts that are being
  deleted (RULE-062).
- **Dispatch (API-109):** the tick calls `POST /internal/jobs/{id}/run` for each claim with the lock token in the signed
  body and waits at most 10 s for the call to be accepted; the run continues in its own invocation (≤ 300 s). A run with a
  stale token gets `409`.
- **Immediate start (DEV-47):** jobs created by an owner request (chat turn, extraction, KB from a document, notification
  delivery, export, delete everything) are also started at once with `after()` in the same invocation; the tick is the
  safety net if that is cut.
- **Outcome:** success; retryable error → back to `queued` with the kind's retry delay; permanent error → `failed`; out of
  attempts → `dead` and one owner alert ("A background task failed"), except kinds that alert themselves.
- **Run-time limit (CR-008, DEF-017):** a run still going after 270 s is recorded as `RUN_TIMEOUT` and retried or marked
  dead like any retryable error (it no longer expires silently as `LOCK_EXPIRED`); API-109 registers its run with `after()`.
  `vercel.json` sets `maxDuration`: tick 60 s; job run, chat turn and retry 300 s; health 10 s.
- **Database client (CR-008, DEF-017):** postgres.js with `max_pipeline: 1` (Supavisor transaction mode does not answer
  pipelined queries), `prepare: false`, bounded connect / queue / query / idle waits and per-transaction
  `statement_timeout` and `idle_in_transaction_session_timeout`; a time-out becomes `503 SERVICE_UNAVAILABLE`
  ([ADR-003](adr/ADR-003-database-and-kb-search.md) amendment).
- **Job kinds and retry delays:**

| Kind | Work | Retries |
|---|---|---|
| `chat.run_thread` | A chat turn (all agents and rounds), handing over after ~200 s | 5 s, 30 s |
| `document.extract` | Check the upload, extract text, chunk | 30 s, 2 min |
| `kb.from_document` | KB items or flagged proposals from a document (API-056); CR-009: started by itself when a knowledge file is ready, with the file's access | 30 s |
| `document.replace` (CR-009) | Move the replaced knowledge file to the Trash and re-link its items and pending proposals to the new file (RULE-077) | 30 s, 2 min |
| `kb.chat_check` (CR-009, CR-010) | After a turn: the light model lists the owner's own statements (RULE-069), each is checked against the items the replying agent may use (RULE-017, RULE-020) and repeats or contradictions become the reply's knowledge card, up to 5 lines (RULE-078, D-8). Once per turn (DEV-111, DEV-112); when the light model is unavailable, one retry after 30 s, then pending suggestions without a card (DEV-114, EC-079) | 30 s |
| `telegram.kb_question` (CR-010) | Sends the knowledge card to Telegram right after the reply: one message, one row of three buttons per line, callback data `kq:<card>:<line><o\|n\|b>` within Telegram's 64 bytes; deduplicated per reply, retried while the reply is still being delivered (DEV-113) | 30 s, 2 min |
| `document.copy_object` (CR-010) | One-off from the CR-009 backfill: copies a chat file's stored object for each further conversation it was attached in, so an object key is never shared (DEV-108) | 30 s, 2 min |
| `notification.deliver` | One delivery to e-mail or Telegram (RULE-044); then fallback | 1, 4, 9 min |
| `email.lockout` | Lockout alert, always e-mailed (RULE-066) | 1 min |
| `reminder.fire` | Advance notice, due delivery, the single re-send | 30 s, 2 min |
| `meeting.split` | Split an uploaded file into ≤ 5-minute pieces (`mediabunny`) | 30 s, 2 min |
| `meeting.transcribe_chunk` | One piece to the speech provider | 30 s, 2 min, 5 min |
| `meeting.finalize` | Transcript, summary, MoM draft | 1, 5, 15 min |
| `meeting.idle_check` | Finish a recording with no chunk for 15 minutes (EC-040) | 1 min |
| `report.daily` | Daily report; the last attempt sends lists only | 5, 15 min |
| `scheduled_task.run` | One tracking run (RULE-028: 3 retries, 10 minutes apart) | 10 min |
| `telegram.inbound` | One message or button press from the linked chat | 30 s |
| `telegram.reply` | One agent reply to Telegram (RULE-044 delays) | 1, 4, 9 min |
| `privacy.export` | Build the export ZIP | 1, 10, 60 min |
| `privacy.delete_everything` | Delete stored objects, reactivate the account | 1, 5, 30 min (10 attempts) |
| `maintenance.nightly` / `maintenance.hourly` | Retention, purges, housekeeping / proposal expiry | 10 min / 5 min |

### 6.2 Live replies (as built, CR-005)

The runner writes the partial reply into its message about every 150 ms and publishes `message.delta`,
`message.completed` and `turn.status` to Supabase Realtime Broadcast on `thread:<id>` (and `notification.created` on
`notifications:<account>`). The browser subscribes with the API-044 token: an HS256 JWT (10 minutes, refreshed every
8 minutes) with role **`msq_realtime`**, which has no grants on any application table and is allowed by a Realtime policy
only to read Broadcast messages on its own topics (DEV-26). While subscribed, the screen also reads API-040 every 5 s as
a safety net; if the subscription fails or Realtime is not configured, it polls every 0.7 s (DEV-25).

### 6.3 Test stacks (as built, CR-005)

- **Unit, contract and integration tests** (Vitest) run every migration on PGlite with a small Supabase shim; fakes only at
  the edges (AI providers, speech, search, e-mail, Telegram, object storage), no network.
- **`supabase` CI job:** the pinned Supabase CLI starts the local stack with the migrations; `npm run test:supabase` checks
  the `pg_cron` schedule, a Vault-signed `pg_net` tick verified by the app's HMAC code, Realtime (own topic received, other
  topics refused, no table privileges) and Supabase Auth password + TOTP.
- **e2e fake stack** (`tests/e2e/support/fake-stack.ts`): PGlite over TCP, a fake Supabase Auth, fake AI and speech
  providers, fake search, fake Resend, fake R2, a fake Telegram Bot API (`/__test/telegram/...`) and a signed tick every
  second instead of `pg_cron`; Playwright runs the production build against it in Chromium (desktop and 360 px).

## 7. The channel layer

```mermaid
flowchart LR
  subgraph Core["Channel-independent core"]
    conv[ConversationService<br/>RULE-002 routing, RULE-043 switch,<br/>FR-048 quick commands]
    ns[NotificationService<br/>RULE-038 prefs, RULE-044 retry/fallback,<br/>RULE-045 length]
  end
  subgraph Adapters["ChannelAdapter implementations"]
    inapp[InAppAdapter<br/>Realtime + notification centre]
    email[EmailAdapter<br/>Resend]
    tele[TelegramAdapter<br/>own Bot API client, 4,096 chars, 1 msg/s/chat]
    wa[WhatsAppAdapter v2<br/>coordinatorOnly, 24-h window,<br/>templates, daily cap]
    teams[TeamsAdapter v2<br/>admin-installed app]
  end
  conv --> tele
  conv -.-> wa
  conv -.-> teams
  ns --> inapp
  ns --> email
  ns --> tele
  ns -.-> wa
  ns -.-> teams
```

As built (CR-005, DEV-78): the Telegram transport (`src/channels/telegram`) is a small Bot API client of our own
(`sendMessage`, `answerCallbackQuery`, `editMessageReplyMarkup` over `fetch`). Rate limits (≤ 1 message/s per chat, ≤ 25/s
overall) are Postgres token buckets shared by all serverless instances; waits up to 10 s happen inside a send, longer ones go
back to the job. The e-mail adapter (`src/channels/email`) calls Resend's REST API with the delivery id as Idempotency-Key.

`ChannelAdapter` contract (TypeScript, phase 05):
- `capabilities: { maxTextLength, supportsButtons, supportsMarkdown, expertAgentsAllowed(settings), coordinatorOnly, requiresOptIn, windowHours?, dailyCap? }`
- `send(target, rendered): Promise<{ status: 'sent' | 'retryable' | 'permanent', providerMessageId?, retryAfterSec?, errorCode? }>`
- `parseInbound(raw): InboundMessage | null` and `verify(request): boolean` for two-way channels.

Rendering is done once per channel from a channel-neutral `NotificationPayload` / agent answer (Markdown subset). Long
content becomes a ≤ 1,000-character summary + link (RULE-045); disclaimers and citations are always kept or linked.
Telegram buttons (inline keyboard) are used for proposal accept/reject and reminder done/snooze, with typed commands
(`accept 2`, `قبول 2`) as an alternative (FR-048).

## 8. Cross-cutting concerns

### 8.1 Authentication and authorisation
- Owner-only in v1; role `owner` has every permission (PRD §3). Sign-in: password → TOTP (AAL2) → HttpOnly cookie session.
  As built (CR-005, DEV-10): the cookie holds an opaque random token for a server-side session in `ops.user_session`
  (SHA-256 hash stored); the Supabase Auth session is signed out right after sign-in, so idle timeout and revocation live in
  one place.
  Idle timeout 60 min, lockout 5/15 min with email, recovery codes, re-auth for sensitive actions ([ADR-004](adr/ADR-004-auth.md)).
  CR-007 (owner decisions D-1..D-3 of the phase 07 review, 2026-11-28): a session also ends **12 hours after sign-in**
  (TD-057); re-authentication is also needed to **create a Telegram linking code** (API-098) and to **request an export**
  (API-102), and a successful link sends a forced "Telegram linked" alert in-app and by e-mail (TD-058); the cookie is
  **`__Host-msq_session`** (TD-059, built with the phase 08 fixes); export download links are valid **15 minutes** (TD-060).
- **Second factor in the database too** (phase 07, SEC-001; CR-007): every `public` table with RLS has a restrictive
  `<table>_require_aal2` policy, so a password-only Supabase token reaches no data even if the Data API were exposed; the
  Data API itself is switched off in staging and production (phase 09 checklist C-1). See [data-model.md](data-model.md) §3.
- **Agents are system actors, not users:** they act only inside a turn or job. As built (CR-005, DEV-37, DEV-60,
  DEV-75), the only tool is the read-only `web_search`. Knowledge the agent may see is retrieved automatically for every
  reply (top 6 items in scope) instead of a `kb_search` tool. There are no `propose_*` tools: reminders and tracking tasks
  from chat are recognised by deterministic parsers in the composer ("remind me …", "@agent track …") and shown as
  confirmation cards; chat knowledge reaches the KB through corrections, uploads and the daily report as proposals.
  **Nothing changes until the owner confirms** (RULE-016, RULE-032, RULE-069).
- Unlinked channel users: no processing; one generic reply per 24 h (RULE-042).
- v2: roles `admin`/`member` and organisation memberships; permission checks are already centralised in a `can(user, action, resource)` helper.

### 8.2 Validation and error format
- Zod schemas at every boundary (HTTP, webhooks, job payloads, AI tool arguments). Business rules in the domain layer.
- RFC 9457 problem+json with stable `code` and `rule` ([api-documentation.md §2](api-documentation.md#2-error-codes)).
- Runtime problems during turns/jobs are shown as **codes on the agent's own reply** (`systemCode`, with Retry; CR-005 DEV-28) **or notifications with codes** (e.g. `AI_OUT_OF_CREDIT`), never stack traces.

### 8.3 Logging, tracing, metrics (no PII, no content)
- JSON logs: `requestId`, `jobId`, `turnId`, module, event, code, duration; **never** bodies, prompts, answers, file names,
  emails or keys (redaction list + review rule). Sentry with `sendDefaultPii: false` and body stripping.
- Owner-visible: notification centre, run history, activity log (NFR-020). Usage analytics are counts only (PRD §8).

### 8.4 Internationalisation and RTL
- Locales `ar` (default for an Arabic browser) and `en`; next-intl ICU messages in `messages/ar.json`, `messages/en.json`;
  a CI check fails if a key exists in one file only (NFR-010: 100 % coverage).
- `<html lang dir>` per locale; Tailwind logical utilities only (lint rule bans `ml-`/`mr-`/`left-`/`right-`).
- Bidirectional text: each message paragraph `dir="auto"`; links, code, numbers, emails wrapped in `<bdi dir="ltr">` (RULE-056).
- Numbers: Western digits in both languages (`ar-SA-u-nu-latn`), Gregorian calendar (`-u-ca-gregory`) (RULE-057).
- Answer language: detected per message by counting Arabic-script vs Latin-script words (RULE-055); fixed-language setting overrides; reports use the report language.
- Fonts (CR-011, ADR-020): Readex Pro for headings and IBM Plex Sans Arabic for body text, both self-hosted with `@fontsource` (no font CDN; CSP unchanged).
- Look and themes (CR-011): design tokens as CSS variables exposed through Tailwind `@theme`; `<html data-theme>` rendered from `owner_settings.ui_theme` (`auto` resolved by `prefers-color-scheme` in CSS, no inline script); side menu folded state in the `msq_sidebar` cookie per device; CSS-only motion with `prefers-reduced-motion` respected. Full reference: [design-system.md](design-system.md).

### 8.5 Time zones
- Store instants in UTC; store schedules as local time + IANA zone; compute with a tz database library (Temporal polyfill or `date-fns-tz`).
- `next_run_at` recomputed after every run and on zone change; DST gap → first valid minute; overlap → first occurrence (RULE-027).
- "Today", "overdue", "stale", the daily-report day and quiet-day checks all use the owner's zone.

### 8.6 Money and tokens
- AI cost is an **estimate**: `tokens × owner-entered price` (or provider-reported cost, e.g. OpenRouter usage), stored as
  integer USD micro-units. Budget in USD micro-units or tokens (RULE-054). Alerts once per threshold per month.
- Token budgeting per call ([ADR-010](adr/ADR-010-ai-gateway.md)): target ≤ 6,000 and hard cap 8,000 input tokens for single-agent
  replies (NFR-012); measured per agent on the dashboard (TC-179).

### 8.7 Caching
- No caching of personal content in CDNs (`Cache-Control: private, no-store` on API responses).
- Provider model lists are cached for 1 hour per connection in the database (`ops.model_list_cache`), because serverless
  instances share no memory (CR-005, DEV-17). Rate-limit and Telegram send buckets are also in Postgres for the same reason.
- Static assets: immutable CDN caching.

### 8.8 Rate limiting and abuse
- Postgres token buckets per session/IP-hash (limits in [api-documentation.md §1](api-documentation.md#1-conventions)).
- Outbound: Telegram ≤ 1 msg/s per chat, ≤ 25 msg/s global, honour `retry_after`; search ≤ 5 lookups/reply (RULE-015); AI retries bounded (RULE-052).
- Vercel's platform firewall/DDoS protection in front of everything; webhook endpoints verify signatures before parsing.

### 8.9 Secrets
- Platform secrets in Vercel/GitHub environment secrets (names in [project-structure.md §7](project-structure.md#7-environment-variables-names-only)).
- Owner secrets (AI keys, OpenRouter key, Telegram chat ids) in `secure.secret` with envelope encryption ([ADR-014](adr/ADR-014-secrets-and-encryption.md)).
- **Lint rule (CR-005, TD-012):** `no-restricted-imports` forbids importing `@/lib/crypto/secrets` anywhere in `src/` except
  `src/modules/ai`, `src/modules/channels`, `src/channels` and `src/lib/crypto`, so only those can reveal a secret.
- `JOB_HMAC_SECRET` also stored in Supabase Vault for `pg_net` calls. Rotation runbook in phase 09.

### 8.10 Feature flags
- Simple owner settings act as flags: `telegramExpertAccess` (RULE-043), `semanticKbSearch`. Build-time flags via env vars for unfinished features (`FEATURE_*`).

### 8.11 Backups, RPO/RTO
- Nightly `age`-encrypted `pg_dump` → R2 (30-day lifecycle) → RPO ≤ 24 h; restore runbook + drill in phase 09 → RTO ≤ 24 h (NFR-014). See [ADR-018](adr/ADR-018-backups.md).

### 8.12 AI-specific safety (OWASP LLM top risks)
| Risk | Control |
|---|---|
| Prompt injection via web/documents (RULE-069, NFR-006) | Untrusted content in delimited data blocks; system baseline states it is information only; tool whitelist of proposals only; owner confirmation for every state change; ≥ 10-case injection test set (phase 07) |
| Sensitive data disclosure | Minimal context (RULE-070); keys never in prompts; search query guard (RULE-013); no cross-agent KB leakage (RULE-017 filter in SQL) |
| Excessive agency | No tools that send messages, change settings or write KB directly |
| Regulated advice (RULE-058..060) | Disclaimers appended **by code** after generation (not by the model) for Legal, Finance, HR on every channel; Finance baseline forbids securities recommendations; regulation statements require source + date or "unverified" |
| Unbounded consumption | Per-message agent cap with confirmation (RULE-003), round cap (RULE-004), lookup cap (RULE-015), budget alerts/hard stop (RULE-054) |

### 8.13 Undo of deletions (CR-012, ADR-021)
- **Move to Trash** is sent at once; Undo calls the existing restore (API-039, API-107). **Permanent deletes** (API-030 agent,
  API-066 tracking task) are held in the browser for the 6-second Undo and sent when the toast closes, or at once with
  `fetch(..., { keepalive: true })` on leaving the page (`pagehide` or `visibilitychange` to hidden). One small client helper next
  to the ToastProvider; no server state, endpoint or job. The delayed request carries the usual CSRF header, `Origin` and session
  cookie (§8.1).
- The other CR-012 items are ordinary additions to existing modules: `auth` (display name, API-113), `agents` (colour, API-114),
  `chat` (pin order and limit, API-034, API-037), Trash restore service (API-115), `usage` (per-day filters, API-024), activity log
  (filters, API-105). The daily chart is an SVG component (design-system.md §8.5): no chart library, CSP unchanged.

## 9. Security architecture

**Trust boundaries:** (1) browser ↔ app (TLS, cookie session, CSRF header, CSP); (2) app ↔ database (service role only on
the server; RLS as a second wall); (3) app ↔ external processors (owner keys, minimised data, transfer notice);
(4) inbound webhooks (signature/secret verification first); (5) scheduler → app (HMAC + timestamp); (6) browser ↔ object storage, R2 or Supabase Storage (short-lived signed URLs bound to one key; CR-008).

**Controls:**
- **OWASP ASVS level 2** target (NFR-004), verified in phase 07: V2 authentication (MFA, lockout), V3 sessions (HttpOnly,
  idle timeout, 12-hour absolute lifetime and `__Host-` cookie per CR-007, revoke), V4 access control (account scoping + RLS), V5 validation (Zod), V6 cryptography (AES-256-GCM,
  TLS 1.2+), V7 logging without sensitive data, V8 data protection (no-store), V12 files (type/size checks, no inline
  serving), V13 API (problem+json, rate limits), V14 configuration (security headers).
- Security headers: strict CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` allowing microphone for self only, no
  `X-Powered-By`. **CSP as built (CR-005, TD-002):** a new nonce per request in `src/proxy.ts`
  (`script-src 'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'` scripts); `connect-src` allows only the app, the
  object-storage origin in use (the R2 EU endpoint, or the Supabase Storage origin when `STORAGE_PROVIDER=supabase`, CR-008) and the Supabase project (https and wss); `frame-ancestors 'none'`, `object-src 'none'`; API responses get `default-src 'none'`. The one exception is
  `style-src 'unsafe-inline'` (style attributes cannot carry a nonce; no script can run through it). Sentry is not loaded in
  the browser, so there is no Sentry origin.
- Encryption: in transit TLS everywhere; at rest by providers (Postgres disk, R2 SSE or Supabase Storage) + envelope encryption for secrets +
  `age` for backups.
- Privacy (NFR-007): processor list in settings (API-013); transfer notice per provider (RULE-012); no-training settings
  (RULE-061); export after re-authentication with 15-minute download links (RULE-063, CR-007); delete everything (RULE-062; a job
  still running cannot leave a file or row behind: the storage sweep waits for running jobs' locks and a trigger refuses new
  account rows while `deleting`, phase 07 SEC-002, CR-007); PDPL breach-notice readiness (72 h to SDAIA, Research §10): Sentry/uptime alerts + activity log support detection.
- Supply chain: lockfile committed (every package at least two weeks old), `npm audit` + gitleaks in CI, CodeQL `actions` and `javascript-typescript` (added in phase 05).

## 10. v2 readiness (kept open, not built)

| v2 need | Design choice that keeps it open |
|---|---|
| Customer and organisation accounts, seats (FR-080, FR-081) | `account_id` everywhere + RLS; `app_user.role`; Supabase Auth sign-up can be enabled per environment |
| Isolation (FR-092) | RLS on every table; tests with two accounts in phase 07 |
| Plans, subscriptions, payments on web (FR-082..FR-084) | Reserved tables `plan`, `subscription`, payment webhooks via the same webhook pattern; never inside chat channels |
| Packaging agents (FR-085) | Instructions already versioned; KB scope separates agent knowledge from private threads; packs = copy of instruction version + selected KB items |
| One Telegram bot for all customers (FR-088) | `channel_link` unique per external user globally, mapped to an account |
| WhatsApp (Coordinator only), Teams (FR-044, FR-046, FR-089, FR-090) | `ChannelAdapter` capability flags (`coordinatorOnly`, window, templates, daily cap) |
| Customer BYO-AI onboarding (FR-087) | Connections are per account; OpenRouter PKCE already built |
| KSA residency for enterprise buyers | App is portable (Node + Postgres + S3 API) → Azure Saudi Arabia East |
| Scale | Move to Vercel Pro + Supabase Pro (~US$45/month) without code changes |

## 11. Estimated running cost

| Item | Staging / month | Production / month |
|---|---|---|
| Vercel Hobby | US$0 | US$0 |
| Supabase Free | US$0 | US$0 |
| Cloudflare R2 (≤ 10 GB; needs a payment card) **or** Supabase Storage (Free: 1 GB, 50 MB per file, CR-008) | US$0 | US$0 |
| Resend (≤ 100/day) | US$0 | US$0 |
| Tavily + Brave (≤ ~2,000 calls) | US$0 | US$0–4 |
| Sentry free | US$0 | US$0 |
| Telegram | US$0 | US$0 |
| GitHub (CI, backups) | US$0 | US$0 |
| Domain (optional) | — | ~US$1 |
| **Total** | **US$0** | **US$0–2 typical, ≤ US$5 worst case** |

NFR-011 cap (owner decision 2026-11-21): **US$10/month for the platform, excluding the owner's own AI and speech-to-text usage**. That usage is paid to the owner's providers (see [tech-options.md §5](tech-options.md#5-cost-estimate-monthly-v1-scale)).

## 12. Risks and open questions

| # | Risk / question | Impact | Mitigation / proposal |
|---|---|---|---|
| AR-1 | Supabase Free pauses after 7 days of inactivity | Scheduler stops | Uptime check every 5 min touches the DB; daily owner use; alert if health fails |
| AR-2 | Free-tier limits change (Vercel, Supabase, R2, Tavily, Resend) | Cost or features | Usage dashboard + 80 % alerts; documented upgrade path; portable code |
| AR-3 | 300 s function limit for long steps (large document extraction, 3-hour file split) | Failed jobs | Chunked steps; chat turns hand over between invocations (§6). Phase 05 result (CR-005, DEV-55): uploaded files are split by copying encoded packets with `mediabunny` (no decoding, no binary), in milliseconds in tests; the 300 MB file in memory is checked on staging (TD-034) |
| AR-4 | EU hosting vs KSA data residency | Compliance perception; v2 enterprise | Transfer notice, minimisation, encryption; Azure Saudi Arabia East migration path |
| AR-5 | Telegram terms check done but partly verified | Expert access may be disallowed later | Owner decision: experts ON in v1, turned on in settings after reading the terms; RULE-043 switch can turn them off at once. Phase 05: privacy policy page + no-AI-training safeguards |
| AR-6 | Gulf Arabic transcription accuracy (NFR-018) | Voice feature quality | Swap speech provider; measure in phase 08 |
| AR-7 | Token use above NFR-012 in discussions | Owner AI cost | Earlier replies summarised for later rounds; cap check; dashboard per agent |
| AR-8 | Single developer-agent knowledge of Supabase specifics | Delays | Use Supabase CLI migrations and official docs (Context7) |
| AQ-1 | CodeQL language list must add `javascript-typescript` when code exists (phase 05) | — | ✅ Done in slice 0 |
| AR-10 | CR-009 migration backfill on staging (attachments without a thread, items linked to files only by name, duplicate names) | Wrong links or a stopped migration | Backfill rules D-1..D-3; the migration stops and lists conflicts instead of guessing; applied by hand with the owner's approval; one extra light-model call per chat turn only when the owner states something (RULE-078) |
| AR-9 | Supabase Storage Free (CR-008): 50 MB per file, 1 GB in total, no lifecycle rules, project-wide S3 keys | Meeting files over 50 MB, exports over 50 MB and more than 1 GB of files cannot be stored; backups need another destination | Owner decisions listed in CR-008 §7; R2 stays available with `STORAGE_PROVIDER=r2`; keys server-only and per environment |

## 13. Wave C architecture: accounts, two regions, admin portal (CR-020, proposed)

> **Status:** design only. It describes what the Wave C slices C1..C7 build after CR-020 is merged; until then §1..§12 describe the
> running system. Requirements: CR-019 (FR-119..FR-144, NFR-027..NFR-039, RULE-100..RULE-130, EC-170..EC-231).

### 13.1 Plain-language summary (for the owner)

- **Accounts.** A person has one **login** (e-mail with a password, or Google, or Microsoft). With it they can have one individual
  account and be a member of organizations. An organization has exactly one owner, admins and members. People join an organization
  only by invitation.
- **Two data regions.** At sign-up the customer chooses where the account's data lives: the EU or Saudi Arabia. It never changes. All
  chats, knowledge, files, keys and backups of the account stay in that region. A small **global part** in the EU keeps only logins,
  sessions, the list of accounts (ids, region, state, and the name if you agree in Q-1) and the admin portal.
- **Isolation in the database.** Every request runs with "this person, in this account" set inside the database. The database rules
  (Row Level Security) then hide every row of other accounts and every private item of other members, **even if the code forgets a
  filter**. Tests with two accounts prove this on every build.
- **Admin portal.** You and your sub-admins manage accounts, logins, limits, the agent catalogue and the Logs page. Staff screens show
  only numbers and settings. Only you can open a customer's knowledge, with a reason; every look is written to an audit log that
  nobody can change.
- **Cost.** This needs paid hosting (Vercel Pro and Supabase Pro, and a Saudi hosting provider for the Saudi region): see §13.9 and
  CR-020 Q-3.

### 13.2 System context (C4 level 1, Wave C)

```mermaid
flowchart LR
  cust([Customers<br/>individuals and organization members])
  po([Platform owner])
  sub([Sub-admins])
  subgraph MSQ[MoaazTech Squad]
    global[Global identity plane<br/>app.domain, EU]
    eu[Regional cell eu<br/>eu.domain]
    sa[Regional cell sa<br/>sa.domain, when opened]
  end
  google[Google / Microsoft<br/>sign-in]
  ai[Customers' AI providers]
  tg[Telegram<br/>one bot per region]
  mail[E-mail provider]
  search[Web search providers]
  cust -->|sign in, sign up, switch account| global
  cust -->|use the app| eu
  cust -->|use the app| sa
  po -->|admin portal, knowledge access| global
  sub -->|admin portal| global
  global -->|OAuth| google
  eu --> ai
  sa --> ai
  eu --> tg
  sa --> tg
  global --> mail
  eu --> mail
  sa --> mail
  eu --> search
  sa --> search
```

### 13.3 Containers (C4 level 2, Wave C)

```mermaid
flowchart TB
  subgraph G[Global identity plane - EU]
    gapp[Next.js app, CELL_ROLE=global<br/>sign-in, sign-up, account menu, invitations, admin portal]
    gauth[Supabase Auth<br/>users, password, TOTP, Google, Microsoft]
    gdb[(Global Postgres<br/>identity.*, platform.*<br/>role msq_global)]
  end
  subgraph EU[Regional cell eu]
    eapp[Next.js app, CELL_ROLE=region, REGION=eu<br/>customer app, /staff pages, job runner]
    edb[(Regional Postgres<br/>roles msq_app, msq_system, msq_staff, msq_realtime)]
    ert[Supabase Realtime eu]
    eobj[(Object storage eu)]
    ecron[pg_cron tick 15 s]
  end
  subgraph SA[Regional cell sa - hosting per spike]
    sapp[Same build, REGION=sa]
    sdb[(Regional Postgres sa)]
    srt[Realtime sa]
    sobj[(Object storage sa)]
  end
  gapp --> gauth
  gapp --> gdb
  gapp <-->|signed commands API-197 / events, audit, hand-off API-193..API-196| eapp
  gapp <-->|same contract| sapp
  eapp --> edb
  eapp --> ert
  eapp --> eobj
  ecron --> eapp
  sapp --> sdb
  sapp --> srt
  sapp --> sobj
```

Step 1: the global plane and the `eu` cell are **one Vercel project and one Supabase project** in Frankfurt (separate schemas and
database roles), with hosts `app.` and `eu.` routed by `CELL_ROLE` in the same code; they can be split later without code change
(ADR-024 §2, ADR-035). The `sa` cell is a separate deployment and database in Saudi Arabia (provider from the hosting spike).

### 13.4 Database roles and the account context (ADR-022)

| Role | Used by | Can do |
|---|---|---|
| `msq_app` (default, `DATABASE_URL`) | Every customer request and account job | Only rows allowed by RLS for `app.current_account()` and `app.current_user_id()`; no `BYPASSRLS` |
| `msq_system` (`SYSTEM_DATABASE_URL`) | Job claim, outbox ship, purge, command handler; an allow-list of files enforced by lint (the session and Telegram-link look-ups use narrow definer functions instead, SEC-070) | Cross-account system work (`BYPASSRLS`), never called from a customer route without the guard |
| `msq_staff` (`STAFF_DATABASE_URL`) | Regional staff pages | Only `staff_view` views and two definer functions; no grant on content tables |
| `msq_global` (`GLOBAL_DATABASE_URL`) | Global plane | `identity.*`, `platform.*`; no regional content exists there |
| `msq_realtime` | Browser Realtime token | Only the topics allowed by `app.realtime_topic_allowed()` (account and user in the topic) |
| `postgres` | Migrations only | Owner of tables, views and functions |

Request path: session guard → `X-Account-Id` check → account state guard (ADR-032) → `withAccountContext(userId, accountId)` opens a
transaction and sets `app.user_id`, `app.account_id`, `app.actor` with `set_config(..., true)` (safe with Supavisor transaction mode)
→ queries → commit. A tenant query outside the helper throws `TENANT_CONTEXT_MISSING`. Sequence:
[api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context).

### 13.5 Environments (Wave C)

| Environment | Global plane | Cell `eu` | Cell `sa` | Data |
|---|---|---|---|---|
| Local / CI | Supabase CLI stack (one database, global and regional schemas) | same stack, `REGION=eu` | second app process `REGION=sa` on the same stack with a separate database | Synthetic; the two-account and two-region harnesses run here |
| Staging | Staging Vercel project + staging Supabase (EU), in the Pro team | same project | **runs in the EU with synthetic data only (P)**, so the cross-region paths are tested without paying for Saudi hosting | Synthetic and the rehearsal copy of account 1 (ADR-036) |
| Production | `app.<domain>` (EU) | `eu.<domain>` (EU) | `sa.<domain>` in Saudi Arabia, opened only after CR-020 Q-2 | Real |

Staging migrations stay manual and owner-approved (CLAUDE.md §6); each slice's migration is applied to staging **before** its PR is
merged, migration first and code after (SEC-025).

### 13.6 Deployment topology (Wave C step 1)

```mermaid
flowchart LR
  subgraph Browser
    W[Web app]
  end
  subgraph Vercel_fra1[Vercel Pro - fra1]
    APP[app.domain + eu.domain<br/>one project, routes by host]
  end
  subgraph Supabase_FRA[Supabase Pro - eu-central-1]
    GDB[(identity, platform schemas)]
    EDB[(regional eu schemas)]
    AUTH[Auth]
    RT[Realtime]
  end
  subgraph KSA[Saudi provider - spike]
    SAPP[sa.domain app]
    SDB[(Postgres sa)]
    SOBJ[(Storage sa)]
  end
  R2[(EU object storage)]
  W -->|HTTPS| APP
  W -->|HTTPS| SAPP
  APP --> GDB
  APP --> EDB
  APP --> AUTH
  APP --> RT
  APP --> R2
  SAPP --> SDB
  SAPP --> SOBJ
  SAPP <-->|signed HTTPS| APP
```

### 13.7 Cross-cutting concerns (changes to §8)

| Concern | Wave C design |
|---|---|
| Authentication | Global login (password + e-mailed code, or Google / Microsoft with no extra code, Q-13); global session `__Host-msq_session`; regional session `__Host-msq_rsession` by hand-off; staff regional session `__Host-msq_staff` (30 min idle, 2 h max, P). The authenticator app belongs to the login (RULE-104). ADR-025, ADR-026 |
| Authorisation | Role in the account (`owner`, `admin`, `member`) checked in the route and again by RLS write policies; private items by `owner_user_id`; account state by the guard and the restrictive `account_writable` policy; staff by a closed permission list re-read on every call. ADR-022, ADR-027, ADR-032 |
| Logging and errors | Every error answer carries a reference `XXXX-XXXX`; tracked errors go to `ops.error_event` (closed columns) and are grouped in the global Logs store; Sentry stays content-free. ADR-033 |
| i18n | New screens (sign-up, account menu, members, invitations, admin portal) in Arabic and English; the organization name in any script (EC-222); dates in the viewer's time zone |
| Caching | No cross-account cache: any server cache key starts with the account id, and with the user id for anything derived from private items or scoped knowledge (SEC-073); `Cache-Control: no-store` on regional API answers stays |
| Rate limiting | Existing token bucket keyed per session or IP, plus per-account keys for invitations (50/day) and per-IP keys for sign-up (5/hour, P); job fairness by priority classes and per-account caps (ADR-034) |
| Realtime | Topics `thread:<accountId>:<threadId>` and `notifications:<accountId>:<userId>`, checked by `app.realtime_topic_allowed()` with membership; deltas batched 300 ms (P) to stay inside the Realtime quota |
| Secrets | Separate HMAC secrets per direction and region; `PLATFORM_OWNER_USER_ID` in every environment; no platform AI keys (ADR-031) |
| Backups | Per cell, in its own region (ADR-018 amendment); the global plane backed up in the EU |

### 13.8 Threat model for Wave C (STRIDE summary)

| Threat | Example | Control |
|---|---|---|
| Spoofing | Use of another person's invitation link | E-mail must match the invited address (EC-188); token stored as SHA-256; single use, 3 days |
| Spoofing | Google identity with an unverified e-mail taking over a login | Unverified e-mail refused; auto-linked identity stays pending until confirmed with password and code (EC-177, EC-178) |
| Spoofing | Forged region-to-global or global-to-region call | HMAC per direction and region over timestamp, region, method, path, id and body; 60 s skew; replay refused by a unique row in the receiving database; closed schemas (SEC-067) |
| Spoofing | Login CSRF: a foreign page posts the attacker's own hand-off code to a regional host | `/auth/handoff` accepts only `Origin: https://app.<domain>`; another user's regional session is revoked first (SEC-056) |
| Spoofing | Admin portal or knowledge access opened with a stolen Google / Microsoft account (no code after the provider, RULE-103) | Fresh re-authentication for API-174, API-181, API-182 (SEC-054); staff step-up for the whole portal proposed to the owner (SEC-055) |
| Tampering | Member changing an account-wide setting or another member's item | Role check in route + RLS write policies; `owner_user_id` policies |
| Tampering | Staff changing or deleting audit entries | Append-only table: no update / delete grant; trigger refuses update and delete except through one definer retention function for rows older than 2 years; no custom-setting guard (SEC-060) |
| Tampering | Mass assignment: a member's request activates its account, raises its limits or queues a job as another member | Control columns and limits writable only by definer functions; `ops.job` insert bound to the caller's user (SEC-057, SEC-058) |
| Repudiation | Platform owner denies opening knowledge | Audit entry with reason written **before** any content is returned; grant id links every read |
| Information disclosure | Code forgets `account_id` filter | RLS bound to `msq_app` + `withAccountContext()`; two-account harness on every build (NFR-032) |
| Information disclosure | Customer content in the global plane or in logs | Closed event and command schemas; contract and marker tests (NFR-034); error events have no text column |
| Information disclosure | Sub-admin reads content | `msq_staff` has no grant on content tables; no permission value for knowledge; definer function checks grant and platform owner |
| Denial of service | One big account starves others' jobs or Realtime | Per-account job caps and priority (ADR-034); rate limits; 300 ms delta batching; seat and storage limits |
| Denial of service | Sign-up abuse | Bot check (Turnstile, P), per-IP limits, same answer for existing e-mails, pending rows expire in 24 h |
| Elevation of privilege | Second platform owner by a bug | Unique partial index + trigger that needs the migration role (SEC-060); `PLATFORM_OWNER_USER_ID` compared in the global plane and in each region |
| Elevation of privilege | Staff session calling customer routes | Separate cookie and route guard; staff sessions never get an account context on customer tables |
| Elevation of privilege | A removed or reduced staff member keeps power; one staff session used for many accounts | Staff regional sessions: no grace, claims refreshed every 60 s, bound to the hand-off's account (SEC-063) |
| Elevation of privilege | Customer-written text runs script in a staff page | Inert rendering, strict CSP, `SameSite=Strict` staff cookie (SEC-066); separate staff host recommended |

Security review: [security-review.md §13](../07-security/security-review.md) (SEC-054..SEC-077).

OWASP ASVS level 2 stays the target (NFR-004); Wave C adds V4 multi-tenant access-control tests and V3 cross-host session tests to the
phase 07 review.

### 13.9 Cost (step 1, estimates)

From [ADR-035](adr/ADR-035-hosting-step-1.md): staging about **US$20–40/month**; production about **US$180–450/month for the EU cell
and the global plane** plus about **US$150–400/month for the Saudi cell** once it is opened. Several items are not verified (Vercel
usage at peak, disk growth, object storage at 2.5 TB, paid e-mail plan, the Saudi provider). This is far above the NFR-011 cap of
US$10/month: the owner decides in CR-020 Q-3. Web search for customers' agents is a separate cost decision (CR-020 Q-4). Customers keep
paying their own AI providers.

### 13.10 v2 readiness update (changes to §10)

| §10 row | Wave C status |
|---|---|
| Customer and organisation accounts, seats | Designed (ADR-023): accounts, members, invitations, seat limits |
| Isolation | Designed (ADR-022): database-enforced with the `msq_app` role; harness on every build |
| One Telegram bot for all customers | Changed: one bot per region (P) so chat ids stay in the region (ADR-012 amendment) |
| KSA residency | Designed (ADR-024): regional cell `sa`; provider chosen by a hosting spike (ADR-035) |
| Scale | Hosting step 1 (ADR-035); Wave E load test measures it |
| Plans, payments, packaging agents | Still open (Wave D); `account_limit` and the catalogue are the hooks |

### 13.11 Risks (Wave C)

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| AR-11 | Saudi hosting not available with the needed services (Supabase has no Middle East region; Vercel has none either) | Saudi region delayed | Hosting spike before slice C2 merges; "coming soon" until ready (Q-2); the cell contract keeps the app portable |
| AR-12 | Monthly cost far above NFR-011 | Budget | Owner decision Q-3; start with Small compute; measure before upgrading |
| AR-13 | A route or job using `msq_system` where it should not | Cross-account read | Lint allow-list of files; review checklist; harness also runs job kinds as two accounts |
| AR-14 | Release migration of account 1 hits unexpected data | Stopped release | Rehearsal on a staging copy; stop-and-list rule (ADR-036) |
| AR-15 | Cross-host session bugs (hand-off, revocation lag) | Sign-in problems or a session living too long | 60 s check with 5-minute grace, pushed revocation, tests of every path in the e2e suite |
| AR-16 | Lawyer refuses EU global plane or the name in the directory | Design change | Only the login record or the name moves; the cell design stays (Q-1, Q-19) |
