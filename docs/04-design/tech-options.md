# Technical Options — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted: the owner accepted all recommendations on 2026-11-21 (see §0.1) |
| 0.3 | 2026-11-27 | solution-architect | CR-005 note: ADR amendments from phase 05 listed in §0.2; the option comparison below is kept as written |
| 0.4 | 2026-12-17 | solution-architect (CR-020) | §8 Wave C options (proposed): tenant isolation, regions and global login, social sign-in, hosting step 1, Saudi hosting, bot check; owner questions CR-020 Q-1..Q-5 |

> Inputs: [Idea Brief v0.5](../01-idea/idea-brief.md), [BRD](../03-analysis/BRD.md), [PRD](../03-analysis/PRD.md)
> (NFR-001..NFR-020), [use cases](../03-analysis/use-cases.md), [Market Research §8–§10](../02-research/market-research.md).
> Every recommendation here has an ADR in [`adr/`](adr/) marked **Accepted (owner, 2026-11-21)**.

## 0. Plain-language summary (for the owner)

**What we recommend:** build MoaazTech Squad as **one TypeScript web application** (Next.js) that runs on **Vercel's free
plan**. It keeps its data in **Supabase's free plan** (a managed PostgreSQL database with sign-in, two-factor codes,
live updates and a built-in scheduler), and stores files and meeting audio in **Cloudflare R2** (10 GB free).
AI answers, speech-to-text and embeddings always use **your own keys** (Claude, GPT, Gemini, OpenRouter, Groq …), through a small
"AI gateway" inside the app. That gateway picks the right model, switches to your backup connection when the first
one fails, counts tokens and enforces your budget. Web lookups use **Tavily** (1,000 free searches a month) with **Brave** as a
fallback. Emails go through **Resend** (100 a day free). Telegram is a **webhook bot**. Errors go to **Sentry** with no message content.

**What it costs:** about **US$0–2 per month** for the platform. The only near-certain cost is an optional custom domain (about
US$10–15 a year); everything else fits in free tiers at your v1 usage. Your own AI and speech-to-text usage is paid to your
providers (a 3-hour meeting costs roughly US$0.12–0.35 to transcribe with Groq). The owner set the cap at **US$10/month for the platform**
(NFR-011). The cap **excludes the owner's own AI and speech-to-text usage**. An alert fires if a free tier is about to be exceeded.

**Main trade-offs you are accepting:**
1. **Data is hosted in the EU (Frankfurt), not in Saudi Arabia.** Supabase has no Middle East region. Your AI provider
   processes prompts outside KSA anyway, so a KSA host would not remove the PDPL cross-border transfer in v1. We keep the
   transfer notice (RULE-012), minimise what we send, and encrypt everything. If KSA residency becomes a must (for example
   for v2 enterprise buyers), Azure's new Saudi Arabia East region is the planned migration path (option C below).
2. **Free plans have limits**: the Supabase free project pauses after 7 days with no activity, keeps no managed backups and
   has a 500 MB database quota; Vercel's free plan is for personal, non-commercial use. All of these are fine for v1 (personal
   use, daily activity, nightly backups we run ourselves). **v2 (selling) will need paid plans**, at about US$45/month to start.
3. **Telegram messages pass through Telegram's servers** (ordinary bot chats are not end-to-end encrypted). For very
   confidential documents, use the web app.

**Telegram terms check (NFR-019, RULE-043):** we found **no rule that bans AI assistant bots** on Telegram. The bot must
publish a privacy policy, and must not use Telegram data to train AI models. Neither is a problem for us. We could not open
Telegram's terms page directly from this session, so this is **partly verified** (from search-indexed copies of the official
pages). **Owner decision:** expert agents are ON on Telegram in v1. You switch them on in settings after reading the terms page (RULE-043 keeps the switch, §4.12).

### 0.1 Owner decisions (2026-11-21)

The owner reviewed this document and the phase 04 PR on 2026-11-21 and decided:

| # | Decision | Outcome |
|---|---|---|
| 1 | All 15 "Decisions needed" | **Accepted as recommended**: Vercel + Supabase + R2; Next.js with route handlers as the backend; Supabase Postgres with full-text KB search (embeddings optional, off by default); Supabase Auth + TOTP; R2 storage; Postgres jobs + `pg_cron`; Groq speech-to-text with the owner's own key; Tavily search with Brave fallback; in-app AI gateway on the AI SDK library; Resend email; grammY webhook bot for Telegram; Sentry + in-app operations views. All ADRs (ADR-001..ADR-018) are **Accepted (owner, 2026-11-21)** |
| 2 | Region | **EU (Frankfurt) for v1.** Azure Saudi Arabia East is the v2 path, or earlier if KSA data residency becomes a requirement |
| 3 | Telegram expert agents | **ON in v1.** The phase 04 terms check is **done** (partly verified: telegram.org could not be opened directly, so findings come from search-indexed copies of the official pages, §4.12). No ban on AI assistant bots was found. RULE-043 keeps the on/off switch: the owner turns expert access on in settings after reading the terms. Phase 05 tasks: (a) publish a privacy policy page for the bot and app (Telegram requirement + PDPL transparency), linked from the bot's description; (b) make sure no Telegram data is used to train or develop AI models: provider no-training settings (RULE-061) and no training/fine-tuning features |
| 4 | Platform cost cap (NFR-011) | **US$10/month for the platform** (hosting, database, storage, email, search, monitoring, domain). The cap **excludes the owner's own AI and speech-to-text usage**, which the owner pays to their providers and tracks with the cost meter (FR-056) |
| 5 | Change requests | The three suggestions from this phase are approved as **CR-003**, handled in a separate PR that edits the phase 03 documents: meeting-audio upload limit **300 MB**; retention **365 days** (activity log), **90 days** (decided proposals), **90 days** (notification history); text from PNG/JPG images extracted **only when a vision-capable model is connected**, otherwise reported as "no text". Phase 04 uses these values with a reference to CR-003. **CR-003 is merged to main (cfb3d4e) and integrated here: RULE-071, RULE-072, RULE-073, EC-061..EC-063** |

