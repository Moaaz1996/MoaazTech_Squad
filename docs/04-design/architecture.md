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
| 0.11 | 2026-12-18 | solution-architect | CR-020 revision 3 (**proposed**), owner decisions of 2026-12-18: EU only (ADR-037), customer host and separate admin host with 30-minute idle (ADR-038), e-mail and password sign-up only (ADR-039), plans and trials (ADR-040), web search modes and limits (ADR-041); §13 rewritten |
| 0.11b | 2026-12-18 | solution-architect | CR-020 revision 3b (**proposed**), owner answers of 2026-12-18: staff sign in on the admin host with password + authenticator app code only, one-time set-up link and app enrolment, recovery by the platform owner (ADR-038 §3a, D-R2); RULE-013 for platform search only and the provider-search notice sentence (D-R1); add-ons of type searches or tasks that expire with the plan period (ADR-040 §5a, ADR-041 §3) |
| 0.11c | 2026-12-18 | solution-architect | CR-020 revision 3c (**proposed**), owner answer to Q-10 of 2026-12-18 22:29 UTC: **backup codes for every authenticator-app user** (customers and staff): 10 one-time codes shown once when the app is turned on, usable instead of the app code, new set after re-authentication, alert e-mail on use, staff audit; the platform owner's lost app is recovered with a backup code (ADR-004 amendment, ADR-038 §3a, §13.1, §13.7, §13.8) |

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

