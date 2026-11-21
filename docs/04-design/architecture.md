# Architecture — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options: owner accepted all recommendations on 2026-11-21 ([tech-options.md §0.1](tech-options.md#01-owner-decisions-2026-11-21)); ADRs accepted |

## 0. Plain-language summary (for the owner)

MoaazTech Squad is **one web application** (screens and server code together) hosted on Vercel. When you send a message,
the server stores it, works out which agents you mentioned, and starts one small background step per agent reply. Each
step builds a short, focused prompt (your agent's instructions, a few relevant Knowledge Base items, the last messages,
and any document parts that matter). It sends the prompt to **your own AI provider** and streams the answer back to your
screen as it is written. Everything is kept in a database (Supabase) in Frankfurt; files and meeting audio are kept in
Cloudflare R2. A built-in clock in the database "ticks" every 15 seconds so reminders, the daily report and tracking tasks
run on time even when you are not using the app. Telegram and email are "channels" plugged into one common notification
service, so WhatsApp and Teams can be added in v2 without changing the agents. Keys are encrypted twice, logs never
contain your content, and you can export or delete everything.

## 1. Summary of decisions

| Concern | Choice | ADR |
|---|---|---|
| Frontend | Next.js (React, App Router) + TypeScript + Tailwind CSS + next-intl, accessible Radix-based components | [ADR-001](adr/ADR-001-frontend.md) |
| Backend / API | Next.js Route Handlers, modular monolith, REST `/api/v1`, Zod, OpenAPI contract | [ADR-002](adr/ADR-002-backend-api.md) |
| Database & KB search | Supabase Postgres (Free, Frankfurt); full-text (Arabic + English) + trigram; optional pgvector | [ADR-003](adr/ADR-003-database-and-kb-search.md) |
| Auth | Supabase Auth, password + TOTP, sign-up disabled, own lockout/idle/re-auth logic | [ADR-004](adr/ADR-004-auth.md) |
| Hosting | Vercel Hobby (`fra1`) + Supabase Free (`eu-central-1`); Azure Saudi Arabia East = v2/residency path | [ADR-005](adr/ADR-005-hosting.md) |
| File storage | Cloudflare R2 (EU jurisdiction), signed direct uploads | [ADR-006](adr/ADR-006-file-storage.md) |
| Background jobs / scheduler | Postgres `job` table + `pg_cron` tick every 15 s → job runner endpoints | [ADR-007](adr/ADR-007-jobs-and-scheduler.md) |
| Speech-to-text | Owner's speech connection (Groq Whisper suggested), 5-minute chunks | [ADR-008](adr/ADR-008-speech-to-text.md) |
| Web search | Tavily, Brave fallback, platform-built ≤ 200-char queries | [ADR-009](adr/ADR-009-web-search.md) |
| AI access | In-app `ModelGateway` on the AI SDK library; BYO keys + OpenRouter PKCE; backup connection; budgets | [ADR-010](adr/ADR-010-ai-gateway.md) |
| Notifications: email | Resend | [ADR-011](adr/ADR-011-email.md) |
| Notifications: Telegram | Bot API webhook (grammY) | [ADR-012](adr/ADR-012-telegram.md) |
| Notifications: SMS / push | Not in v1 | — |
| Payments | Not in v1 (v2: web only, BR-033) | [ADR-016](adr/ADR-016-tenancy-ready-data-model.md) (v2 notes) |
| Observability | Content-free logs, Sentry (EU), in-app ops views, uptime check | [ADR-013](adr/ADR-013-observability.md) |
| Secrets & encryption | Envelope encryption (AES-256-GCM), KEK in environment secrets | [ADR-014](adr/ADR-014-secrets-and-encryption.md) |
| Channel layer | `ChannelAdapter` interface + `NotificationService` + `ConversationService` | [ADR-015](adr/ADR-015-channel-layer.md) |
| Tenancy | `account_id` on every row + RLS | [ADR-016](adr/ADR-016-tenancy-ready-data-model.md) |
| Live replies | Supabase Realtime Broadcast from background turns | [ADR-017](adr/ADR-017-realtime-streaming.md) |
| Backups | Nightly encrypted `pg_dump` to R2 (GitHub Actions, phase 09) | [ADR-018](adr/ADR-018-backups.md) |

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
    db[(Postgres<br/>RLS, FTS, pgvector)]
    auth[Supabase Auth<br/>password + TOTP]
    rt[Realtime Broadcast]
    cron[pg_cron + pg_net<br/>tick every 15 s]
  end

  r2[(Cloudflare R2, EU<br/>documents, audio, exports, backups)]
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
| `auth` | Sign-in, TOTP, lockout, idle timeout, re-auth, activity log | `user_session`, `login_attempt`, `activity_log` | API-002..008, API-105 |
| `settings` | Language, zone, report, retention, budget, preferences, processor list | `owner_settings`, `notification_preference` | API-009..013 |
| `ai` (ModelGateway) | Connections, PKCE, key tests, model lists, calls, retries, fallback, metering, budget, price table | `ai_connection`, `secure.secret`, `ai_usage`, `budget_alert` | API-014..025 |
| `agents` | Agent config, aliases, instruction versions, safety baselines | `agent`, `agent_alias`, `agent_instruction_version` | API-026..033 |
| `chat` (ConversationService) | Threads, mention parsing, routing, confirmation, turns, discuss rounds, streaming, stop, queue, summaries, auto-titles | `thread`, `message`, `chat_turn`, `message_citation` | API-034..044 |
| `retrieval` | KB/document search (FTS + trigram + optional vectors), context budget | `kb_item`, `document_chunk` | (internal) |
| `web` | `web_search` tool, query guard (RULE-013), untrusted wrapping, citations | `message_citation` | (internal) |
| `documents` | Upload slots, checks, extraction (PDF, DOCX, XLSX, PPTX, TXT/MD/CSV; images only when a vision-capable model is connected, else "no text" (RULE-073, CR-003)), dedupe | `document`, `document_chunk` | API-046..050 |
| `kb` | KB CRUD, duplicate/conflict checks, proposals, decisions, expiry | `kb_item`, `kb_item_agent`, `proposal` | API-051..059 |
| `training` | Ratings, corrections → proposals | `answer_rating`, `proposal` | API-045, API-058 |
| `reports` | Daily report build (0 AI calls on quiet days), proposals, delivery | `daily_report` | API-060..062 |
| `scheduler` | Tracking tasks, runs, retries, only-new items, DST/zone math | `scheduled_task`, `task_run`, `reported_item`, `job` | API-063..067, API-108/109 |
| `coordinator` | Reminders, parse, snooze, tasks, agenda, notes | `reminder`, `task`, `note` | API-068..082 |
| `meetings` | Consent, chunk uploads, transcription, assembly, summary, MoM, tasks from MoM, audio expiry | `meeting`, `meeting_chunk`, `mom` | API-083..092 |
| `speech` | Voice transcription via speech connection | — | API-093 |
| `notifications` (NotificationService) | Notification centre, deliveries, retries, fallback | `notification`, `notification_delivery` | API-094..096 |
| `channels` | Telegram adapter, email adapter, linking, inbound commands | `channel_link`, `link_code`, `unlinked_contact`, `inbound_event` | API-097..101 |
| `privacy` | Transfer notices, export, delete everything, Trash | `data_transfer_ack`, `export_job`, `deletion_request` | API-022/023, API-102..107 |
| `usage` | Dashboard aggregates | `ai_usage`, counts | API-024/025 |

