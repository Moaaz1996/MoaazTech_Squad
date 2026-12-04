# MoaazTech Squad

A private team of AI experts for one owner: chat with specialist agents, a Knowledge Base, a daily report, scheduled
tracking, a Coordinator (reminders, tasks, notes, meetings) and Telegram, in Arabic and English.

This repository follows the gated 9-phase delivery process in [CLAUDE.md](CLAUDE.md). Product documents are in
[`docs/`](docs/); the technical design is in [`docs/04-design/`](docs/04-design/) and development progress in
[`docs/05-development/progress.md`](docs/05-development/progress.md).

## Stack

Next.js (App Router) + TypeScript (strict) + Tailwind CSS + next-intl · Zod · Supabase Postgres · Vitest · Playwright.
See [architecture.md](docs/04-design/architecture.md) and the ADRs.

## Local development

Requirements: Node.js 22 (`.nvmrc`) and npm. Docker is only needed for the optional local Supabase stack.

```bash
nvm use
npm ci
cp .env.example .env.local    # names only in the example; put local values in .env.local (never committed)
npm run dev                   # http://localhost:3000 → redirects to /ar or /en
```

### Scripts

| Script | What it does |
|---|---|
| `npm run lint` | ESLint (module boundaries, RTL logical classes, a11y), Prettier check, ar/en message-key check, OpenAPI lint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit, contract and database tests (Vitest) with coverage thresholds (≥ 80 % lines; ≥ 85 % for `src/modules`) |
| `npm run build` | Production build |
| `npm run test:e2e` | Playwright suite against a production build and a local fake stack (Chromium desktop and 360 px) |
| `npm run test:supabase` | Checks against a running Supabase local stack: pg_cron tick, Realtime authorisation, Auth TOTP (needs the `SUPABASE_*` values below) |
| `npm run owner:create` | One-time owner creation (prompts for e-mail, language, password); there is no sign-up page |
| `npm run format` | Prettier write |

CI (`.github/workflows/ci.yml`) runs `npm ci`, `lint`, `typecheck`, `test` and `build` on every pull request, the
Playwright suite (`e2e` job) and the Supabase services checks (`supabase` job: Supabase CLI local stack in Docker).

### Database

- Migrations live in [`supabase/migrations/`](supabase/migrations/) (timestamped SQL; never edit an applied migration,
  add a new one).
- `npm test` applies all migrations to an in-memory Postgres (PGlite) with a small test-only Supabase shim and checks
  tables, constraints and row-level security (`tests/integration/`). No Docker needed.
- Optional full local stack: `npx supabase start` then `npx supabase db reset` (needs Docker and access to Supabase's
  image registry). Set `DATABASE_URL` in `.env.local` to the local connection string.
- `GET /api/v1/health` answers `200` when the database is reachable and `503` problem+json otherwise.
- **`DATABASE_URL` on Vercel:** use the Supabase pooler in **transaction mode (port 6543)**, the recommended mode for
  serverless. Session mode (port 5432) also works, but each pooled connection holds a database connection while the
  instance lives. The client (`src/lib/db/client.ts`) works in both modes:
  - It never pipelines queries (`max_pipeline: 1`; Supavisor transaction mode hangs on pipelined queries, DEF-017) and
    keeps `prepare: false`.
  - It limits connecting, waiting for a connection and each query. A database that does not answer gives a fast
    `503 SERVICE_UNAVAILABLE` instead of a page that hangs.
  - Each transaction sets a local `statement_timeout` and `idle_in_transaction_session_timeout`. The pooler does not
    pass startup parameters on.

### First owner

The app has no sign-up page. With `DIRECT_DATABASE_URL` (or `DATABASE_URL`), `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SECRET_KEY` set, run `npm run owner:create` once. It creates the owner in Supabase Auth and the account,
default settings (Asia/Riyadh, 21:00 report, 365-day retention), notification preferences and the 8 built-in agents
in the database. The authenticator (TOTP) is set up at the first sign-in, which also shows 10 one-time recovery codes.
A session (cookie `__Host-msq_session`) ends after 60 minutes without activity (`SESSION_IDLE_MINUTES`) and at the latest
12 hours after sign-in (`SESSION_MAX_HOURS`; RULE-065, CR-007); then sign in again with password and code.