### 0.2 Changes during phase 05 (CR-005, 2026-11-27)

The comparison below is the phase 04 record and is not rewritten. Phase 05 changed some details of the chosen options; each
change is a dated "Amendment (CR-005)" section in its ADR, and every ADR stays **Accepted**:
- **Telegram** (ADR-012): a small Bot API client of our own instead of the grammY library (owner decision 2026-11-27).
- **Meeting file splitting** (ADR-008): `mediabunny` in TypeScript instead of a bundled ffmpeg binary (owner decision 2026-11-23).
- **E-mail** (ADR-011): the daily report e-mail carries the title and a link, not the report (owner decision 2026-11-26).
- Details as built in ADR-003, ADR-004, ADR-006, ADR-007, ADR-009, ADR-010, ADR-015 and ADR-017.

The cost estimate (§5) is unchanged: no paid service was added.

## 1. How options were compared

| Criterion | What it means here | Main sources |
|---|---|---|
| Fit to NFRs | Performance (NFR-001/002), availability 99 % (NFR-003), ASVS L2 (NFR-004), secrets (NFR-005), privacy (NFR-007/008), capacity (NFR-013), backups (NFR-014), extensibility (NFR-016) | PRD §6 |
| Cost | Platform cost at v1 scale, excluding the owner's AI usage; target ≤ US$10/month (NFR-011) | §5 |
| Simplicity for a solo owner | Number of vendors, accounts, servers to patch, things that can break at night | — |
| Time to market | How fast phase 05 can deliver with well-documented, popular tools | — |
| Lock-in | Effort to move away later (standard Postgres, S3 API, plain HTTP are portable) | — |
| KSA / PDPL | Data location, cross-border transfer, encryption, deletion, processor list (RULE-012, RULE-061..064) | Research §10 |
| v2 readiness | Multi-tenant accounts, organisations, subscriptions, packaging, more channels without a rewrite | Brief §6, BR-030..BR-040 |

Ratings: ●●● good · ●● acceptable · ● weak.

**Expected v1 load (BRD AS-5, NFR-013):** 1 user; about 20–30 chat messages a day; ≤ 20 tracking tasks a day; 1 daily report; a few reminders;
a few meetings a month; ≤ 10,000 KB items; ≤ 5 GB of documents and audio.

## 2. Key constraints that shaped the options

| Constraint | Consequence |
|---|---|
| Reminders must arrive ≤ 60 s after due time (NFR-002) | We need a scheduler that ticks at least every minute. **Vercel's free plan only allows daily cron jobs, ±59 min** [V1], so the scheduler must live elsewhere (Supabase `pg_cron` supports schedules down to seconds [S1]). |
| Multi-agent discussion can take minutes (4 agents × 3 rounds) | No single request may run that long on serverless (**Vercel free: 300 s maximum per function** [V2]). Each agent turn therefore runs as its own background step, and the answer streams to the browser over a live channel. |
| Meetings up to 3 h (RULE-034), uploads up to 25 MB (RULE-011) | Audio is recorded in **5-minute chunks** that upload as they are made (this also keeps everything captured if the browser closes) and are transcribed chunk by chunk. Files go **straight from the browser to object storage**, not through the app (functions have small request-body limits). |
| 5 GB of files (NFR-013) | Supabase free storage is too small (1 GB, 50 MB per file [S3]); Cloudflare R2 gives 10 GB free with no download fees [R1]. |
| BYO-AI (BR-015, NFR-016) | The platform never pays for AI. All model, speech and embedding calls go through the owner's connections; adding a provider is configuration. |
| Strict privacy (BR-018) | Keys use application-level envelope encryption ([ADR-014](adr/ADR-014-secrets-and-encryption.md)); content-free logs; search queries ≤ 200 chars (RULE-013); KB search works **without** sending KB text to anyone by default. |
| v2 without rewrite | Every table carries `account_id` with row-level security from day one ([ADR-016](adr/ADR-016-tenancy-ready-data-model.md)); channels sit behind one adapter interface ([ADR-015](adr/ADR-015-channel-layer.md)). |

## 3. Overall stack options (the big choice)