## 4. Environments

| Env | Purpose | URL | Data | Deploy trigger |
|---|---|---|---|---|
| dev | Local development and tests | `localhost:3000`; database tests run on PGlite (in-process Postgres 17) with a test-only Supabase shim, and the Supabase CLI stack (Docker) is optional locally and used in a later CI job for `pg_cron`, Realtime and Auth (CR-004); local S3 emulator (MinIO) | Seed data only (8 agents, fake owner) | — |
| staging | Owner UAT (phase 08), integration with real providers | Vercel preview/staging domain (e.g. `msq-staging.vercel.app`, set in phase 09) | Separate Supabase free project, separate R2 bucket, **separate Telegram bot**, owner's test AI key; synthetic data only, no confidential documents | Merge to `main` (preview per PR) |
| production | Live owner use | Owner domain (TQ-4) or `msq.vercel.app` | Real data | Owner-only manual workflow, version typed twice, refuses unless gates 01–08 are on `main` (CLAUDE.md §2.8) |

Secrets per environment live in Vercel environment variables (and GitHub environment secrets for workflows), never in the repo.

## 5. Deployment topology

```mermaid
flowchart LR
  subgraph EU["EU (Frankfurt)"]
    v[Vercel functions fra1<br/>+ global CDN for static files]
    s[(Supabase eu-central-1<br/>Postgres, Auth, Realtime, cron)]
    r[(R2 EU jurisdiction)]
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

1. **Chat turn:** `POST /messages` → validate → parse mentions → route (RULE-001..006) → store message + `chat_turn` →
   `202` → `after()` starts step 1 → `ModelGateway.stream()` with assembled context → Realtime deltas → final message
   with citations and disclaimers → next agent / next round as new job steps → consolidated answer (RULE-004).
2. **Scheduler:** `pg_cron` every 15 s → `POST /internal/jobs/tick` (HMAC) → claim due jobs `FOR UPDATE SKIP LOCKED` →
   `POST /internal/jobs/{id}/run` per job → handler → success/retry/dead.
3. **Notification:** domain event → `NotificationService.notify` → `notification` (in-app) + deliveries → `deliver` jobs
   → adapter → retries (RULE-044) → fallback.
4. **Inbound Telegram:** webhook → verify → dedupe → enqueue → `ConversationService.handleInbound` (link check,
   commands, routing, expert switch) → reply via adapter.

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
    tele[TelegramAdapter<br/>grammY, 4,096 chars, 1 msg/s/chat]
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
  Idle timeout 60 min, lockout 5/15 min with email, recovery codes, re-auth for sensitive actions ([ADR-004](adr/ADR-004-auth.md)).
- **Agents are system actors, not users:** they act only inside a turn or job, through a tool whitelist: `web_search`,
  `kb_search` (scope-filtered), `propose_kb_item`, `propose_task`, `propose_reminder`, `propose_scheduled_task`. All
  `propose_*` tools create proposals/confirmation cards; **nothing changes until the owner confirms** (RULE-016, RULE-069).
  Turns that contain untrusted content (web, documents) can still propose; proposals are always owner-confirmed.
- Unlinked channel users: no processing; one generic reply per 24 h (RULE-042).
- v2: roles `admin`/`member` and organisation memberships; permission checks are already centralised in a `can(user, action, resource)` helper.

### 8.2 Validation and error format
- Zod schemas at every boundary (HTTP, webhooks, job payloads, AI tool arguments). Business rules in the domain layer.
- RFC 9457 problem+json with stable `code` and `rule` ([api-documentation.md §2](api-documentation.md#2-error-codes)).
- Runtime problems during turns/jobs are shown as **system messages or notifications with codes** (e.g. `AI_OUT_OF_CREDIT`), never stack traces.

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
- Fonts: a font with good Arabic and Latin coverage (e.g. IBM Plex Sans Arabic / Noto Sans Arabic), self-hosted.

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
- In-memory per-instance caches: agent definitions (invalidated on update), provider model lists (1 h), processor list.
- Static assets: immutable CDN caching.

### 8.8 Rate limiting and abuse
- Postgres token buckets per session/IP-hash (limits in [api-documentation.md §1](api-documentation.md#1-conventions)).
- Outbound: Telegram ≤ 1 msg/s per chat, ≤ 25 msg/s global, honour `retry_after`; search ≤ 5 lookups/reply (RULE-015); AI retries bounded (RULE-052).
- Vercel's platform firewall/DDoS protection in front of everything; webhook endpoints verify signatures before parsing.

### 8.9 Secrets
- Platform secrets in Vercel/GitHub environment secrets (names in [project-structure.md §7](project-structure.md#7-environment-variables-names-only)).
- Owner secrets (AI keys, OpenRouter key, Telegram chat ids) in `secure.secret` with envelope encryption ([ADR-014](adr/ADR-014-secrets-and-encryption.md)).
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

## 9. Security architecture

**Trust boundaries:** (1) browser ↔ app (TLS, cookie session, CSRF header, CSP); (2) app ↔ database (service role only on
the server; RLS as a second wall); (3) app ↔ external processors (owner keys, minimised data, transfer notice);
(4) inbound webhooks (signature/secret verification first); (5) scheduler → app (HMAC + timestamp); (6) browser ↔ R2 (short-lived signed URLs bound to one key).

**Controls:**
- **OWASP ASVS level 2** target (NFR-004), verified in phase 07: V2 authentication (MFA, lockout), V3 sessions (HttpOnly,
  idle timeout, revoke), V4 access control (account scoping + RLS), V5 validation (Zod), V6 cryptography (AES-256-GCM,
  TLS 1.2+), V7 logging without sensitive data, V8 data protection (no-store), V12 files (type/size checks, no inline
  serving), V13 API (problem+json, rate limits), V14 configuration (security headers).
- Security headers: strict CSP (self + Supabase Realtime + R2 + Sentry origins), HSTS, `X-Content-Type-Options`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` allowing microphone for self only.
- Encryption: in transit TLS everywhere; at rest by providers (Postgres disk, R2 SSE) + envelope encryption for secrets +
  `age` for backups.
