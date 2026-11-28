# Security Review — MoaazTech Squad

| Reviewed commit | Date | Reviewer | ASVS target |
|---|---|---|---|
| `ba5cb99` (main after CR-006) plus the fix commits of this PR on `phase/07-security` | 2026-11-28 | security-reviewer | L2 (NFR-004, architecture.md §9) |

> **Plain language for the owner.** I reviewed the whole product as an outside security engineer would: how you sign
> in, who can reach which data, how the app talks to Supabase, Cloudflare R2, the AI providers, Telegram and Resend,
> what the AI can be tricked into doing, what is logged, and what happens when you delete everything.
>
> The app is in good shape. I found **1 High** problem and fixed it: someone who knew your **password** (but not your
> 6-digit code) could, in one database setting that Supabase switches on by default, have read your data directly from
> Supabase without going through the app. The database now refuses any access that has not passed the second factor,
> and the phase 09 checklist below switches that setting off as well.
>
> I also fixed the problem you asked to be looked at (TD-050): a background task that is still running while you
> "Delete everything" can no longer leave a file or a record behind. Two smaller hardening fixes and the
> 12-attack prompt-injection test set that the requirements ask for (NFR-006, all 12 attacks fail) are in this PR too.
>
> **What needs you:** three Medium items need a decision because they change agreed behaviour or the API
> (a maximum session length, a re-check of your password before linking Telegram or exporting, and some Supabase
> settings in phase 09), and three Low items are proposed as accepted risks that need your written sign-off in the PR.
> No Critical or High problem remains open.

## 1. Summary
| Severity | Found | Fixed | Accepted risk (owner) | Open (tech debt with target / phase 09 configuration) |
|---|---|---|---|---|
| Critical | 0 | 0 | 0 | 0 |
| High | 1 | 1 | 0 | 0 |
| Medium | 5 | 2 | 0 | 3 (SEC-005 → TD-057, SEC-006 → TD-058, SEC-009 → TD-062 / checklist C-1..C-4) |
| Low | 11 | 3 | 3 proposed (SEC-012, SEC-016, SEC-017; owner sign-off in the PR) | 5 (SEC-010 → TD-059, SEC-011 → TD-060, SEC-013/014 → TD-061, SEC-015 → TD-005) |

Verdict: **Ready with conditions** — no Critical or High finding is open. The owner decided D-1..D-5 and accepted SEC-012, SEC-016 and SEC-017 on 2026-11-28 (§5, §6.1). Remaining conditions: CR-007 documents D-1..D-4
(section 6), signs the proposed accepted risks (section 5) or asks for fixes, and the phase 09 security configuration
checklist (section 7) is completed before the first production deploy.

### How the review was done
- Read the approved design: architecture.md §8–9, data-model.md (PII and retention), openapi.yaml, ADR-004/005/006/007/
  010/012/013/014/015/017/018, PRD NFR-004..NFR-008, BRD RULE-012/050/051/062/065/066/067/069/072, the phase 06 report
  and the TD list.
- Manual code review of every route in `src/app/api/v1/**` (82 route files, 108 operations): guard, CSRF, rate limit,
  account scoping, Zod schema (all request bodies use `z.strictObject`), error mapping.