### Agents

The 8 built-in agents (names, aliases, roles, version-1 instructions) are defined in
[`src/modules/agents/builtins.ts`](src/modules/agents/builtins.ts). Their protected safety baseline (RULE-058
disclaimers in English and Arabic, no securities recommendations, untrusted-content and mention rules) lives in
[`src/modules/agents/baseline.ts`](src/modules/agents/baseline.ts), outside the editable instructions, so editing an
agent's instructions can never remove it. Model lists (`GET /api/v1/ai/models`) are cached for one hour per connection
in `ops.model_list_cache`.

### Chat and AI calls

Conversations live in [`src/modules/chat`](src/modules/chat) (mention parsing, routing, confirmation, turns, discuss
rounds, stop, queue, summaries). Every AI call goes through the `ModelGateway`
([`src/modules/ai/gateway.ts`](src/modules/ai/gateway.ts)), built on the AI SDK provider packages with the owner's own
keys: retries and the backup connection (RULE-052), and metering into `ai_usage`. Replies run after the HTTP response
(`after()`), write their partial text to the message as they stream, and publish live events to Supabase Realtime.
Tests never call a real provider: `tests/support/fake-models.ts` scripts AI SDK mock models, and the e2e fake stack
streams provider-format replies (a message containing `[[slow]]` streams slowly, `[[cut]]` drops the first stream).

### Background jobs and notifications

Background work is a row in `ops.job` (ADR-007): the job runner in [`src/jobs`](src/jobs) claims due jobs, runs each
kind's handler with its retry policy, and marks jobs that run out of attempts as dead (the owner gets an alert). On
Supabase, `pg_cron` calls `POST /api/v1/internal/jobs/tick` every 15 seconds through `pg_net`, signed with
`JOB_HMAC_SECRET`; the function reads the app URL and the secret from Supabase Vault (`msq_app_url`,
`msq_job_hmac_secret`) and does nothing until both exist. Jobs created by a request (a chat turn, a document
extraction, a notification) also start at once after the response. The tick creates the nightly retention job (03:00
owner time) and the hourly job.

Notifications ([`src/modules/notifications`](src/modules/notifications)) are always shown in the app; e-mail goes
through Resend (`RESEND_API_KEY`, `EMAIL_FROM`; bounce webhook signed with `RESEND_WEBHOOK_SECRET`) to the owner's
verified address only, with 3 retries in 15 minutes and an e-mail fallback for other channels. Without the Resend
variables nothing is e-mailed and the centre shows the e-mail delivery as failed.

### Telegram

The Telegram bot ([`src/modules/channels`](src/modules/channels), transport in
[`src/channels/telegram`](src/channels/telegram); ADR-012, ADR-015) needs three variables: `TELEGRAM_BOT_TOKEN`
(from @BotFather), `TELEGRAM_WEBHOOK_SECRET` (a random string of letters, digits, `_` and `-`, at most 256
characters) and `TELEGRAM_BOT_USERNAME` (without `@`). Use a different bot for staging and production. Without them
the Settings page says the bot is not set up and nothing is sent to Telegram. Register the webhook once per
environment (phase 09; the token is never typed into chat or committed):

```bash
curl -sS "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  --data-urlencode "url=$NEXT_PUBLIC_APP_URL/api/v1/channels/telegram/webhook" \
  --data-urlencode "secret_token=$TELEGRAM_WEBHOOK_SECRET" \
  --data-urlencode 'allowed_updates=["message","callback_query"]'
```

Also set the bot's description (@BotFather → Edit Description) to include the privacy policy link
`$NEXT_PUBLIC_APP_URL/en/privacy` (Telegram requires a privacy policy for bots). The owner links the bot in Settings
with a one-time code (10 minutes, single use; creating it asks for the password and authenticator code, and a
successful link sends a "Telegram linked" alert in the app and by e-mail); expert agents on Telegram stay off until switched on there.

### Usage, export and delete everything