- Privacy (NFR-007): processor list in settings (API-013); transfer notice per provider (RULE-012); no-training settings
  (RULE-061); export (RULE-063); delete everything (RULE-062); PDPL breach-notice readiness (72 h to SDAIA, Research §10): Sentry/uptime alerts + activity log support detection.
- Supply chain: lockfile committed, `npm audit` + gitleaks in CI (existing workflows), CodeQL `javascript-typescript` to be added in phase 05.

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
| Cloudflare R2 (≤ 10 GB) | US$0 | US$0 |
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
| AR-3 | 300 s function limit for long steps (large document extraction, 3-hour file split) | Failed jobs | Chunked steps; phase 05 spike on ffmpeg split; fallback browser-side splitting |
| AR-4 | EU hosting vs KSA data residency | Compliance perception; v2 enterprise | Transfer notice, minimisation, encryption; Azure Saudi Arabia East migration path |
| AR-5 | Telegram terms check done but partly verified | Expert access may be disallowed later | Owner decision: experts ON in v1, turned on in settings after reading the terms; RULE-043 switch can turn them off at once. Phase 05: privacy policy page + no-AI-training safeguards |
| AR-6 | Gulf Arabic transcription accuracy (NFR-018) | Voice feature quality | Swap speech provider; measure in phase 08 |
| AR-7 | Token use above NFR-012 in discussions | Owner AI cost | Earlier replies summarised for later rounds; cap check; dashboard per agent |
| AR-8 | Single developer-agent knowledge of Supabase specifics | Delays | Use Supabase CLI migrations and official docs (Context7) |
| AQ-1 | CodeQL language list must add `javascript-typescript` when code exists (phase 05) | — | Noted for phase 05; workflows unchanged now |