| | **A. Vercel + Supabase (+ R2)** — recommended | **B. One small virtual server** (Docker Compose) | **C. Microsoft Azure** (Saudi Arabia East) |
|---|---|---|---|
| What it is | Managed serverless web app + managed Postgres with auth, realtime, cron | Next.js app + worker + Postgres + MinIO on one VM (e.g. a ~€5/month European VM or Oracle Cloud's free tier in Jeddah/Riyadh) | Azure Container Apps or App Service + Azure Database for PostgreSQL + Blob Storage + Azure Functions timers |
| Platform cost v1 | **US$0–2/month** | ~US$5–7/month (paid VM), or US$0 on Oracle's free tier (capacity not guaranteed; unverified) | ~US$25–60/month (Postgres flexible server alone is ~US$13–25+/month; **estimate, not verified in this session**) |
| Fit to NFRs | ●●● (99 % availability via managed services; the free-tier pause is the main risk) | ●● (one machine = single point of failure; we own patching, TLS, backups) | ●●● |
| Simplicity for a solo owner | ●●● nothing to patch | ● owner (or agents) must maintain an OS | ●● many services, portal-heavy |
| Time to market | ●●● best-documented path for Next.js; auth, MFA, realtime, cron built in | ●● | ●● |
| KSA / PDPL residency | ● EU (Frankfurt). No Supabase Middle East region found [S5] | ●●● if hosted in Jeddah/Riyadh | ●●● **Saudi Arabia East** announced for Nov 2026 [A1] (GA not confirmed today) |
| Lock-in | ●● standard Postgres + S3 API + Next.js; Supabase Auth/Realtime are the sticky parts | ●●● | ●● |
| v2 path | Vercel Pro + Supabase Pro (~US$45/month); no rewrite | Bigger VM; manual scaling | Scales well; best for enterprise/KSA buyers |

**Recommendation: A.** It is the only option that meets the cost target with no servers to maintain, and its parts are portable
(Postgres, S3 API, HTTP). The application code is written so it can also run as a normal Node.js server (option B or C)
without changes (no Vercel-only APIs in the domain code). That gives a cheap way out if KSA residency or free-tier limits
force a move.

## 4. Decision by decision

### 4.1 Frontend — [ADR-001](adr/ADR-001-frontend.md)
| | **Next.js (React, App Router) + Tailwind CSS + next-intl** | SvelteKit | React SPA (Vite) + separate API |
|---|---|---|---|
| Responsive, 360 px, PWA-ready (FR-068, NFR-015) | ●●● | ●●● | ●●● |
| RTL/LTR + Arabic/English (FR-057, NFR-010) | ●●● Tailwind logical properties (`ms-`, `pe-`), `dir` per locale; next-intl ICU messages | ●● fewer i18n libraries | ●●● |
| Accessibility (NFR-009) | ●●● mature accessible component libraries (Radix-based) | ●● | ●●● |
| Ecosystem / AI coding agents' familiarity | ●●● largest | ●● | ●●● |
| Lock-in | ●● (runs on Vercel or any Node host) | ●●● | ●●● |
| One codebase with the API | ●●● | ●●● | ● two deployables |

**Recommend Next.js + TypeScript + Tailwind + next-intl**, with shadcn/ui-style Radix components (accessible, RTL-aware).

### 4.2 Backend / API — [ADR-002](adr/ADR-002-backend-api.md)
| | **Next.js Route Handlers (modular monolith, REST `/api/v1`)** | Separate Node service (Fastify/NestJS) on a container | Supabase Edge Functions + auto-generated PostgREST API |
|---|---|---|---|
| Cost | ●●● same free deployment | ● needs an always-on host | ●●● |
| Long work (multi-agent, transcription) | ●● via background job steps (≤ 300 s each) | ●●● | ●● (Edge Function limits) |
| Business rules in one place (routing, budgets, first-decision-wins) | ●●● TypeScript domain layer shared by web, jobs and Telegram | ●●● | ● spread across SQL policies and Deno functions |
| Testability | ●●● | ●●● | ●● |
| Contract-first OpenAPI | ●●● Zod schemas checked against `openapi.yaml` | ●●● | ● |

**Recommend Next.js Route Handlers** organised as modules (`chat`, `kb`, `scheduler` …), Zod validation, and the
OpenAPI file in this folder as the contract. Database access is server-side only (no direct browser access to tables).

### 4.3 Database and Knowledge Base search — [ADR-003](adr/ADR-003-database-and-kb-search.md)
| | **Supabase Postgres (Free)** | Neon Postgres (Free) | Azure Database for PostgreSQL |
|---|---|---|---|
| Cost v1 | ●●● US$0 (500 MB DB quota, 2 projects, pauses after 7 days idle [S4]) | ●●● US$0 | ● ~US$13–25+/month (unverified) |
| Extras we need: pgvector, full-text, trigram, cron, HTTP calls, queues, realtime | ●●● all in one (`pg_cron`, `pg_net`, `pgmq`, Realtime) | ●● Postgres + pgvector; no cron/realtime/auth | ●● pgvector + pg_cron; no realtime/auth |
| Region | ● EU/Asia/US, no Middle East | ● | ●●● Saudi Arabia East (planned) |
| Backups | ● none managed on Free (we run nightly encrypted dumps, [ADR-018](adr/ADR-018-backups.md)) | ●● point-in-time restore window | ●●● |

**KB search sub-decision (FR-021, NFR-012):**
| | **Hybrid: Postgres full-text (Arabic + English) + trigram by default, optional vector embeddings** | Vector-only (embeddings for every item) | External vector DB |
|---|---|---|---|
| Works with any AI provider (Anthropic has no embeddings API) | ●●● | ● needs an embeddings-capable key | ● |
| Privacy (KB text not sent anywhere just to index it) | ●●● by default | ● every item sent to the embedding provider | ● extra processor |
| Quality on 10,000 items | ●● good for keywords; semantic boost when embeddings are on | ●●● semantic | ●●● |
| Cost | ●●● US$0 | ●● owner's tokens | ● |

**Recommend Supabase Postgres** with the hybrid KB search. Embeddings (pgvector) are switched on only if the owner adds an
embeddings-capable connection (OpenAI, Gemini, OpenRouter …) and accepts the transfer notice for it.

### 4.4 Authentication — [ADR-004](adr/ADR-004-auth.md)
| | **Supabase Auth (email + password + TOTP) behind our own sign-in endpoint** | Auth.js + own tables + TOTP library | Hosted identity (Clerk / Auth0 / Entra) |
|---|---|---|---|
| Second factor (RULE-065) | ●●● TOTP built in | ●● we build it | ●●● |
| Lockout 5 / 15 min + email (RULE-066), 60-min idle timeout (RULE-065) | ●● we add both in our endpoint (simple tables) | ●● | ●● configurable on paid tiers |
| No sign-up page (BR-020) | ●●● sign-ups disabled; owner created by a seed script | ●●● | ●●● |
| v2 (customers, organisations, SSO later) | ●●● | ●● | ●●● but costs per user |
| Extra processor | ●●● none (same as DB) | ●●● | ● another processor abroad |

**Recommend Supabase Auth**, with cookies set by the server (HttpOnly, Secure, SameSite=Lax), sign-in through our own
API so the lockout, idle timeout and activity log (FR-067) are enforced in one place.

### 4.5 Hosting, regions and environments — [ADR-005](adr/ADR-005-hosting.md)
| | **Vercel Hobby (app) + Supabase Free (data), region Frankfurt** | Azure (Saudi Arabia East) | One VM (EU or KSA) | Cloudflare Workers + D1/R2 |
|---|---|---|---|---|
| Cost | ●●● US$0 (v2: Vercel Pro US$20 + Supabase Pro US$25) | ● US$25–60 (estimate) | ●● US$0–7 | ●●● ~US$0–5 |
| Terms for v1 | ●● Hobby = personal, non-commercial use (fine for v1; v2 must upgrade) | ●●● | ●●● | ●●● |
| Function time / cron | ●● 300 s per function [V2], daily cron only [V1] (we use Supabase cron instead) | ●●● | ●●● | ●● Workers CPU limits; Node compatibility gaps |
| Ops burden | ●●● none | ●● | ● patching, TLS, monitoring | ●●● |
| Data residency | ● EU | ●●● KSA | ●●● if KSA VM | ● |
| Owner asked to compare Vercel vs Azure | Vercel wins on cost and simplicity | Azure wins on KSA residency and enterprise trust, but costs 3–6× the v1 budget | — | — |

**Recommend Vercel Hobby + Supabase Free in Frankfurt (`fra1` functions next to the `eu-central-1` database).** Revisit
Azure Saudi Arabia East at v2 or as soon as a KSA-residency requirement appears (suggested trigger: first enterprise or
regulated buyer).

### 4.6 File storage — [ADR-006](adr/ADR-006-file-storage.md)
| | **Cloudflare R2 (EU jurisdiction bucket)** | Supabase Storage (Free) | Vercel Blob |
|---|---|---|---|
| Free capacity vs 5 GB (NFR-013) | ●●● 10 GB-month, 1 M writes, 10 M reads, **zero egress fees** [R1] | ● 1 GB, max 50 MB/file [S3] | ● small free allowance (unverified) |
| Direct browser upload (signed URLs) | ●●● S3 API presigned URLs | ●●● | ●●● |
| Portability | ●●● S3 API | ●● | ●● |
| Extra vendor | ● one more account | ●●● none | ●●● none |

**Recommend R2** with private buckets, short-lived signed URLs (≤ 10 min), server-side encryption at rest, and an EU
jurisdiction restriction so objects stay in the same legal area as the database.

### 4.7 Background jobs and scheduler — [ADR-007](adr/ADR-007-jobs-and-scheduler.md)
| | **Postgres job table + Supabase `pg_cron` tick every 15 s → app endpoint** | Upstash QStash / Inngest (hosted queues) | Vercel Workflows (durable functions) |
|---|---|---|---|
| Meets ≤ 60 s reminders (NFR-002) | ●●● sub-minute ticks supported [S1] | ●●● | ●● relies on Vercel cron/triggers |
| Retries 3 × 10 min (RULE-028), 3 × in 15 min (RULE-044), no catch-up > 24 h | ●●● explicit in our table | ●●● | ●●● |
| Cancel everything on "Delete everything" (RULE-062) | ●●● one SQL update in the same database | ●● API calls to another service | ●● |
| Cost | ●●● US$0 | ●● free tiers (limits not verified here) | ●● 50,000 events/month on Hobby [V3] |
| Vendors | ●●● none extra | ● +1 processor | ●● Vercel-specific |
| Maturity / boring | ●●● `SELECT … FOR UPDATE SKIP LOCKED` pattern | ●●● | ● new product |

**Recommend the Postgres job table** driven by `pg_cron` + `pg_net`, with each job executed in its own Vercel function call
(≤ 300 s). Chat replies start immediately (the request schedules the first step with `after()` [N1]) and do not wait for the tick.

### 4.8 Speech-to-text (voice input and meetings) — [ADR-008](adr/ADR-008-speech-to-text.md)
| | **BYO speech connection; default suggestion Groq Whisper (OpenAI or Gemini also supported)** | Browser Web Speech API | Azure AI Speech |
|---|---|---|---|
| Arabic (incl. Gulf) + English, mixed (NFR-010, NFR-018, EC-041) | ●● Whisper handles both; quality to be measured on the owner's 10 samples in phase 08 | ● varies by browser; Firefox lacks it | ●●● dedicated ar-SA models |
| Meeting files up to 3 h | ●●● chunked; 25 MB per request on Groq free tier [G1] | ● live only, no files | ●●● |
| Cost | ●●● owner pays: US$0.04–0.111 per audio hour on Groq [G2] | ●●● free | ●● free hours then paid; separate account |
| Privacy | ●● one more processor (owner's key, notice shown) | ● Chrome sends audio to Google, uncontrolled | ●● |
| BYO / model-agnostic principle | ●●● | ● | ●● |

**Recommend a separate "speech" connection** in AI settings (Groq suggested; OpenAI-compatible endpoints accepted). If
NFR-018 accuracy fails in phase 08, switch the speech connection to another provider. No code change needed.

### 4.9 Web search provider — [ADR-009](adr/ADR-009-web-search.md)
| | **Tavily (primary) + Brave Search (fallback)** | Brave only | AI provider's built-in web search tools |
|---|---|---|---|
| Free allowance | ●●● 1,000 credits/month, no card [W1] + Brave US$5 monthly credit ≈ 1,000 requests (attribution required) [W2] | ●● ≈ 1,000/month | ●● billed to owner's AI account; differs per provider |
| Control of what is sent (RULE-013: ≤ 200-char query) | ●●● we build the query | ●●● | ● the model decides queries; hard to audit |
| Same behaviour across providers (NFR-016) | ●●● | ●●● | ● only some providers/models |
| Results ready for citation (title, link, date: RULE-014) | ●●● | ●●● | ●● |

**Recommend Tavily + Brave fallback**, with the owner able to add their own search key if the 1,000 + 1,000 free calls are
not enough (20 daily tracking tasks × 1–2 searches can reach ~600–1,200 a month; see §5).

### 4.10 AI gateway approach — [ADR-010](adr/ADR-010-ai-gateway.md)
| | **In-app gateway module built on the open-source AI SDK library** | Self-hosted LiteLLM proxy | OpenRouter-only |
|---|---|---|---|
| Providers: Claude, GPT, Gemini, OpenRouter, any OpenAI-compatible (Groq, Mistral …) | ●●● official + community providers, incl. OpenRouter and OpenAI-compatible [K1] | ●●● | ●● many models but one middleman |
| Backup connection, retries per RULE-052, light model (RULE-053), token budget (NFR-012), cost meter (FR-056) | ●●● our code, one place | ●● partly built in, but a second server | ● |
| Cost / ops | ●●● library, no server | ● needs an always-on Python service | ●●● |
| Lock-in | ●●● open source; providers swappable | ●●● | ● |
| Streaming + usage counts | ●●● `inputTokens`/`outputTokens` per call | ●●● | ●●● |

**Recommend an in-app `ModelGateway`** (our interface) implemented with the AI SDK library. **Not** a hosted AI gateway
service, so that no extra processor sees prompts. OpenRouter is connected through its one-click OAuth PKCE flow [O1].

### 4.11 Email provider — [ADR-011](adr/ADR-011-email.md)
| | **Resend** | Brevo | Amazon SES |
|---|---|---|---|
| Free allowance vs need (≤ ~10 emails/day) | ●●● 100/day (official) [E1] | ●●● ~300/day (unverified) | ●● ~US$0.10/1,000, needs AWS account |
| Bounce webhooks (RULE-046) | ●●● signed webhooks | ●●● | ●● via SNS |
| Developer simplicity | ●●● | ●● | ● |
| Region | EU sending region available (to verify at setup) | EU | EU regions |

**Recommend Resend**, sending from a domain the owner controls (SPF/DKIM/DMARC), with bounce events to `API-101`.

### 4.12 Telegram integration — [ADR-012](adr/ADR-012-telegram.md)
| | **Bot API with webhook (grammY library) into the same app** | Long polling worker | Third-party bot platform |
|---|---|---|---|
| Cost / ops | ●●● no server; serverless webhook | ● always-on process | ● extra processor |
| Security | ●●● Telegram secret-token header verified on every call; unlinked users get one generic reply (RULE-042) | ●● | ● |
| v2 (one bot, many customers, FR-088) | ●●● chat → account mapping in `channel_link` | ●● | ● |

**Terms and limits findings (NFR-019):**
| Topic | Finding | Status |
|---|---|---|
| Are AI assistant bots allowed? | No prohibition found in the Bot Platform Developer Terms. Third-party AI bots operate openly on Telegram [T1] | Partly verified: page text seen via search index only |
| Data / AI rules | Bots must have an easily accessible privacy policy (Telegram's standard bot policy applies if none is published); bots that mishandle data are removed. Telegram's API/licensing terms forbid using Telegram data to **train or develop** AI models [T1][T2] | Partly verified. We comply: we do not train models, and AI providers are set to no-training (RULE-061) |
| Payments | Digital goods sold inside Telegram must use Telegram Stars (Brief R6). Not relevant in v1; v2 takes payments on the web only (BR-033) | From phase 02 |
| Rate limits | About 1 message/second per chat (short bursts tolerated), 20 messages/minute in groups, about 30 messages/second across chats; exceeding gives HTTP 429 with `retry_after` [T3][T4] | Verified via search-indexed official FAQ |
| Message length | 4,096 characters per text message, so RULE-045 summary + link applies above ~4,000 | From documentation knowledge, **not re-verified** in this session |
| Privacy note | Bot chats are cloud chats stored by Telegram, not end-to-end encrypted | General knowledge, not re-verified |

**Recommendation:** build the webhook bot; publish a short privacy policy page in the web app (needed anyway for PDPL
transparency); the owner reads the Telegram terms page and then turns **Telegram expert access ON** (RULE-043). Expert
answers on Telegram never include document text unless the owner asks in that chat.

### 4.13 Observability — [ADR-013](adr/ADR-013-observability.md)
| | **Sentry (free developer plan) + structured content-free logs + in-app operations views** | Vercel/Supabase built-in logs only | Grafana Cloud / Axiom free tiers |
|---|---|---|---|
| Error alerting to the owner | ●●● email alerts | ● short retention, no alerting on free | ●● |
| PII control (NFR-008) | ●● needs scrubbing config (`sendDefaultPii: false`, drop bodies) | ●●● | ●● |
| Owner-visible failures (NFR-020) | ●●● from our own `job`, `notification_delivery`, `activity_log` tables | ●● | ●● |
| Cost | ●●● free tier (quotas not re-verified) | ●●● | ●●● |

**Recommend Sentry (EU data region) + our own tables** as the owner-facing source of truth, plus a free external uptime check
on `/api/v1/health` that also keeps the Supabase project from pausing.

### 4.14 Not decided in v1 (v2 notes only)
| Concern | Note |
|---|---|
| Payments | v2 only, on the web (BR-033). Candidates for the v2 design: Stripe, and KSA-local gateways (Moyasar, Tap). Model kept open by `account`/`subscription` tables planned in [ADR-016](adr/ADR-016-tenancy-ready-data-model.md). |
| SMS, native push | Out of scope (Brief §8). The channel layer can add web push later. |
| WhatsApp, Teams | v2. Same `ChannelAdapter` interface ([ADR-015](adr/ADR-015-channel-layer.md)); WhatsApp adapter must enforce Coordinator-only, 24-h window and templates (RULE-039..041). |

## 5. Cost estimate (monthly, v1 scale)

Assumptions: 1 owner; ~30 messages/day; 20 daily tracking tasks; ~10 notifications/day; 4 meetings/month × 1 h;
documents + audio ≤ 5 GB; database < 300 MB. Prices from the sources in §7 as of 2026-11-21.

| Item | Staging | Production | Notes |
|---|---|---|---|
| Vercel Hobby (web app, API, functions) | US$0 (preview deployments) | US$0 | 1 M invocations, 4 CPU-h, 100 GB transfer included [V3]. Our use: ~100 k invocations (scheduler ticks ≈ 173 k/month at 15 s; ticks exit fast when idle) |
| Supabase Free (Postgres, Auth, Realtime, cron) | US$0 (2nd free project) | US$0 | 2 free projects allowed [S4]; staging may pause when unused (restore by hand) |
| Cloudflare R2 | US$0 | US$0 | ≤ 10 GB; beyond: US$0.015/GB-month [R1] |
| Resend | US$0 (shared) | US$0 | 100 emails/day [E1] |
| Tavily + Brave | US$0 | US$0–4 | 1,000 + ~1,000 free calls; beyond: US$0.008/Tavily credit [W1] |
| Sentry | US$0 | US$0 | free developer plan (unverified quota) |
| Telegram | US$0 | US$0 | no fees for ordinary bot messages |
| GitHub (repo, Actions for CI and nightly backup) | US$0 | US$0 | private repo free minutes |
| Domain name (optional) | — | ~US$1 | ~US$10–15/year; or use the free `*.vercel.app` address |
| **Platform total** | **US$0** | **US$0–2 (worst case ~US$5)** | **Cap: US$10/month (NFR-011, owner decision 2026-11-21), excluding the owner's AI and speech-to-text usage** |

**Owner's own AI costs (not platform cost, paid to the owner's providers):**
- Speech-to-text: 4 h of meetings + ~30 min of voice notes ≈ 4.5 h × US$0.04–0.111 ≈ **US$0.20–0.50/month** (Groq) [G2].
- Chat: roughly `messages × (input tokens × input price + output tokens × output price)`. With NFR-012 (≤ 8,000 input tokens
  per reply) and 30 replies/day, that is ≈ 7 M input tokens/month. The bill therefore depends almost entirely on the model the
  owner chooses: a light model can cost a few dollars a month, a top model tens of dollars. The cost meter (FR-056) shows the real figure.
  Provider prices are not quoted here because they change often.

**When costs would rise (owner alerts in the dashboard):**
| Trigger | Upgrade | New monthly cost |
|---|---|---|
| Database > 400 MB, or need managed backups / no pausing | Supabase Pro | +US$25 (would exceed the US$10 cap; alternative: move to a ~€5 VM, option B) |
| v2 commercial use | Vercel Pro + Supabase Pro | ~US$45 + usage |
| > 10 GB files | R2 pay-as-you-go | +US$0.015/GB |
| > 2,000 searches/month | Tavily pay-as-you-go | +US$0.008/search |

## 6. Open questions

| # | Question | Answer |
|---|---|---|
| TQ-1 | Accept EU (Frankfurt) hosting for v1, with Azure Saudi Arabia East as the v2/regulated-buyer path? | ✅ Yes (owner, 2026-11-21) |
| TQ-2 | After reading Telegram's terms page, turn Telegram expert access ON? | ✅ Yes, ON in v1 (owner, 2026-11-21) |
| TQ-3 | Which speech provider will the owner create a key for (Groq suggested; OpenAI or Gemini also fine)? | ✅ Groq, owner's key (owner, 2026-11-21) |
| TQ-4 | Use a custom domain (needed for branded email sending; ~US$10–15/year), or `vercel.app` + Resend test domain? | Custom domain (proposed). Still open, decide by phase 09 |
| TQ-5 | Set the platform cost cap at US$10/month (NFR-011 final value)? | ✅ Yes: US$10/month, excluding the owner's own AI and speech-to-text usage (owner, 2026-11-21) |
| TQ-6 | Optional semantic KB search (embeddings) with an embeddings-capable key: on or off by default? | ✅ Optional, off until the owner enables it (owner accepted "embeddings optional", 2026-11-21) |

## 7. Sources

Accessed 2026-11-21. "Search index" = the page could not be opened from this session (blocked host); facts were taken from
search-engine copies of the official page and are marked partly verified.

| ID | Source | How checked |
|---|---|---|
| T1 | Telegram Bot Platform Developer Terms of Service, https://telegram.org/tos/bot-developers | Search index (telegram.org blocked in this session) |
| T2 | Telegram API Terms of Service, https://core.telegram.org/api/terms ; Content licensing terms, https://telegram.org/tos/content-licensing | Search index |
| T3 | Telegram Bots FAQ ("My bot is hitting limits"), https://core.telegram.org/bots/faq | Search index |
| T4 | grammY, "Scaling Up IV: Flood Limits", https://grammy.dev/advanced/flood | Search index |
| V1 | Vercel, Cron jobs usage & pricing, https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing | Context7 (current docs) |
| V2 | Vercel, Function duration limits, https://vercel.com/docs/functions/configuring-functions/duration | Context7 |
| V3 | Vercel, Hobby plan included usage, https://vercel.com/docs/plans/hobby | Context7 |
| S1 | Supabase, Cron quickstart (sub-minute schedules, `pg_net`), https://supabase.com/docs/guides/cron/quickstart | Context7 |
| S2 | Supabase, Database size (Free plan disk 2 GB, read-only at 95 %), https://supabase.com/docs/guides/platform/database-size | Context7 |
| S3 | Supabase, Storage file limits (Free 50 MB per file), https://supabase.com/docs/guides/storage/uploads/file-limits | Context7 |
| S4 | Supabase pricing (500 MB DB, 2 active projects, paused after 1 week of inactivity), https://supabase.com/pricing | Search index + third-party summaries; **1 GB storage figure not confirmed** |
| S5 | Supabase, Available regions, https://supabase.com/docs/guides/platform/regions | Search index (no Middle East region listed) |
| R1 | Cloudflare R2 pricing, https://developers.cloudflare.com/r2/pricing/ | Search index |
| E1 | Resend pricing / "What is Resend pricing", https://resend.com/docs/knowledge-base/what-is-resend-pricing | Search index (100/day official; monthly free figure reported as 3,000 or 2,000 by third parties) |
| W1 | Tavily API credits, https://docs.tavily.com/documentation/api-credits | Search index |
| W2 | Brave Search API pricing change (Feb 2026), https://alternativeto.net/news/2026/2/brave-updates-its-search-api-with-a-new-llm-context-endpoint-for-ai-and-new-pricing ; https://brave.com/search/api | Search index |
| G1 | Groq speech-to-text docs (25 MB free tier, 100 MB dev tier), https://console.groq.com/docs/speech-to-text | Search index |
| G2 | Groq pricing (Whisper models US$0.04–0.111 per audio hour), https://groq.com/pricing | Search index |
| A1 | Microsoft, "Saudi Arabia East datacenter region will be available in November 2026" (31 Aug 2026), https://news.microsoft.com/source/emea/2026/08/microsoft-announces-saudi-arabia-east-datacenter-region-will-be-available-in-november-2026/ | Search index (GA not confirmed as of today) |
| O1 | OpenRouter OAuth PKCE, https://openrouter.ai/docs/guides/overview/auth/oauth | Search index |
| K1 | AI SDK: OpenRouter community provider and OpenAI-compatible providers, https://ai-sdk.dev/providers/community-providers/openrouter | Context7 |
| N1 | Next.js `after()` API reference, https://nextjs.org/docs/app/api-reference/functions/after | Context7 |

**Not verified in this session (re-check during phase 05 setup):** Sentry free quotas; Supabase Realtime free quotas;
Supabase Free having no managed backups; Supabase idle-session timeout being a paid feature; Telegram 4,096-character
limit; Brevo free quota; Azure and VM prices; OpenRouter privacy/no-training account settings; Oracle Cloud free tier in KSA
regions; Vercel Hobby "personal, non-commercial" wording (from Vercel's fair-use policy, known but not re-read here).

## 8. Wave C options (CR-020, proposed, 2026-12-17)

Wave C turns the single-owner app into a service for many customer accounts in two data regions (CR-019). Each decision has a full
comparison with weighted scores in its ADR; this table is the short version for the owner. Facts checked with Context7 on 2026-12-17
are marked "verified"; others say "not verified".

| Decision | Options compared | Chosen (proposed) | Why, in one line | ADR |
|---|---|---|---|---|
| Tenant isolation | A. route filters only; **B. RLS-bound app role + per-transaction account context**; C. schema per account; D. database per account | B | The database refuses another account's rows even when code forgets a filter, without one database per customer (verified: Supavisor transaction mode needs `set_config(..., true)` inside the transaction; `BYPASSRLS` roles skip policies) | ADR-022 |
| Account model | **A. accounts + memberships (one login, many accounts)**; B. one account per login; C. separate logins per organization | A | One e-mail can own an individual account and join organizations (RULE-100) | ADR-023 |
| Regions | **A. regional cells + global identity plane in the EU**; B. one global database with a region column; C. fully separate products per region | A | Content stays in its region; one login works everywhere (verified: no Supabase or Vercel region in the Middle East) | ADR-024 |
| Login across regions | **A. global session + regional session by one-time hand-off**; B. shared cookie on a parent domain; C. signed tokens in the browser | A | `__Host-` cookies per host, no token in a URL, revocation pushed and checked every 60 s | ADR-025 |
| Social sign-in | **A. Supabase Auth Google and Azure providers, server-side PKCE**; B. own OAuth client; C. third-party identity service | A | Already used for passwords; handles identity linking (verified: auto-linking by same e-mail, Azure tenant `common` and `email` claims) | ADR-026 |
| Hosting step 1 | **A. Vercel Pro + Supabase Pro**; B. all on Azure; C. own VMs | A | No code change and commercial use allowed (verified: Vercel Hobby is non-commercial, 1 region; Pro US$20 + seats; Supabase Pro US$25 + compute) | ADR-035 |
| Saudi hosting | Azure Saudi Arabia East (managed Postgres + containers); self-hosted Supabase on Saudi VMs; a Saudi provider (not verified) | Decided by a **hosting spike** before slice C2 merges (CR-020 Q-5) | Azure's Saudi region was listed as "coming soon / preview" in the docs read; prices not verified | ADR-035 §4 |
| Sign-up bot check | **Cloudflare Turnstile (P)**; hCaptcha; none | Turnstile | Free tier, privacy-friendly; not verified for Saudi users | ADR-026 |
| Error log | **A. own closed-column events + global groups**; B. Sentry only; C. a log service | A | No content can reach it; search by reference (NFR-034) | ADR-033 |
| Job fairness | **A. priority classes + per-account caps in the claim**; B. one queue per account; C. external queue | A | Keeps the existing `ops.job` design (ADR-007) | ADR-034 |

Owner questions raised by these options are in [CR-020](../change-requests/CR-020-wave-c-design.md) §7 (Q-1..Q-5): the account name
in the directory, when to open the Saudi region, the new monthly budget, web search cost for customers, and the Saudi hosting choice.

### 8.1 Owner decisions of 2026-12-18 (CR-020 revision 3)

The owner chose simpler options on 2026-12-18 (CR-020 §12). Rows of the table above that changed:

| Decision | Chosen now | Was | ADR |
|---|---|---|---|
| Regions | **EU only** at launch, one Vercel project and one Supabase Pro project (Frankfurt); Saudi deferred until Saudi hosting and a lawyer check exist; no region choice at sign-up | Regional cells + global plane | ADR-037 (supersedes ADR-024) |
| Login and hosts | **One customer host and one separate admin host**, each with its own `__Host-` cookie; no hand-off; idle sign-out after 30 minutes for everyone; staff sessions at most 2 hours | Global + regional sessions with hand-off | ADR-038 (supersedes ADR-025) |
| Social sign-in | **None at launch**: e-mail + password, then the e-mailed code or the authenticator app code | Google and Microsoft through Supabase Auth | ADR-039 (supersedes ADR-026) |
| Plans | **Plans with a trial**: no account acts without a subscription; activation starts the trial; manual until Wave D | Free read-only until staff activation | ADR-040 |
| Web search | **Per agent: Off / provider built-in (customer's key) / platform via Tavily (owner pays)**, default on, monthly platform limit per plan (pilot 300) plus packs (verified 2026-12-18: Claude web search tool and OpenAI Responses `web_search` US$10 per 1,000 searches on the customer's key; Tavily basic search 1 credit, US$0.008 per credit pay-as-you-go) | Platform search only, one owner key | ADR-041 (amends ADR-009) |
| Files and DNS | **Cloudflare R2** for stored files (verified: US$0.015 per GB-month after 10 GB, no egress fee); DNS and TLS at Cloudflare with the domain configurable | R2 for large files, DNS not decided | ADR-035 amendment |
| AI keys | **Customers' own keys only**; "Sign in with ChatGPT" is a future option only | Own keys, platform key not excluded | ADR-031 amendment |
| Saudi hosting | Not needed for Wave C (Q-5 moot) | Hosting spike before C2 | ADR-037 |