The Usage page (`/usage`) shows estimated AI cost, tokens and speech minutes per agent, model and day in the owner's
time zone, with the monthly budget (alerts at 80 % and 100 %, optional hard stop) and the price table the estimate uses
(blank until the owner enters prices). Settings → "Export my data or delete everything" (`/settings/privacy`) builds a
ZIP export in the background after re-authentication (kept 7 days, each download link valid 15 minutes, no keys or
channel credentials, at most 512 MB of content: TD-046) and offers "Delete everything" after re-authentication and
the exact phrase; stored files are then deleted by the `privacy.delete_everything` job. Both
need object storage (`R2_*`, or Supabase Storage, below); the R2 API token must allow read, write and **list** on the bucket. Backups expire within
30 days (backup workflow in phase 09, ADR-018). Security activity is at `/settings/activity`, the Trash at `/trash`.

### Supabase Storage (alternative to Cloudflare R2)

Owner decision 2026-12-03 (CR-008): object storage can be **Supabase Storage** instead of Cloudflare R2, which needs a
payment card. Set `STORAGE_PROVIDER=supabase`; the default `r2` keeps the R2 setup. The app uses Supabase Storage's
**S3 protocol** on the project's direct storage host `https://<project-ref>.storage.supabase.co/storage/v1/s3`
(derived from `NEXT_PUBLIC_SUPABASE_URL`; path-style, SigV4). The browser gets presigned `PUT` URLs (one key, exact
length and type, 10 minutes for documents and chunks, 60 minutes for an uploaded meeting file, as with R2) and 15-minute
presigned export download links; the server re-checks size, hash and file type after each upload, as before. The page
CSP allows only that storage origin (SEC-008).

**In the Supabase dashboard** (staging project `gsfiovkwqhikushiflss`; the production project gets its own):
1. **Storage → Files → New bucket**: name `msq-staging` (production: `msq-prod`), **Public bucket: off**. Optional:
   "Restrict file size" 50 MB (the Free plan maximum). Leave "Allowed MIME types" empty (meeting chunks are
   `application/octet-stream`; the server checks the real type).
2. Only when backups are set up (phase 09): a second **private** bucket `msq-staging-backups` (production
   `msq-prod-backups`).
3. **Storage → Settings → S3 Connection**: "Enable connection via S3 protocol" **on**. The endpoint shown there must be
   `https://gsfiovkwqhikushiflss.storage.supabase.co/storage/v1/s3` and the region `eu-central-1`.
4. **Storage → Settings → S3 Access Keys → New access key** (description e.g. `msq app`): copy the **Access key ID**
   and **Secret access key** into the password manager right away (the secret is shown once). Never put them in a
   `NEXT_PUBLIC_` variable.
5. **CORS:** nothing to set. Supabase has no CORS setting for Storage (the S3 `PutBucketCors` call is not supported);
   its API gateway answers browser requests from any origin. The presigned signature is what authorises an upload.
   Check it once with the staging smoke test below.
6. Do **not** add Storage policies (RLS) for these buckets: only the server's S3 keys use them.

**In Vercel** (staging project → Settings → Environment Variables, Production environment), names only:
`STORAGE_PROVIDER` = `supabase`, `SUPABASE_STORAGE_S3_ACCESS_KEY_ID`, `SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY`,
`SUPABASE_STORAGE_BUCKET` = `msq-staging`; optional `SUPABASE_STORAGE_REGION` (default `eu-central-1`),
`STORAGE_MAX_FILE_MB` (default 50, see the limits below) and `SUPABASE_STORAGE_BACKUP_BUCKET` (phase 09). `NEXT_PUBLIC_SUPABASE_URL` must be the project's
`https://<ref>.supabase.co` address. Then redeploy (Actions → Deploy → Run workflow). A deployment with
`STORAGE_PROVIDER=supabase` and a missing setting stops at start-up and names the missing variable (never its value).

**Staging smoke test** (owner, after the redeploy): upload a small PDF in a chat, record a short meeting, request an
export and open its download link. In the browser's developer tools a failed upload shows either a CORS error (tell
the developer) or `403 SignatureDoesNotMatch` (check the region and keys).

