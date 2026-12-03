# Staging status and handover

> **Read this first** when continuing phase 08 in a new session, after `CLAUDE.md`.
> It records the live state of staging that is not in any approved document. Keep it current: update it whenever a
> service is connected, a setting is added, a decision is made or a phase 08 step finishes.
> **Never put secret values here.** Only names, places and non-secret identifiers.

Last updated: 2026-12-03

## 1. Where the project is
| Item | State |
|---|---|
| Phases 01–07 | Approved (gate files on `main`; 03 rev 4, 04 rev 5) |
| Phase 08 (QA & UAT) | **In progress.** Staging is live; services are being connected one by one |
| Phase 08 PR (`phase/08-qa-uat`, carries `gates/08-qa-uat.approved`) | Not opened yet. The QA agent (`.claude/agents/qa-engineer.md`) has not started |
| Last merged PR | #33 (verification-code autofill, auto-verify after 6 digits, relative reminder times) |

## 2. Staging environment
| Item | Value |
|---|---|
| App address | `https://moaaztech-squad-staging.vercel.app` |
| Vercel | Team **MoaazTech** (Hobby), project **`moaaztech-squad-staging`**, function region **fra1**, Fluid Compute on, **no Git connection** (deploys only through GitHub Actions) |
| Supabase | Project **`moaaztech-squad-staging`**, ref **`gsfiovkwqhikushiflss`**, region **eu-central-1 (Frankfurt)**, free plan. Data API **off**; RLS on new tables on; email sign-ups **off**; TOTP MFA on |
| Supabase GitHub integration | Not linked (owner decision: our pipeline owns database changes) |
| Owner account | Created 2026-11-29 (Arabic UI, Asia/Riyadh); TOTP verified; 10 recovery codes stored; 8 agents seeded |
| Production | **Not created yet.** Phase 09 creates a separate Vercel project **`moaaztech-squad`** and its own Supabase project |

### Deploying to staging
- **Automatic** on every merge to `main` (`.github/workflows/deploy.yml`, `DEPLOY_TARGET=vercel`).
- **By hand:** GitHub → Actions → Deploy → Run workflow → branch `main`, environment `staging`. Needed after changing a Vercel environment variable.
- The workflow's smoke test calls `SMOKE_URL_STAGING` (`/api/v1/health`).

### ⚠️ Database changes on staging are NOT applied by the pipeline yet
- The 13 migrations on `main` (up to `20261201000000_security_hardening.sql`) were applied to staging on 2026-11-28 through the Supabase connector, one by one, with owner approval.
- **Any new file in `supabase/migrations/` must be applied to staging by hand** (with owner approval), until phase 09 adds the migration step to the deploy pipeline.
- One-off staging correction (2026-11-29, owner-approved): `app.normalize_alias` was re-created to match `main` exactly, after a copy error during the first apply. Verified with 7 checks.