**CR-020 (2026-12-17, revised 2026-12-18 by your decisions, proposed, Wave C):** the app becomes a service for many customers. Each
customer **account** (one person, or an organization with members) is stored **in the EU (Frankfurt)**; a second region can be added later.
Customers sign in on the customer address with e-mail, password and a code; you and your sub-admins sign in on a **separate admin
address**, with a separate session. Everyone is signed out after 30 minutes without activity. The database itself makes sure a person can
only read rows of an account they belong to, even if the code forgets a filter. A new account can do nothing until you activate it; it then
gets a **trial plan** whose length and limits you set. Platform staff see numbers and settings, never customer content; only you can open
a customer's knowledge, with a reason, and every such look is recorded. Details in §13.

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
| Regions (CR-020) | ~~Regional cells `eu` and `sa` + a global identity plane in the EU; region fixed at sign-up~~ (ADR-024 superseded, CR-020 rev 3) **EU only at launch**; identity and platform data in their own schemas and role so a region can be added later | [ADR-037](adr/ADR-037-eu-region-only-at-launch.md) |
| Sessions (CR-020) | ~~Global login session + regional session by a one-time hand-off~~ (ADR-025 superseded) Customer host and separate admin host; customer session `__Host-msq_session` and staff session `__Host-msq_staff`, host-only; 30-minute idle for everyone; staff at most 2 hours; `X-Account-Id` | [ADR-038](adr/ADR-038-customer-and-staff-hosts-and-sessions.md) |
| Sign-up (CR-020) | Self sign-up with e-mail, password and an e-mailed code; ~~Google and Microsoft~~ deferred (ADR-026 superseded) | [ADR-039](adr/ADR-039-sign-up-email-and-password-only.md) |
| Plans and trials (CR-020 rev 3) | No account acts without a live subscription; the trial of a new personal account starts by itself (switch, CR-021); an organization is created by its payment (one per person) and every member has a place with an own plan; limits from plan settings | [ADR-040](adr/ADR-040-plans-and-trials.md) |
| Web search modes (CR-020 rev 3) | Per agent: Off / provider search (customer's key) / platform search (Tavily); monthly platform-search limit per plan; add-ons (searches or tasks, expire with the plan period, rev 3b) | [ADR-041](adr/ADR-041-web-search-modes-and-limits.md) |
| Platform staff (CR-020) | Platform owner + sub-admins with a closed permission list; append-only staff audit log | [ADR-027](adr/ADR-027-platform-staff-and-audit.md) |
| Knowledge access (CR-020) | Platform owner only, reason, 15-minute grant, regional definer function, audit first | [ADR-028](adr/ADR-028-platform-owner-knowledge-access.md) |
| Agent catalogue (CR-020) | Global catalogue published to every region; customers choose availability only | [ADR-029](adr/ADR-029-agent-catalogue.md) |
| Knowledge scopes (CR-020) | Private items per member; knowledge shared `private` / `members` / `account` | [ADR-030](adr/ADR-030-knowledge-scopes-and-private-items.md) |
| AI keys (CR-020) | Account key or member's own key, by organization policy; no platform AI keys | [ADR-031](adr/ADR-031-ai-key-resolution.md) |
| Account lifecycle (CR-020) | `read_only` → `active` → `deactivated` / `deleting` (30 days) with one guard | [ADR-032](adr/ADR-032-account-lifecycle.md) |
| Logs page (CR-020) | Closed-column error events per region, grouped in the global plane, search by reference | [ADR-033](adr/ADR-033-error-log-and-logs-page.md) |
| Full admin portal (CR-022) | Shell of the user app on the admin host; dashboard with totals from one permission-aware definer function; the platform's own AI connections in `platform.ai_connection`, unreadable for customer code; agent test without tools and without stored text | [ADR-043](adr/ADR-043-full-admin-portal.md) |
| Agents per plan and expertise (CR-023) | Plan list and number checked by one database function for every channel; expertise knowledge belongs to an agent version, in `platform` tables that customer code reads only through one search function | [ADR-044](adr/ADR-044-agents-per-plan-and-expertise.md) |
| Job fairness (CR-020) | Priority classes and per-account caps in the job claim | [ADR-034](adr/ADR-034-job-fairness.md) |
| Hosting step 1 (CR-020) | Vercel Pro + Supabase Pro in Frankfurt (review at about 12 months); files on Cloudflare R2; DNS and TLS at Cloudflare; ~~Saudi cell chosen by a hosting spike~~ deferred | [ADR-035](adr/ADR-035-hosting-step-1.md) |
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
| `memory.learn` (CR-032) | After a turn: the light model lists facts and preferences in the person's own message; code checks them and writes them for the agents that answered (RULE-165, ADR-046 §2); no alert when it fails | 30 s |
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
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` allowing microphone and sharing the screen (CR-037) for self only, no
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
| KSA residency for enterprise buyers | App is portable (Node + Postgres + S3 API) → Azure Saudi Arabia East (deferred; a later region is added as ADR-037 §5 describes) |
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


## 13. Wave C architecture: accounts, EU region, customer and admin hosts (CR-020, proposed)

> **Status:** design only. It describes what the Wave C slices C1..C7 build after CR-020 is merged; until then §1..§12 describe the
> running system. Requirements: CR-019 (FR-119..FR-144, NFR-027..NFR-039, RULE-100..RULE-130, EC-170..EC-231) as changed by the owner's
> decisions of 2026-12-18 (CR-020 §12: RULE-131..RULE-133, FR-145..FR-147; revision 3b: RULE-134, RULE-135, FR-148, FR-149). Revision 3 (2026-12-18) replaced the two-region design
> (ADR-024, ADR-025 and ADR-026 superseded by ADR-037, ADR-038 and ADR-039).

### 13.1 Plain-language summary (for the owner)

- **Accounts.** A person has one **login** (e-mail and password; every sign-in also needs a code: the e-mailed code always works, the
  authenticator app is optional and, when it is on, the person picks app code or e-mailed code each time; on the admin address staff always use the app code). With it they can have one
  individual account and be a member of organizations. An organization has exactly one owner, admins and members. People join an
  organization only by invitation.
- **One data region: the EU (Frankfurt).** All chats, knowledge, files, keys and backups are stored there. There is no region choice at
  sign-up. A Saudi region can be added by a later change request (it needs Saudi hosting and your lawyer's check) without rebuilding what
  exists.
- **Two addresses.** Customers use the **customer address** (for example `app.<product>.<domain>`); you and your sub-admins use the
  **admin address** (for example `admin.<product>.<domain>`). The two sessions are completely separate: signing in on one never signs you in
  on the other, and the admin session lasts at most 2 hours. Everybody is signed out after **30 minutes** without activity. On the admin
  address you and your sub-admins sign in with your password and the **authenticator app code only** (no e-mailed code); a new sub-admin
  gets a one-time set-up link, chooses a password, confirms once with an e-mailed code and must set up the app before doing anything.
  **Backup codes (your decision of 2026-12-18):** everyone who turns the authenticator app on (customers and staff, you included) gets
  **10 one-time backup codes**, shown once. If the phone is lost, a backup code works instead of the app code (each code once); you can see
  how many are left and make a new set at any time. Each use sends an e-mail, and for staff it is also in the audit log you see. If you lose
  your own phone, you sign in with a backup code and set up the app again yourself.
  **Separate staff logins (your decision of 2026-12-18, 22:44 UTC):** a staff login and a customer login are **two different accounts,
  even with the same e-mail**: different passwords, different authenticator entries, different backup codes and sessions. Resetting or
  changing one never touches the other. Staff logins are kept in our own database (strongly hashed passwords, encrypted app secrets), not
  in a second Supabase project, so this costs nothing extra (ADR-042). Switching the authenticator app on again always shows a **new QR
  code**; the old entry in the app stops working.
- **Plans and trials.** People sign up as users. The personal account of a new person starts its **trial plan** by itself; you can turn this off
  in the admin portal (CR-021). A **team** is created from the dashboard by its
  payment: when the payment is confirmed the team exists and is active, and you approve nothing. One person can create one team. Every member has a **place** with an own plan: tokens, web searches and tasks are never shared, and
  what was used stays with the place when the person changes. You set all lengths and limits in plan settings.
- **Web search per agent.** Off, the AI provider's own search (paid by the customer's AI key) or the platform's search (Tavily, paid by you
  and limited per plan, 300 a month in the pilot). Staff can add **add-ons** (extra searches or extra tasks, with a size and a price) that
  expire at the end of the current plan period. New agents have search on.
- **Isolation in the database.** Every request runs with "this person, in this account" set inside the database; the database rules hide
  every row of other accounts and every private item of other members, **even if the code forgets a filter**. Tests with two accounts
  prove this on every build.
- **Admin portal.** Staff screens show only numbers and settings. A sub-admin's change to an agent is a draft until you approve it. Only you
  can open a customer's knowledge (private and shared items, never chats or files), with a reason; every look is written to an audit log
  that only you see and nobody can change.
  The portal looks and works like the user app and starts with a **dashboard** of the whole platform (CR-022). You can connect your **own AI
  keys** there to test agents before customers get them. Your keys are stored apart, and the customer app cannot read them, so they can
  never pay for a customer's request.
  You decide for each **plan** which agents it has and how many a customer may use; the customer chooses from that list once, and gets more agents only with a bigger plan (CR-023). You
  **train** each agent with files and texts, test it, and publish. Customers get better answers but can never open your training files.
- **Cost.** Vercel Pro and Supabase Pro in Frankfurt, files on Cloudflare R2, domain at Cloudflare: see §13.9.

### 13.2 System context (C4 level 1, Wave C)

```mermaid
flowchart LR
  cust([Customers<br/>individuals and organization members])
  po([Platform owner])
  sub([Sub-admins])
  subgraph MSQ[MoaazTech Squad - EU, Frankfurt]
    appH[Customer host<br/>APP_HOST]
    admH[Admin host<br/>ADMIN_HOST]
  end
  ai[Customers' AI providers<br/>incl. provider web search]
  tg[Telegram bot]
  mail[E-mail provider]
  tav[Tavily<br/>platform search]
  cf[Cloudflare<br/>DNS, TLS, R2 files, Turnstile]
  cust -->|sign up, sign in, use the app| appH
  po -->|own account 1| appH
  po -->|admin portal, plans, knowledge access| admH
  sub -->|admin portal| admH
  appH --> ai
  appH --> tg
  appH --> mail
  admH --> mail
  appH --> tav
  appH --> cf
```

### 13.3 Containers (C4 level 2, Wave C)

```mermaid
flowchart TB
  subgraph V[Vercel Pro - one project, fra1]
    app[Next.js app<br/>host guard: APP_HOST = customer app + API<br/>ADMIN_HOST = admin portal + /admin and /staff API]
    runner[Job runner endpoints]
  end
  subgraph S[Supabase Pro - eu-central-1]
    auth[Supabase Auth<br/>users, password, TOTP; sign-ups off]
    db[(Postgres<br/>account content: msq_app under RLS<br/>staff_view: msq_staff<br/>identity, platform: msq_global<br/>system steps: msq_system)]
    rt[Realtime]
    cron[pg_cron tick 15 s]
  end
  r2[(Cloudflare R2, EU<br/>files)]
  app --> auth
  app --> db
  app --> rt
  app --> r2
  cron --> runner
  runner --> db
```

One deployment and one database serve both hosts. The `identity` and `platform` schemas (logins, sessions, sign-up rows, staff, staff
sessions, staff audit, Logs, catalogue, plans) hold no customer content and are reached only through `msq_global` and narrow definer
functions; that boundary is what allows a second region later (ADR-037 "How a second region can be added").

### 13.4 Database roles and the account context (ADR-022)

| Role | Used by | Can do |
|---|---|---|
| `msq_app` (default, `DATABASE_URL`) | Every customer request and account job | Only rows allowed by RLS for `app.current_account()` and `app.current_user_id()`; no `BYPASSRLS`; the writable check also needs a live subscription (ADR-040) |
| `msq_system` (`SYSTEM_DATABASE_URL`) | Job claim, purges, catalogue publish, maintenance; an allow-list of files enforced by lint (session and Telegram-link look-ups use narrow definer functions, SEC-070) | Cross-account system work (`BYPASSRLS`), never from a customer route |
| `msq_staff` (`STAFF_DATABASE_URL`) | Staff pages on the admin host | Only `staff_view` views and the definer functions (state, limits, subscription, add-ons, knowledge read); no grant on content tables |
| `msq_global` (`GLOBAL_DATABASE_URL`) | Sign-in, sign-up, sessions, staff portal shell | `identity.*`, `platform.*` (staff audit: insert and select only) |
| `msq_realtime` | Browser Realtime token | Only topics allowed by `app.realtime_topic_allowed()` |
| `postgres` | Migrations only | Owner of tables, views and functions |

Customer request path: host guard → session guard (`__Host-msq_session`, idle 30 min) → `X-Account-Id` check → account state and
subscription guard (ADR-032, ADR-040) → `withAccountContext(userId, accountId)` (transaction, `set_config(..., true)`) → queries → commit.
Staff request path: host guard → staff session guard (`__Host-msq_staff`, idle 30 min, 2 h max) → `Sec-Fetch-Site` / `Origin` check →
re-read of `platform.staff` and the permission → audit entry (views first, fail closed) → `msq_staff` query. Sequences:
[api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context) and
[#wave-c-staff-sign-in](api-sequence-diagrams.md#wave-c-staff-sign-in).

### 13.5 Environments (Wave C)

| Environment | Hosts | Database | Data |
|---|---|---|---|
| Local / CI | `app.localhost` and `admin.localhost` (both served by the dev server) | Supabase CLI stack | Synthetic; the two-account harness and the host-separation e2e tests run here |
| Staging | Staging customer host and staging admin host on a **separate staging domain** (never subdomains of the production parent domain, so staging is not same-site with production, SEC-081), one staging Vercel project in the Pro team | One staging Supabase project | Synthetic and the rehearsal copy of account 1 (ADR-036) |
| Production | `APP_HOST`, `ADMIN_HOST` | One production Supabase Pro project (Frankfurt) | Real |

Staging migrations stay manual and owner-approved (CLAUDE.md §6); each slice's migration is applied to staging **before** its PR is
merged, migration first and code after (SEC-025). Vercel preview hosts are refused by the production host guard.

### 13.6 Deployment topology (Wave C step 1)

```mermaid
flowchart LR
  subgraph Browser
    C[Customer tab<br/>cookie __Host-msq_session]
    A[Admin tab<br/>cookie __Host-msq_staff]
  end
  subgraph CF[Cloudflare]
    DNS[DNS + TLS<br/>parent domain, product subdomains]
    R2[(R2 bucket, EU)]
  end
  subgraph Vercel_fra1[Vercel Pro - fra1]
    APP[one project<br/>routes by host]
  end
  subgraph Supabase_FRA[Supabase Pro - eu-central-1]
    DB[(Postgres)]
    AUTH[Auth]
    RT[Realtime]
  end
  C -->|HTTPS APP_HOST| DNS
  A -->|HTTPS ADMIN_HOST| DNS
  DNS --> APP
  APP --> DB
  APP --> AUTH
  APP --> RT
  APP --> R2
  C -->|signed upload / download URL| R2
```

### 13.7 Cross-cutting concerns (changes to §8)

| Concern | Wave C design |
|---|---|
| Authentication | E-mail + password + code for customers (CR-017 rules; e-mailed code always available, app code by choice when the app is on). Customer session on the customer host (`__Host-msq_session`, idle 30 minutes, 12 hours max); staff session on the admin host only (`__Host-msq_staff`, `SameSite=Strict`, idle 30 minutes, 2 hours max) with **password + authenticator app code only** (revision 3b, D-R2): staff onboarding by a one-time set-up link (24 h, P, single use) → new password → e-mailed code for the first set-up only → mandatory app enrolment before any admin action; sub-admin app reset by the platform owner (API-218); **backup codes for every authenticator-app user** (revision 3c, RULE-136): 10 one-time codes shown once when the app is turned on (API-119, API-217), accepted instead of the app code at sign-in and re-authentication on both hosts (never to confirm a new app), stored as keyed HMAC hashes in `identity.mfa_backup_code`, new set after a fresh re-authentication (API-220, API-222; staff only on the admin host), alert e-mail on every use and staff audit for staff logins; the platform owner's lost app is recovered with a backup code and a self-service replacement (migration-role runbook only as last resort); ~~staff logins keep the app on (customer host refuses the switch-off)~~ **revision 3d (ADR-042, RULE-137):** staff are **separate identities** in the `platform` schema (own Argon2id password hash with a keyring pepper, own TOTP secret sealed with the keyring and a replay guard, own backup codes in `platform.staff_backup_code`, own lockout counter keyed by e-mail, own change and reset API-223..API-225 that need the app or a backup code); Supabase Auth and `identity.*` hold customer logins only and the admin host never calls Supabase Auth; turning an app on again always makes a new secret and code set; fresh re-authentication (password + app code) for knowledge access, staff powers and catalogue publishing. No Google / Microsoft (deferred). ADR-038, ADR-039 |
| Authorisation | Role in the account (`owner`, `admin`, `member`) checked in the route and again by RLS write policies; private items by `owner_user_id`; account state **and live subscription** by the guard and the restrictive `account_writable` policy; staff by a closed permission list re-read on every request; plan settings and catalogue publishing platform-owner only. ADR-022, ADR-027, ADR-032, ADR-040 |
| Host separation | Host guard before routing; customer routes `404` on the admin host and the reverse; `__Host-` cookies only (no `Domain=` anywhere, lint and test); admin API needs `Sec-Fetch-Site: same-origin` (when sent) and `Origin = ADMIN_ORIGIN` for writes; no GET changes state; only `__Host-` cookies are read (cookie tossing from other subdomains); staging on its own domain; no other product or user-content host under the parent domain without review; no CORS headers; `frame-ancestors 'none'`. ADR-038 §5, SEC-081 |
| Logging and errors | Every error answer carries a reference `XXXX-XXXX`; tracked errors go to `ops.error_event` (closed columns) and are grouped for the Logs page (same database); Sentry stays content-free. ADR-033 |
| i18n | New screens (sign-up, account menu, members, invitations, plan and search usage, admin portal) in Arabic and English; the definition of "one search" shown with every search counter; dates in the viewer's time zone |
| Caching | No cross-account cache: any server cache key starts with the account id, and with the user id for anything derived from private items or scoped knowledge (SEC-073); `Cache-Control: no-store` on API answers |
| Rate limiting | Existing token bucket per session or IP, per-IP sign-up limit (5/hour, P), invitations per plan (`invitations_per_day`), atomic platform-search counter per account and month; job fairness (ADR-034) |
| Realtime | Topics `thread:<accountId>:<threadId>` and `notifications:<accountId>:<userId>`, checked by `app.realtime_topic_allowed()`; deltas batched 300 ms (P) |
| Secrets | `PLATFORM_OWNER_STAFF_ID`; `TAVILY_API_KEY` (platform search, the only platform-paid external service per use); no platform AI keys (ADR-031); no inter-plane HMAC secrets (deferred) |
| Backups | One EU destination (ADR-018); account content and identity / platform schemas in the same backup |

### 13.8 Threat model for Wave C (STRIDE summary)

| Threat | Example | Control |
|---|---|---|
| Spoofing | Use of another person's invitation link | E-mail must match the invited address (EC-188); token stored as SHA-256; single use, 3 days; `Referrer-Policy: no-referrer` on the page |
| Spoofing | Admin portal opened with a stolen customer session or a customer-host script | Separate host and cookie; staff sign-in only with password + authenticator app code on the admin host (revision 3b); `Sec-Fetch-Site` / `Origin` checks; session at most 2 hours (SEC-055, SEC-066) |
| Spoofing | Knowledge access or new staff powers with a stolen staff cookie | Fresh re-authentication (API-201, password + app code) for API-174, API-181, API-182, API-212, API-218 (SEC-054) |
| Spoofing | Admin portal taken over through a staff member's mailbox (password reset and e-mailed codes) | No e-mailed code for staff sign-in or re-authentication; revision 3d: the staff password reset (API-224, API-225) needs the e-mailed code **and** the staff app code or a staff backup code, and staff cannot switch their app off; the e-mailed code only confirms a first set-up from a one-time link the platform owner sent; re-enrolment only by the platform owner's reset, audited (SEC-086 resolved by owner decision D-R2) |
| Spoofing | A stolen or guessed backup code; the customer host used to make codes that open the admin host | 50-bit random codes, keyed HMAC (useless without the keyring key), constant-time compare, single use by conditional update, RULE-066 lockout and rate limits; alert e-mail on every use, staff audit for staff logins; a new set needs a fresh re-authentication; revision 3d: staff codes are a separate set (`platform.staff_backup_code`, own HMAC purpose label) that the customer host can neither make nor accept |
| Spoofing | Customer credentials (password, app, backup codes, Supabase session) used on the admin host, or a Supabase Auth misconfiguration opening the admin portal | Revision 3d (ADR-042): staff identities are separate; the admin host checks only `platform.staff_credential`, `platform.staff_totp_factor` and `platform.staff_backup_code` and never calls Supabase Auth; a test fails if any admin-host request reaches Supabase Auth |
| Information disclosure | Offline cracking of staff passwords from a database copy | Argon2id (64 MiB, 3 passes) with a keyring-derived pepper; TOTP secrets sealed with envelope encryption; neither is usable without `APP_KEK` (ADR-042 §2, §3) |
| Spoofing | A leaked or forwarded staff set-up link | Single use, 24 hours (P), superseded by a new link, stored as SHA-256, `Referrer-Policy: no-referrer`, path redacted in logs; the e-mailed code is still needed; app enrolment before any action |
| Tampering | Member changing an account-wide setting or another member's item | Role check in route + RLS write policies; `owner_user_id` policies |
| Tampering | Account extends its own trial or raises its limits | Subscription and limit columns writable only by definer functions for staff; `msq_app` has `select` only (SEC-058 pattern) |
| Elevation of privilege | A sub-admin restarts trials or gives permanent free plans, large add-ons or search overrides | Activation starts a subscription only once; internal plans, plans without end, trial restarts, search add-ons above 1,000, task add-ons above 50 (P) and search overrides above the plan are platform owner only; daily summary to the owner (SEC-079) |
| Tampering | Staff changing or deleting audit entries | Append-only table; trigger and one definer retention function; no custom-setting guard (SEC-060) |
| Tampering | One sub-admin changes every customer's agent instructions | Drafts only; the platform owner approves and publishes with re-authentication; e-mails on submit and decision (SEC-065) |
| Repudiation | Platform owner denies opening knowledge | Audit entry with reason written **before** any content is returned; the grant id links every read |
| Information disclosure | Code forgets `account_id` filter | RLS bound to `msq_app` + `withAccountContext()`; two-account harness on every build (NFR-032) |
| Information disclosure | Customer content in identity / platform tables or logs | Closed columns; contract and marker tests (NFR-034); error events have no text column |
| Information disclosure | Sub-admin reads content | `msq_staff` has no grant on content tables; no permission value for knowledge; definer function checks grant, staff session and platform owner |
| Information disclosure | Provider web search sends a query built by the model with private text | The customer's own provider already receives the conversation; provider search is a customer-chosen processor (API-013); RULE-013 checks platform-search queries; for provider search RULE-013 cannot be enforced: accepted by the owner (D-R1 = yes, 2026-12-18) with the RULE-012 notice sentence "When provider search is used, your question may be sent to your AI provider's search service" ([security-review.md §14](../07-security/security-review.md), SEC-078) |
| Denial of service / cost | Platform-search cost runaway; concurrent turns pass the cap; a double release gives searches back twice | Atomic reservation per account and month with a reservation row released once (SEC-083); add-ons expire with the plan period; RULE-015 at most 5 per reply across the tool loop; no searches without a live subscription |
| Denial of service | Sign-up abuse; invitation spam from fresh organizations | Bot check (Turnstile, P), per-IP limits, same answer for existing e-mails; no invitations without a live subscription; trial invitations per day from the plan (SEC-074) |
| Elevation of privilege | Second platform owner by a bug | Unique partial index + trigger that needs the migration role (SEC-060); `PLATFORM_OWNER_STAFF_ID` |
| Elevation of privilege | Staff session calling customer routes or the reverse | Different hosts, cookies and route guards; staff sessions never get an account context on customer tables |
| Elevation of privilege | Removed or reduced staff member keeps power | `platform.staff` re-read on every request; staff sessions revoked when the row changes |
| Elevation of privilege | Customer-written text runs script in a staff page | Separate admin host (customer pages never render there), inert rendering, strict CSP (SEC-066) |
| Elevation of privilege | State-changing tool runs because of web content | RULE-069: no state-changing tool call after a web result in the same turn, in both search modes (ADR-041 §2) |

Security review: [security-review.md §13](../07-security/security-review.md) (SEC-054..SEC-077) and §14, the re-review of revision 3
(SEC-078..SEC-088). OWASP ASVS level 2 stays the target (NFR-004); Wave C adds V4 multi-tenant access-control tests and V3 host-separation tests.

### 13.9 Cost (step 1, estimates)

From [ADR-035](adr/ADR-035-hosting-step-1.md) (amendment of 2026-12-18): staging about **US$10–30/month**; production about
**US$180–400/month** (Vercel Pro and usage, Supabase Pro and compute, Realtime above quota, Cloudflare R2 about US$37 at 2.5 TB), **plus
platform web search** (Tavily; at the pilot cap at most about US$1.50–2.40 per account per month, ADR-041 §5). Not verified: Vercel usage
at peak, disk growth, the paid e-mail plan. This is above the NFR-011 cap of US$10/month (CR-020 Q-3: plans decided, budget figure still
for the owner, §12.5). Customers pay their own AI providers, including provider web search. Separate staff identities (revision 3d,
ADR-042) add **US$0**: they live in the existing database; a second Supabase project for staff was rejected (about US$10/month more).

### 13.10 v2 readiness update (changes to §10)

| §10 row | Wave C status |
|---|---|
| Customer and organisation accounts, seats | Designed (ADR-023): accounts, members, invitations, seat limits from plans |
| Isolation | Designed (ADR-022): database-enforced with the `msq_app` role; harness on every build |
| Plans | Designed for Wave C without payments (ADR-040); Wave D adds prices and payments to the subscription row |
| One Telegram bot for all customers | Unchanged: one bot (one region) |
| KSA residency | **Deferred** (ADR-037): EU only at launch; a later CR adds a cell (design kept in ADR-024 / ADR-025) |
| Scale | Hosting step 1 (ADR-035); Wave E load test measures it; hosting review at about 12 months |

### 13.11 Risks (Wave C)

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| AR-11 | ~~Saudi hosting not available~~ Saudi customers want data in Saudi Arabia before the later region CR | Lost or delayed Saudi customers | Sign-up states "stored in the EU"; region-ready design (ADR-037); lawyer's view (R-26) |
| AR-12 | Monthly cost above NFR-011, plus platform-search cost | Budget | Plans decided; per-account search cap and add-ons; start with Small compute; measure before upgrading |
| AR-13 | A route or job using `msq_system` where it should not | Cross-account read | Lint allow-list of files; review checklist; harness runs job kinds as two accounts |
| AR-14 | Release migration of account 1 hits unexpected data | Stopped release | Rehearsal on a staging copy; stop-and-list rule (ADR-036) |
| AR-15 | Host guard or cookie misconfiguration lets a session reach the other host | Staff power from the customer side | `__Host-` cookies only, host guard before routing, e2e tests for both directions, phase 07 check |
| AR-16 | Lawyer questions storing Saudi customers' data in the EU, or the knowledge-access sentence | Design or terms change | Region-ready design; general sentence in the terms (OQ-29); legal review before paying customers |
| AR-17 | Provider web search changes behaviour or price; support list out of date | Wrong mode or unexpected customer cost | Support flags refreshed with the model list; `auto` falls back to platform search; customers see which mode applies |
| AR-18 | Our own staff password-hash, TOTP and lockout code has a flaw (CR-020 rev 3d, ADR-042) | Admin portal takeover | Node built-ins only (Argon2id or scrypt, HMAC), RFC 6238 / RFC 9106 test vectors, replay and timing tests (TC-497), phase 07 review of slice C3 (security-review §14.6 note) |