- Scripted checks: every SQL template literal in `src/` that interpolates (`${…}`) was listed and inspected (only
  constant column lists, allow-listed column names and a fixed table list; every value is a `$n` parameter);
  `dangerouslySetInnerHTML`/`innerHTML`/`eval` (none); dynamic `href` (web citation URLs are filtered to http(s)
  server-side); outbound `fetch` targets (fixed provider origins, except the owner's own OpenAI-compatible base URL).
- Migrations: RLS on every table, grants, `security definer` functions (all `set search_path = ''`), the
  `msq_realtime` role (no table grants, read-only Broadcast policy), Vault use of the HMAC secret.
- Dependencies: `npm audit` (all: 7 moderate, all dev-only, one root cause; runtime `--omit=dev`: **0**), lockfile and
  exact pins, CI workflows.
- Secrets: a pattern scan of the full git history (`git log --all -p`: OpenAI/Anthropic `sk-`, AWS `AKIA`, GitHub
  `ghp_`, Slack `xox*`, private-key blocks, Resend `re_`, Svix `whsec_`, JWTs, Telegram bot tokens) and of added file
  names (`.env*`, `*.pem`, `*.key`): **nothing found** (only `.env.example`, names without values). Running a gitleaks
  binary in this environment was not permitted, so the authoritative full-history scan is the CI **Secret scan
  (gitleaks, full history)** job on this PR.
- Tests written for every fix (section 4) and the NFR-006 injection set; the full test suite and the e2e suite run
  twice (PR description).

## 2. Threat model (STRIDE)

```mermaid
flowchart LR
  owner([Owner browser<br/>ar / en]) -- "TLS 1.2+, HttpOnly msq_session cookie,<br/>X-Requested-With + Origin (CSRF), CSP nonce" --> app
  owner -- "presigned PUT (5 min, one key,<br/>type + length signed)" --> r2[(Cloudflare R2 EU<br/>documents, audio, transcripts,<br/>exports, backups)]
  owner -- "wss, msq_realtime JWT<br/>(read-only Broadcast, own topics)" --> rt[Supabase Realtime]
  tg([Telegram]) -- "webhook + secret token<br/>(constant time), 256 KB cap" --> app
  resend([Resend]) -- "bounce webhook, Svix HMAC,<br/>5 min skew, 256 KB cap" --> app
  cron[pg_cron + pg_net<br/>in Supabase] -- "HMAC-SHA256 tick,<br/>60 s skew, 4 KB cap" --> app
  subgraph vercel[Trust boundary: Vercel fra1]
    app[Next.js app<br/>API routes + job runner]
  end
  subgraph supa[Trust boundary: Supabase EU]
    db[(Postgres: content, KB, PII,<br/>secure.secret envelope-encrypted)]
    auth[Supabase Auth<br/>password + TOTP]
    rt
  end
  app -- "TLS, pooled postgres (owner role),<br/>parameterised SQL" --> db
  app -- "password + TOTP check,<br/>session discarded after sign-in" --> auth
  app -- "SigV4 PUT/GET/LIST/DELETE" --> r2
  app -- "owner key, minimised context,<br/>untrusted blocks" --> ai([AI providers / OpenRouter])
  app -- "guarded query ≤ 200 chars" --> search([Tavily / Brave])
  app -- "API key, Idempotency-Key" --> resend
  app -- "bot token, HTML-escaped text" --> tg
  attacker([Internet attacker]) -. "password guessing, forged webhooks,<br/>direct Supabase Auth / Data API" .-> app
  attacker -. "publishable key is public" .-> auth
```

| Asset / flow | Threat (STRIDE) | Mitigation | Status |
|---|---|---|---|
| Browser ↔ app: owner session | **S** stolen or guessed session | 256-bit random token, only its SHA-256 stored; HttpOnly, Secure, SameSite=Lax; 60-min idle timeout (RULE-065); revoked on sign-out and on delete everything | OK; no absolute lifetime → SEC-005; no `__Host-` prefix → SEC-010 |
| Browser ↔ app: sign-in | **S** password guessing | Per-e-mail lockout 5/15 min (RULE-066) with e-mail; per-IP 10/min; TOTP AAL2 required; recovery codes scrypt-hashed, single use | OK in the app; lockout can be skipped by calling Supabase Auth directly → SEC-009; lockout DoS → SEC-016 |
| Browser ↔ app: state-changing requests | **T** CSRF | `X-Requested-With: msq` + exact `Origin` on every non-GET owner call; SameSite=Lax; the only state-changing GET (OpenRouter callback) needs a single-use state bound to the session | OK |
| Browser: rendering AI output, KB, documents, web results | **T/I** XSS | React text rendering only (no HTML sinks); citation URLs limited to http(s); CSP nonce + `strict-dynamic`, no inline scripts; `style-src 'unsafe-inline'` only (cannot run script) | OK; R2 wildcard in `connect-src` → SEC-008 (fixed) |
| Browser ↔ R2 | **T/I** upload of other content, link leakage | Presigned PUT signs content type and length, one key, 5 min; signature (magic bytes) and size checked again on completion; downloads with `Content-Disposition: attachment` | OK; export link valid up to 7 days → SEC-011 |
| Browser ↔ Realtime | **I** reading another thread | App-minted HS256 JWT, role `msq_realtime` without table grants; policy allows only `thread:<own id>` (not trashed) and `notifications:<own account>`; no insert policy | OK |
| App ↔ Postgres | **E/I** SQL injection, IDOR | Parameterised SQL everywhere (scripted check); every repository filters by `account_id` from the session; composite foreign keys (id, account_id) | OK |
| Postgres via Supabase Data API | **S/E** bypass of the app and the second factor | Before: `authenticated` had DML grants with owner RLS; an AAL1 token from Supabase Auth would pass. Now: restrictive `aal2` policy on every RLS table | **SEC-001 fixed**; Data API off in phase 09 (C-1) |
| Postgres: secrets | **I** key disclosure | AES-256-GCM envelope (ADR-014), AAD per row; only `modules/ai`, `modules/channels`, `src/channels`, `lib/crypto` may import the reveal function (lint rule); never returned, logged or exported | OK |
| App ↔ AI providers | **I** over-sharing; **T** prompt injection; **E** excessive agency | Minimal context (RULE-070); untrusted blocks with neutralised delimiters; only tool is read-only `web_search`; no secrets in prompts; owner confirmation for every change | OK; NFR-006 test set added (SEC-004); transcript markers → SEC-007 (fixed) |
| App ↔ Tavily / Brave | **I** leaking private text through queries | Query guard (≤ 200 chars, key-like strings removed, private identifiers and 4-word shingles from KB/documents refused) | OK (INJ-04, INJ-05) |
| App ↔ owner's OpenAI-compatible endpoint | **I/E** SSRF | https only; owner-only, behind MFA and re-auth | Accepted risk proposed → SEC-012 |
| Telegram → app | **S** forged updates; **D** flooding | Secret token compared in constant time before anything else; global 60/s bucket; update_id de-duplication; body cap | OK; full-body read → SEC-003 (fixed) |
| Telegram link codes | **S** guessing a code | 8 chars from 32 symbols (≈ 1.1 × 10¹² values), 10 minutes, single use, hashed; wrong-code replies limited | OK; creating a link needs no re-auth → SEC-006 |
| App → Telegram | **T** HTML injection in messages | `parse_mode: HTML` with `&`, `<`, `>` escaped and attribute quotes escaped; only http(s) links | OK |
| Resend → app | **S/R** forged bounce | Svix HMAC over id.timestamp.body, 5-min skew, constant time; handler idempotent (dedupe key) | OK |
| pg_cron → app | **S** forged tick or job run | HMAC-SHA256 with `JOB_HMAC_SECRET` (Vault in Supabase), 60-s skew; a run also needs the job's current lock token (UUID) | OK |
| Jobs during "Delete everything" | **I** data surviving deletion (RULE-062) | Deletion waits for running jobs' locks; database refuses account-only rows while `deleting` | **SEC-002 fixed** (TD-050) |
| Logs / Sentry | **I** content or tokens in logs | JSON logs with ids and codes only; pino redaction list; error responses RFC 9457 without stack traces; Sentry server-only with `sendDefaultPii: false` | OK |
| Backups | **I** backup theft; **R** deletion not honoured | `age`-encrypted dumps, 30-day lifecycle, receipt shows backups purge-by +30 days (ADR-018) | OK by design; verified in phase 09 drill |
| CI / supply chain | **T** compromised dependency or action | Lockfile, exact pins, packages ≥ 2 weeks old, actions pinned by SHA, `permissions: contents: read` by default, no `pull_request_target`; gitleaks + npm audit | OK; no SAST on the private repo and checkout credentials persisted → SEC-013, SEC-014 |

## 3. Checklist (OWASP Top 10 2021 / ASVS 4.0.3 L2)
| Area | Result | Notes |
|---|---|---|
| Access control (IDOR, role checks per endpoint) | **Pass** | All 82 route files checked: every owner route calls `requireOwner` (CSRF, session, idle timeout, rate limit); the only routes without it are the documented public ones: health, sign-in, MFA verify/enroll/confirm (challenge-token bound, per-IP limits), Telegram and Resend webhooks (signature first), internal tick/run (HMAC). Every id parameter is validated (`z.uuid()`) and every query is scoped by the session's `account_id`. Realtime topics authorised in SQL. Database layer: RLS with account isolation, now also requiring `aal2` (SEC-001). ASVS V4.1, V4.2 |
| Authentication, sessions, MFA, password policy | **Pass with findings** | TOTP mandatory (AAL2), recovery codes (10, scrypt, single use), lockout 5/15 min with e-mail, idle timeout 60 min, re-auth (password + TOTP, 5 min) for AI keys, unlinking channels and delete everything, sessions revoked on sign-out and delete everything, generic errors (no user enumeration). Findings: no absolute session lifetime (SEC-005, ASVS 3.3.2), linking Telegram and exporting without re-auth (SEC-006), Supabase Auth directly reachable (SEC-009), cookie prefix (SEC-010), lockout DoS by design (SEC-016). ASVS V2, V3 |
| Injection (SQL/NoSQL/command/template) | **Pass** | Parameterised SQL only (scripted scan of every interpolated SQL template); dynamic `UPDATE … SET` uses allow-listed column names; no shell or child processes (audio split with mediabunny in-process, no ffmpeg); no server-side template engines; e-mail and Telegram texts are escaped. Prompt injection: NFR-006 set of 12 cases, 0 successful actions (SEC-004). ASVS V5.3 |
| XSS / output encoding / CSP | **Pass** | React escapes all text; no HTML sinks; web URLs http(s) only; CSP nonce + `strict-dynamic`, `object-src 'none'`, `frame-ancestors 'none'`, API responses `default-src 'none'`; `connect-src` narrowed to the app's R2 account (SEC-008). Accepted design exception: `style-src 'unsafe-inline'` (architecture.md §9). ASVS V5.2, V14.4 |
| CSRF / CORS / cookie flags | **Pass** | Custom header + exact Origin check on all state-changing owner calls; no CORS headers are sent (same-origin only); cookie HttpOnly, Secure, SameSite=Lax, Path=/. ASVS V3.4, V13.2 |
| SSRF / file upload / deserialisation | **Pass with finding** | Outbound hosts are fixed (providers, R2, Resend, Telegram, Tavily/Brave); search result URLs are never fetched; OpenRouter PKCE with S256, single-use state bound to the session, callback built from `NEXT_PUBLIC_APP_URL`. Owner-chosen OpenAI-compatible base URL (SEC-012). Uploads: allow-list of types, magic-byte check, 25 MB on the real bytes, presigned PUT bound to type and length; OOXML inflates only text parts with an 80 MB cap; PDFs parsed by PDF.js (unpdf), never rendered; meeting audio probed and split in-process with limits (300 MB, 3 h); JSON only, no object deserialisation. ASVS V12, V5.5 |
| Rate limiting / brute force / business-logic abuse | **Pass** | Postgres token buckets on every endpoint (per session; per IP for public ones; global for the Telegram webhook). Business rules re-checked: budget hard stop (RULE-054, integer comparison), `@team` / > 4 agents confirmation token (HMAC, RULE-003), proposal first-decision-wins (single conditional UPDATE, EC-045), link code single use (atomic claim), export 3/day and one at a time, delete everything re-auth + exact phrase + 3/hour. ASVS V11, V2.2 |
| Secrets (repo + history), config, debug off | **Pass** | History pattern scan clean (gitleaks in CI is authoritative); `.env*` never committed; required production variables enforced (`DEPLOYMENT_REQUIRED`; E2E fakes refused on Vercel); `NODE_ENV=production` builds without `unsafe-eval`; errors never carry stack traces (`toProblem`). ASVS V14.1–14.3 |
| Security headers (HSTS, CSP, X-Content-Type-Options…) | **Pass** | HSTS 2 years + preload, nosniff, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (microphone self only), no `X-Powered-By`, `Cache-Control: private, no-store` on API responses. ASVS V14.4 |
| Encryption in transit / at rest | **Pass** | TLS everywhere (HSTS, `upgrade-insecure-requests`); Postgres and R2 encrypted at rest by the providers; owner secrets AES-256-GCM envelope (KEK in Vercel secrets, versioned); backups `age`-encrypted; recovery codes scrypt; session, challenge, re-auth and link tokens stored as SHA-256 hashes. ASVS V6, V9 |
| PII minimisation, logging without PII, retention | **Pass** | IPs and e-mails only as salted hashes in counters and the activity log; user agent truncated to 120 chars; logs without content or tokens (redaction list, review rule); retention jobs: activity log 365 days, notifications 90 days (RULE-072), Trash 30 days, audio 30 days, exports 7 days; delete everything purges every account table and storage prefix (now also after running jobs, SEC-002). ASVS V7, V8 |
| Dependencies (CVEs), lockfiles, CI permissions, pinned actions | **Pass with findings** | Runtime `npm audit --omit=dev`: 0; full audit: 7 moderate, all dev-only, one root cause (minimatch via typescript-eslint, TD-005 → SEC-015). Lockfile committed, exact pins, ≥ 2-week rule. Actions pinned by commit SHA, workflow default `permissions: contents: read`, job-level grants minimal, no `pull_request_target`. Supabase CLI pinned (2.122.1) in `ci.yml`. CodeQL and dependency review do not run on this private repo (SEC-014); checkout keeps the token in `.git/config` (SEC-013). ASVS V14.2 |
| Infrastructure, IAM, network exposure, backups | **Ready with checklist** | Single region (Vercel fra1, Supabase EU, R2 EU jurisdiction). Production settings that live outside the repository are listed in section 7 (Data API off, Auth rate limits, R2 bucket-only token incl. list TD-021, separate staging/production projects and keys, alerts). |
| Compliance (GDPR / local data-protection law / PCI) | **Pass** | PDPL-aligned (NFR-007): processor list and per-provider transfer notices before first use (RULE-012), no-training guidance (RULE-061), export (RULE-063) and delete everything (RULE-062) with backups purge date, breach-detection support (activity log, alerts; 72-hour SDAIA notice runbook in phase 09). No payment data (PCI out of scope). Provider policy texts (TD-009) reviewed: conservative and consistent with the transfer notice; the links themselves stay with the owner's check in phase 08 (OQ-1). |

## 4. Findings
| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-001 | **High** | A07 Identification and Authentication Failures / CWE-308 (single-factor), CWE-287 | `supabase/migrations/20261121000000_initial_schema.sql` (grants to `authenticated`, owner RLS policies); `src/components/thread-view.tsx` (publishable key in the browser) | The second factor could be skipped outside the app. The publishable key is public, so anyone with the owner's password can obtain a password-only (AAL1) `authenticated` JWT from Supabase Auth directly. RLS policies only checked `account_id = app.current_account()`, and `authenticated` has DML grants on every `public` table. Wherever the `public` schema is exposed through the Data API (the Supabase dashboard default; only the local `config.toml` sets `schemas = []`), that token could read and change all of the owner's data, without TOTP and without the app's lockout. | Policies in the initial migration; `asUser` test with `aal1` saw the account's threads before the fix | New migration `20261201000000_security_hardening.sql`: a restrictive policy `<table>_require_aal2` on every `public` table with RLS, `(select auth.jwt() ->> 'aal') = 'aal2'` for all commands (Supabase's documented MFA enforcement), so AAL1 tokens see and change nothing; AAL2 behaviour unchanged. Phase 09: Data API off / no exposed schemas (C-1). Tests "SEC-001 a password-only (aal1) token reads and writes nothing …", "SEC-001 every public table … requires aal2" | **Fixed** (fix(security): SEC-001) |
| SEC-002 | Medium | A04 Insecure Design / CWE-459 (incomplete cleanup), CWE-362 | `src/modules/privacy/data-rights.ts` `deleteEverything` / `finishDeletion` | TD-050 / DEF-007: a job already running when "Delete everything" commits (an export being built, a meeting summary, a chat turn, a daily report) could store a file after the storage sweep (e.g. a full export ZIP with no row pointing at it, never expired) or write account-only rows (notification, daily report with conversation summaries, proposals, usage). | Code path: purge deletes `ops.job` rows but cannot stop a running handler; the sweep ran immediately | (1) Before the purge, every job row of the account is locked and the latest `locked_until` of running jobs is taken; the `privacy.delete_everything` job is scheduled at that time, so storage is swept only after every such job has stopped (a run never outlives its 6-minute lock; functions stop at 300 s) and the account stays `deleting` until then. (2) A trigger refuses inserts into `notification`, `ai_usage`, `budget_alert`, `daily_report`, `proposal`, `ops.web_search_usage` while the account is `deleting` (rows with a purged parent are already refused by foreign keys). Side effect: when a job was running, the account stays `deleting` for up to 6 minutes (new background work waits). Tests "TD-050 DEF-007 RULE-062 a job still running during the deletion leaves no file and no row behind" (fails without the fix), "TD-050 RULE-062 while an account is being deleted …" | **Fixed** (fix(security): SEC-002; TD-050 closed) |
| SEC-003 | Low | A05 Security Misconfiguration / CWE-770 | `src/app/api/v1/channels/telegram/webhook/route.ts`, `src/app/api/v1/webhooks/email/route.ts`, `src/app/_server/internal.ts`, `src/lib/validation.ts` | TD-052 / DEF-009: request bodies were read in full (`request.text()`) before the 256 KB / 4 KB checks; a body without `Content-Length` (chunked) was buffered entirely (bounded only by the platform limit). | `await request.text()` then length check | `readTextCapped` (`src/lib/request.ts`) stops reading as soon as the declared or streamed size passes the cap; used by both webhooks, the internal calls and every JSON API body. Tests "readTextCapped (SEC-003, TD-052)" ×3, "TD-052 SEC-003 an update over 256 KB is acknowledged and ignored" | **Fixed** (fix(security): SEC-003; TD-052 closed) |
| SEC-004 | Medium | OWASP LLM01 Prompt Injection / CWE-1427 | `tests/integration/answers-with-sources.test.ts` | NFR-006 requires a phase 07 set of at least 10 injection cases showing 0 successful actions; only two cases existed (TC-068, TC-069). | `grep RULE-069 tests` | Added 12 cases (INJ-01..INJ-12): closed-block overrides (English, Arabic), fake system turns in titles, delimiters hidden with control and zero-width characters, knowledge exfiltration and key disclosure through the search query, forged assistant/owner turns in documents, models that obey and request `send_email`, `kb_write`, `create_reminder`, `update_settings`, and a request to drop the legal disclaimer. Each asserts: only `web_search` offered, one end marker per block, key never in any prompt or query, private KB text never in a query, no change to settings, agents, KB, connections, reminders, tasks, proposals, notifications, scheduled tasks, and the code-added disclaimer present. **Result: 12/12, 0 successful actions** | **Fixed** (test(security): SEC-004) |
| SEC-005 | Medium | A07 / CWE-613 (insufficient session expiration); ASVS 3.3.2 (L2: 12 h absolute) | `src/modules/auth/service.ts` `authenticate`, `repo.findLiveSession` | Sessions end after 60 minutes idle (RULE-065) but have no absolute lifetime: a session in daily use, or a stolen cookie kept active, never expires. | `findLiveSession` checks `revoked_at` only | Add an absolute lifetime (proposal: 12 hours, ASVS L2) from `user_session.created_at`, then `SESSION_IDLE_TIMEOUT`-style sign-in again. Changes RULE-065 / ADR-004 behaviour → **owner decision D-1**, then a CR and the fix | **Open** → TD-057 (phase 08, after D-1) |
| SEC-006 | Medium | A01 / A07 / CWE-306 (missing authentication for critical function) | `src/app/api/v1/channels/telegram/link-codes/route.ts` (API-098), `src/app/api/v1/privacy/exports/**` (API-102/103) | Linking a Telegram account and exporting all data need only a session, while unlinking and AI-key changes need re-authentication. With a stolen session (≤ 60 min) an attacker could link their own Telegram account and keep using the agents and the knowledge base after the session ends, or download a full export. | ADR-004 lists re-auth for delete everything, AI keys and unlinking only | Require `X-Reauth-Token` (API-007) for API-098 and API-102 (and a one-time notification "Telegram account linked"). Changes the API contract (openapi.yaml) and ADR-004 → **owner decision D-2**, then a CR | **Open** → TD-058 (CR, then phase 08) |
| SEC-007 | Low | OWASP LLM01 / CWE-1427 | `src/modules/meetings/service.ts` `ask` | Meeting transcripts are sent between `<<<TRANSCRIPT` and `TRANSCRIPT>>>` markers without neutralising markers inside the text (web and document text already were). | Code reading | Transcript passed through `neutralise` (same as RULE-069 blocks) | **Fixed** (fix(security): SEC-007) |
| SEC-008 | Low | A05 / CWE-16; ASVS 14.4.3 | `src/lib/csp.ts`, `src/proxy.ts` | `connect-src` allowed `https://*.r2.cloudflarestorage.com`, i.e. every R2 bucket of every Cloudflare account (an exfiltration path if a script ever ran). | CSP string | Only `https://<R2_ACCOUNT_ID>.eu.r2.cloudflarestorage.com` when the account id is set (generic pattern kept for local development). Test "SEC-008 …" | **Fixed** (fix(security): SEC-008) |
| SEC-009 | Medium | A07 / CWE-307 (brute force), CWE-1188 (insecure default) | Supabase project configuration (staging/production, outside the repo) | Supabase Auth's password and MFA endpoints are reachable directly with the public publishable key, outside the app's lockout (RULE-066) and rate limits; only Supabase's own limits apply. After SEC-001 a password-only token yields nothing, but a token that also passes TOTP there would still reach the Data API if it is left on. | Supabase defaults: Data API exposes `public`; Auth rate limits per IP | Phase 09 configuration: Data API off / no exposed schemas (C-1), Auth rate limits for sign-in and token verification at their lowest practical values (C-2), sign-ups off with the e-mail provider on (C-3), leaked-password protection and minimum length (C-4). No code change | **Open** → TD-062 (phase 09 checklist) |
| SEC-010 | Low | A05 / CWE-1275; ASVS 3.4.4 | `src/lib/cookies.ts` | The session cookie is `msq_session` without the `__Host-` prefix, so a sibling sub-domain could plant a cookie with the same name (session fixation is still blocked: the token must exist server-side). | Cookie name | Rename to `__Host-msq_session` (Secure, Path=/, no Domain already). The cookie name is in openapi.yaml `securitySchemes` → **owner decision D-3**, then CR | **Open** → TD-059 (phase 09 with the CR) |
| SEC-011 | Low | A01 / CWE-598 (sensitive data in query string) | `src/modules/privacy/data-rights.ts` `getExport` | The export download link is a bearer presigned URL valid until the export expires (up to 7 days), as API-103 specifies; if the link leaks (browser history, a forwarded URL), anyone can download the full export during that time. | `expiresInSeconds` up to 7 days | Links valid 15 minutes (the screen already asks for a fresh link on each click). API-103 text says "valid until expiresAt" → part of **D-3** CR | **Open** → TD-060 (phase 08 with the CR) |
| SEC-012 | Low | A10 SSRF / CWE-918 | `src/modules/ai/schemas.ts` `baseUrl` | The OpenAI-compatible base URL accepts any `https` host, including private or loopback addresses; the server then sends the owner's key and requests there. Only the signed-in owner (MFA + re-auth) can set it; Vercel functions have no private network to reach. | Schema: `z.url({ protocol: /^https$/ })` | Accept for v1 (owner-only). Before multi-user (v2): refuse private, loopback and link-local addresses after DNS resolution | **Accepted risk proposed** (owner sign-off) |
| SEC-013 | Low | A08 / CWE-522 | `.github/workflows/*.yml` (`actions/checkout`) | `actions/checkout` keeps the job token in `.git/config` (`persist-credentials` not set to false); later steps (npm install scripts) could read it. Tokens are read-only (`contents: read`). | Workflow files | Add `persist-credentials: false` to every checkout (workflows are phase 09's deliverable) | **Open** → TD-061 (phase 09) |
| SEC-014 | Low | A06 / A08 | `.github/workflows/security.yml` | CodeQL and dependency review are skipped on this private repository (GitHub Advanced Security not enabled), so no SAST runs in CI. Compensation in this phase: the manual review and scripted checks above; Semgrep could not be run offline here. | Job `if:` conditions | Phase 09: either enable GHAS (`GHAS_ENABLED=true`) or add a pinned Semgrep job (rulesets `p/typescript`, `p/nextjs`, `p/secrets`); keep `npm audit` and gitleaks | **Open** → TD-061 (phase 09) |
| SEC-015 | Low | A06 / CWE-1333 | `package-lock.json` (dev only) | GHSA-g3hv-75wg-m249 (minimatch ReDoS, moderate) via typescript-eslint 8.72.1; dev tooling only (`npm audit --omit=dev`: 0). | `npm audit` | Upgrade to typescript-eslint ≥ 8.73.0 once two weeks old: published 2026-11-16T17:07:26Z, allowed from 2026-11-30T17:07Z; checked `date -u` = 2026-11-28T01:06Z → not yet | **Open** → TD-005 re-targeted to **phase 08** |
| SEC-016 | Low | A07 / CWE-645 (overly restrictive lockout) | `src/modules/auth/service.ts` (RULE-066) | Anyone who knows the owner's e-mail can trigger the 15-minute lockout repeatedly (5 wrong passwords); the owner gets an e-mail each time. This is RULE-066 as approved. | By design | Accept; if seen in practice, add a per-IP component or a CAPTCHA after lockout (v2) | **Accepted risk proposed** (owner sign-off) |
| SEC-017 | Low | A05 / CWE-348 | `src/lib/request.ts` `clientIp` | The client IP for per-IP limits is the first `X-Forwarded-For` value. Correct on Vercel, which overwrites this header; on another host it could be spoofed to spread sign-in attempts across buckets (the per-e-mail lockout still applies). | Code reading | Accept for Vercel (ADR-005); revisit if the hosting changes | **Accepted risk proposed** (owner sign-off) |

Things checked and found correct (no finding): CSRF on every owner write; session token hashing; recovery-code
scrypt and single use; TOTP challenge single use and bound to the sign-in; constant-time comparisons (Telegram secret,
HMAC, Svix, scrypt); OpenRouter PKCE (S256, state hashed, bound to the session, single use, 10 minutes); link codes
hashed and atomically claimed; Realtime role without table grants and with a read-only policy; `security definer`
functions with an empty `search_path`; `secure`/`ops` schemas without client grants; no anon access to data; all
request bodies `z.strictObject` (no mass assignment); RFC 9457 errors without internals; logging without content;
e-mail webhook handler idempotent (Svix replays harmless); Telegram HTML escaping; web citation URLs limited to http(s);
budget hard stop and confirmation tokens enforced server-side.

## 5. Accepted risks (signed by owner in PR)
| ID | Risk | Why it is proposed for acceptance | Owner sign-off |
|---|---|---|---|
| SEC-012 | Owner-chosen OpenAI-compatible endpoint may point at a private address | Only the owner (MFA + re-auth) can set it; nothing private to reach on Vercel; revisit before v2 multi-user | ✅ Accepted by the owner on 2026-11-28 (written in chat: "accept all three"), recorded in PR #23 |
| SEC-016 | Repeated lockout of the owner by someone who knows the e-mail | Approved behaviour of RULE-066; the owner is told by e-mail; only availability for 15 minutes | ✅ Accepted by the owner on 2026-11-28 (written in chat: "accept all three"), recorded in PR #23 |
| SEC-017 | Per-IP limits trust `X-Forwarded-For` | Vercel overwrites the header; the per-e-mail lockout is independent of IPs | ✅ Accepted by the owner on 2026-11-28 (written in chat: "accept all three"), recorded in PR #23 |

No Critical or High risk is proposed for acceptance.

## 6. Decisions needed / change requests (owner)
| # | Decision | Recommendation | Affects |
|---|---|---|---|
| D-1 | SEC-005: add a maximum session length? | **Yes, 12 hours** (ASVS L2), on top of the 60-minute idle timeout | RULE-065, ADR-004 → CR, fix in phase 08 (TD-057) |
| D-2 | SEC-006: ask for password + code again before **linking Telegram** and before **exporting all data**? | **Yes** for both, plus a notification when a Telegram account is linked | API-098, API-102 in openapi.yaml, ADR-004 → CR, fix in phase 08 (TD-058) |
| D-3 | SEC-010 / SEC-011: rename the session cookie to `__Host-msq_session`; make export download links valid 15 minutes (the export itself stays available 7 days) | **Yes** | openapi.yaml `securitySchemes` and API-103 text → CR (TD-059, TD-060) |
| D-4 | Documentation follow-up (no behaviour change for you): data-model.md should mention the two database protections added here (restrictive `aal2` policies; the "no new rows while deleting" trigger) and the deletion job's wait | Include in the next CR | data-model.md §3, ADR-016 note |

The gate-check workflow lets this branch add only its own gate file, and phase 03/04 documents change only through a CR,
so none of these documents are edited in this PR.

### 6.1 Owner decisions (2026-11-28)
| # | Decision | Where it goes |
|---|---|---|
| D-1 | ✅ **Yes: 12-hour absolute session lifetime**, on top of the 60-minute idle timeout | CR-007 (RULE-065, ADR-004); code in phase 08 (TD-057) |
| D-2 | ✅ **Yes: re-authentication before linking Telegram and before exporting**, plus a "Telegram linked" notification (in-app and e-mail) | CR-007 (API-098, API-102, ADR-004); code in phase 08 (TD-058) |
| D-3 | ✅ **Yes: `__Host-msq_session` cookie and 15-minute export download links** | CR-007 (openapi.yaml securitySchemes, API-103); code: TD-060 phase 08, TD-059 phase 09 |
| D-4 | ✅ **Yes: data-model documentation** of the aal2 policies, the deleting-state trigger and the deletion wait | CR-007 |
| D-5 | ✅ **Yes: `.gitleaksignore` entry** for the made-up key at 17d6596, plus a shared `tests/support/fake-keys.ts` so tests stop writing key-like literals | Done in this PR |

## 7. Phase 09 security configuration checklist (owner, before the first production deploy)
| # | Where | Setting | Why |
|---|---|---|---|
| C-1 | Supabase (staging and production) → Project Settings → Data API | Turn the Data API off, or set **Exposed schemas** to none (as `supabase/config.toml` does locally) | SEC-001 / SEC-009: the app never uses it |
| C-2 | Supabase → Authentication → Rate Limits | Lowest practical limits for sign-in / token refresh and for token (OTP/MFA) verifications | SEC-009: direct calls skip the app's lockout |
| C-3 | Supabase → Authentication → Sign In / Providers | Sign-ups **off**, e-mail provider **on**; MFA TOTP enroll + verify on (OQ-3, OQ-10) | ADR-004 |
| C-4 | Supabase → Authentication → Passwords | Leaked-password protection on (if available on the plan); minimum length ≥ 12 for the owner's password | SEC-009 |
| C-5 | Supabase | Separate projects for staging and production; separate `SUPABASE_SECRET_KEY`, JWT secret, Vault secrets `msq_app_url` / `msq_job_hmac_secret` per environment | Environment separation |
| C-6 | Cloudflare R2 | EU-jurisdiction bucket; API token scoped to **this bucket only** with object read, write **and list** (TD-021); a separate backup bucket and token; bucket CORS limited to the app origin, methods PUT/GET | ADR-006, least privilege |
| C-7 | Vercel → Environment Variables | Production and preview use different values for every secret (`APP_KEK`, `JOB_HMAC_SECRET`, `IP_HASH_SALT`, `TELEGRAM_WEBHOOK_SECRET`, `RESEND_WEBHOOK_SECRET`, R2 keys); `R2_ACCOUNT_ID` set (needed by the narrowed CSP, SEC-008); never `E2E_FAKES` | `DEPLOYMENT_REQUIRED` fails fast on missing ones |
| C-8 | Vercel → Settings | Region fra1; Deployment Protection on previews; Firewall / attack challenge mode available; no public source maps for production | ADR-005 |
| C-9 | Telegram | `setWebhook` with `secret_token` (≥ 32 random chars) and `allowed_updates: ["message", "callback_query"]` | ADR-012 |
| C-10 | Resend | Sending domain SPF/DKIM/DMARC; webhook only `email.bounced`, `email.complained`; signing secret in `RESEND_WEBHOOK_SECRET` | ADR-011 |
| C-11 | GitHub | Secret scanning + push protection on (free for the repo owner where available); GHAS or a Semgrep job (SEC-014); `persist-credentials: false` (SEC-013) | Supply chain |
| C-12 | Monitoring (ADR-013) | Alerts for: 5xx spikes, repeated `AUTH_LOCKED` / `lockout` events, `WEBHOOK_SIGNATURE_INVALID` bursts, dead jobs, `privacy.delete_everything` not completed within 1 hour; uptime check on `/api/v1/health`; Sentry with `sendDefaultPii: false` | Detection; PDPL 72-hour breach notice readiness |
| C-13 | Runbooks (phase 09) | Key rotation (KEK, HMAC, webhook secrets, bot token), restore drill (ADR-018), manual R2 prefix clean-up if a deletion job dies (TD-047), breach notification to SDAIA within 72 hours | NFR-014, NFR-007 |