## 3. Settings in place (names only)
| Where | Names |
|---|---|
| GitHub → Actions **secrets** | `VERCEL_TOKEN`, `VERCEL_ORG_ID` (= team id `team_mkgRf5AniPHBV1WKgFi0RRbb`), `VERCEL_PROJECT_ID` (= the **staging** project) |
| GitHub → Actions **variables** | `DEPLOY_TARGET` = `vercel`, `SMOKE_URL_STAGING` |
| Vercel → staging project → Environment Variables (**Production** environment) | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL` (Supavisor; 6543 transaction mode recommended, 5432 session mode also works), `APP_KEK`, `APP_KEK_VERSION`=1, `JOB_HMAC_SECRET`, `IP_HASH_SALT`, `TAVILY_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM` (`MoaazTech Squad <onboarding@resend.dev>`) |
| Supabase → Vault | `msq_app_url`, `msq_job_hmac_secret` (= same value as `JOB_HMAC_SECRET`) |
| In the app (encrypted, per account) | Groq **chat** (primary, active) and Groq **speech** (active). Agents Legal & BA on `openai/gpt-oss-120b`; light model `openai/gpt-oss-20b`. Monthly AI budget not set (free tier) |

The owner keeps all secret values in a password manager (database password, `APP_KEK`, Groq and Tavily keys, recovery codes).

## 4. Services
| Service | Purpose | Status | Notes |
|---|---|---|---|
| Supabase | Database, sign-in, live updates, job timer | ✅ Connected | Job tick every 15 s answers 200 |
| Vercel | Hosting | ✅ Connected | |
| Groq (free) | Agents' AI and voice | ✅ Connected | Free-tier limits; per-provider request budget (DEF-022). Signed up via Google/GitHub (Groq blocks outlook.com e-mails) |
| Tavily (free plan, no card) | Web search | ✅ Connected | Free monthly quota; app alerts at 80 % |
| Telegram (test bot) | Telegram channel | ✅ Connected 2026-12-01 | A separate **test bot** for staging (display name "MoaazTech (Test)"). The owner's **`MoaazTech_bot`** is reserved, unused, for production in phase 09. Webhook registered; description has the privacy link; owner's account linked; expert access off. The first webhook secret appeared in a screenshot and was rotated |
| Resend (free, no domain) | E-mail alerts | ✅ Connected 2026-12-01 | Sends from `onboarding@resend.dev` to the owner's own address only; bounce/complaint webhook to `/api/v1/webhooks/email`. A test reminder e-mail was received. Reminders reach e-mail only if ticked in Settings → Notifications |
| File storage | Documents and meeting uploads, export | ⏳ **In progress.** Owner chose **(b) Supabase Storage** on 2026-12-03 (no card, 1 GB, same project) | Code: branch `feat/supabase-storage` (provider switch, R2 kept). Design: CR-008. After both merge, the owner creates the private buckets and S3 keys and adds the settings (README) |
| Brave Search | Backup web search | Optional, skipped | |
| Sentry | Error monitoring | Phase 09 (owner decision in CR-005 §6.1) | |
| OpenRouter | Alternative AI | Not connected (owner does not want to add credit). Its data policy was set: no training, no free-endpoint training | |

## 5. Phase 08 progress
**Done**
- Code fixes for CR-007 security decisions and code-review follow-ups (PR #25).
- One Vercel project per environment with a stable staging address (PR #26).
- Staging defects found and fixed:
  - DEF-017: pages hung because of query pipelining through Supavisor (PR #28)
  - DEF-018: browser autofill outside sign-in (PR #30)
  - DEF-019: default model and model list (PR #31)
  - DEF-020: request too large shown as "busy" (PR #31)
  - DEF-021: rate limit treated as no credit, connection switched off (PR #31)
  - DEF-022: per-provider request budget (PR #31)
- Verified on staging:
  - sign-in with TOTP
  - fast signed-in pages
  - chat with Groq
  - web search with sources (Legal)
  - daily report ran successfully on 2026-11-30 and 2026-12-01
  - nightly maintenance

- Also fixed:
  - DEF-023: verification-code autofill (PR #33)
  - ENH-002: auto-verify after 6 digits (PR #33)
  - DEF-024/025: relative reminder times and the light-model parse fallback (PR #33)
- Connected Telegram (test bot) and Resend; test e-mail received.

**Next steps (in order)**
1. Merge **CR-008** and the **Supabase Storage** PR.
2. Owner sets up Supabase Storage (buckets, S3 keys, Vercel settings), then a deploy, then an upload test.
3. Start the **QA agent** (phase 08):
   - test plan
   - the full automated suite against staging
   - the phase 08 TD items (see `docs/05-development/progress.md` §5, targets "phase 08")
   - the owner's real samples (voice, meetings, files)
   - `test-report.md` and `uat-signoff.md`
4. Owner runs **UAT** and reviews the privacy policy text and the provider policy links.
5. Phase 08 PR, then phase 09.

## 6. Decisions and items waiting for a change request
These go into the next CR (to be numbered **CR-008**):
- Phase 08 document edits made on fix branches:
  - `project-structure.md` (env vars, `DATABASE_URL` mode)
  - `architecture.md` (cookie note)
  - `openapi.yaml` / `api-documentation.md` ("planned" notes removed)
- DEV-98 (default-model rule, replaces DEV-30), DEV-99, DEV-100, OQ-15 (exact retry wait field, budget setting): see progress.md §3n.
- Two Vercel projects per environment (PR #26; ADR-005 wording).
- Staging migrations applied by hand until phase 09 (ADR-007 / deploy pipeline).
- File storage: Supabase Storage as an alternative to R2 (ADR-006, owner decision 2026-12-03).
- ENH-002 / DEV-101 (auto-verify, one-time-code field), DEF-018 rule (no autofill outside credentials), DEF-024 (relative reminder times).
- **CR-008 is being written** on branch `cr/008-phase08-changes`.

## 7. Backlog
`docs/backlog/v2-backlog.md`:
- **V2-001:** use the customer's own AI subscription (ChatGPT, Claude, any)
- **ENH-001:** agent confidentiality rule (owner wants it soon; needs a CR)

## 8. Notes for the next session
- **Tools:** the GitHub MCP tools are retired. Use `gh api` REST for PRs and CI (`gh` porcelain like `gh pr` fails).
- **What the Supabase connector can do:** read and write the staging project.
- **What the Vercel connector can do:** read the account but **not** the project (no logs, no project changes). Ask the owner for screenshots of Vercel Logs and Settings when needed.
- **Network:** this session's network cannot open `*.vercel.app`; follow deploys through GitHub Actions and the database.
- **Working practices:**
  - every change goes through a PR the owner squash-merges
  - agents commit and push after each step
  - run agents that work in parallel in separate git worktrees
- **Owner preferences:**
  - plain-language summaries
  - one service or step at a time
  - free tiers, no credit cards, no paid credit
  - Arabic UI