**Limits on the Supabase Free plan** (TD-064): 1 GB in all and at most **50 MB per file**. The app enforces the
per-file limit itself (`STORAGE_MAX_FILE_MB`, default **50** with `STORAGE_PROVIDER=supabase`, none with R2; at least
25): an uploaded meeting file over the limit is refused **before** it is uploaded, with an Arabic or English message
that names the limit and suggests the in-app recorder or a shorter file; an export whose file would be over the limit
fails at once with "too large to prepare" and an alert naming the limit (no file is stored). Documents (≤ 25 MB) and
recorded meetings (5-minute chunks of at most 5 MB) always fit. On a paid Supabase plan, raise the global file size
limit in the dashboard and set `STORAGE_MAX_FILE_MB` to the same value. **Key scope** (TD-063): Supabase S3 access keys cannot be limited to one bucket; they reach every bucket of
the project and bypass Storage policies, so they stay server-only, one project per environment, and are revoked and
re-created in the dashboard if ever exposed.

### Supabase services checks

```bash
npx supabase@2.122.1 start      # Docker; applies supabase/migrations
eval "$(npx supabase@2.122.1 status -o env | sed 's/^/export /')"
SUPABASE_API_URL=$API_URL SUPABASE_DB_URL=$DB_URL SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY \
  SUPABASE_SECRET_KEY=$SECRET_KEY SUPABASE_JWT_SECRET=$JWT_SECRET npm run test:supabase
```

### E2E tests

`npm run test:e2e` builds the app and starts a local fake stack (`tests/e2e/support/fake-stack.ts`; object storage on
the R2 adapter, or on the Supabase Storage adapter with `E2E_STORAGE_PROVIDER=supabase npm run test:e2e`): the real migrations
on PGlite served over TCP, a fake Supabase Auth and fake AI provider endpoints (including a fake speech-to-text
endpoint), a fake Resend API, and a signed job tick every second (standing in for pg_cron). Chromium runs with its fake
microphone (`--use-fake-device-for-media-stream`) for the voice and meeting recorder tests. No network or real keys are used; the
per-run encryption key and salts are generated by `playwright.config.ts`. Playwright uses the browsers in
`PLAYWRIGHT_BROWSERS_PATH`; on a fresh machine run `npx playwright install chromium` once. CI runs the same suite in
the `e2e` job. Projects run in order: `chromium-sign-in` (public pages and the sign-in specs, which enrol TOTP), `setup` (signs the
owner in once and saves the session the later specs share, TD-015), desktop, then the 360 px phone checks, then
`chromium-delete-everything`
(`tests/e2e/99-delete-everything.spec.ts`), which empties the shared e2e account and therefore runs last.

### Changing dependencies

Versions are pinned exactly and must be at least two weeks old. Resolve with npm 11, which also avoids an npm 10
resolver crash on this dependency set:

```bash
npx npm@11.6.2 install --save-exact --before="$(date -u -d '14 days ago' +%Y-%m-%dT00:00:00Z)" <package>@<version>
npm ci && npm audit --omit=dev --audit-level=high
```

## Secrets

Never commit `.env` files, keys or tokens. Variable names are listed in [`.env.example`](.env.example); values live in
Vercel and GitHub environment secrets. The owner's AI and speech keys are entered in the app and stored encrypted.

Uploads need object storage: Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`; EU jurisdiction
bucket with a CORS rule allowing `PUT` from the app origin), or Supabase Storage with `STORAGE_PROVIDER=supabase` (see
"Supabase Storage" above). Without them the upload endpoints answer `503`. Web lookups
use `TAVILY_API_KEY` and, as a fallback, `BRAVE_SEARCH_API_KEY`; without either, agents answer without lookups and mark
current or regulatory statements as unverified. The e2e suite uses local fakes for both.

Voice input and meetings use the owner's own **speech connection** (AI settings → purpose "Speech", Groq or OpenAI; ADR-008),
stored encrypted like the chat keys. Meeting audio goes to the same storage bucket (`meeting-audio/`, deleted 30 days after the
transcript unless kept) and transcripts to `meeting-text/`. Uploaded recordings are split into 5-minute chunks in plain
TypeScript (`mediabunny`, no ffmpeg binary).
