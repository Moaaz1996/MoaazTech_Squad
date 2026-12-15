# Security Review — MoaazTech Squad

| Reviewed commit | Date | Reviewer | ASVS target |
|---|---|---|---|
| `ba5cb99` (main after CR-006) plus the fix commits of this PR on `phase/07-security` | 2026-11-28 | security-reviewer | L2 (NFR-004, architecture.md §9) |
| CR-016 slice A5 (ENH-009, optional second factor): `786088b`..`fdc7e0a` on `feat/ENH-009-optional-mfa` plus the fix commit of this review; see §8 | 2026-12-15 | security-reviewer | L2 (NFR-004 as amended by CR-016) |
| CR-017 slices B1/B2 (e-mailed code, authenticator switch): `533428c`, `6be8629` on `feat/ENH-009-optional-mfa` plus the SEC-027 fix commit; see §9 | 2026-12-15 | security-reviewer | L2 (NFR-004 as amended by CR-017) |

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

**CR-016 slice A5 (optional second factor), 2026-12-15:** separate review in §8, verdict **pass with conditions**;
SEC-018..SEC-026 (no Critical or High; SEC-020, SEC-021, SEC-024 fixed; conditions A5-C1..A5-C5).

**CR-017 slices B1/B2 (e-mailed code, authenticator switch), 2026-12-15:** re-review in §9, verdict **pass with
conditions**; SEC-027 (Medium, fixed), SEC-028..SEC-030 (Low, open); SEC-018, SEC-020, SEC-021, SEC-023, SEC-024,
SEC-026 closed or superseded; SEC-019, SEC-022, SEC-025 open (conditions B-C1..B-C5).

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

## 8. CR-016 slice A5 review: optional second factor (2026-12-15)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| `git diff origin/main..feat/ENH-009-optional-mfa` (`786088b`, `83e6ab4`, `fdc7e0a`), plus fix commit `fix(auth): SEC-020 SEC-021 SEC-024 …` of this review | 2026-12-15 | security-reviewer (phase 07 agent) | L2 (NFR-004 as amended by CR-016) | CR-016 §3.5 and §8 row **A5-review**: must pass before A5 is merged |

> **Plain language for the owner.** You asked for a switch that turns the 6-digit code off. The code that does this is
> careful: the switch can only be changed by the server, turning it off needs your password **and** a current code,
> your other sessions are signed out, your recovery codes are deleted, you get an e-mail, and the database protection
> I added in November (SEC-001) is untouched. I found **no Critical or High problem**.
>
> I fixed three things in this branch: (1) in some failure cases, or if someone with your password set up their own
> authenticator directly at Supabase while the code is off, you could never turn the code back on; the app now cleans
> that up. (2) Turning the code **on** now also sends you an e-mail (security standards ask for an alert on every change
> to how you sign in, and while the code is off, someone with your password could turn it on with **their** phone and
> lock you out). (3) The privacy page no longer says that every sign-in needs a code.
>
> **What needs you:** with the code off, **your password is your only protection**. You accept that as a choice
> (SEC-018), and before you turn it off on staging or production three Supabase settings from the phase 09 checklist
> must be done (SEC-019). The app has no "change password" screen although the alerts tell you to change it (SEC-022).
> Details and the decisions are in §8.6.

**Verdict: PASS WITH CONDITIONS.** No Critical or High finding. Merging A5 is safe once the conditions in §8.6 are
accepted; the code with the factor **on** (the default) is as strong as before.

### 8.1 Scope and method

Scope (CR-016 §3.5, §7 Q-11..Q-14, §8 row A5-review; ADR-004 and ADR-016 amendments CR-016; RULE-088; NFR-004):
password-only sign-in and re-authentication when the factor is off; API-117 (turn off), API-118/API-119 (turn on);
`app_user.second_factor_enabled` and the replaced `app_user` grants; `ops.auth_challenge.purpose/session_id`; the
`aal2` policies and the Realtime token (TC-317); session revocation; rate limits and lockout; CSRF; enumeration and
timing; races and partial failure between Supabase Auth and our database; logging; the UI that sends the requests;
the developer's seven open risks.

Method:
- Line-by-line review of the 45 files in the diff, in particular `src/modules/auth/service.ts`, `repo.ts`,
  `supabase-auth-provider.ts`, the three new routes, `sign-in/route.ts`, `reauthenticate/route.ts`,
  `src/modules/privacy/account-data.ts`, the migration `20261215000000_optional_second_factor.sql`, and the tests.
- Grants and functions: every `grant`/`revoke`, `security definer` function and trigger in `supabase/migrations/*.sql`
  checked for another path that writes `app_user` (anon, `authenticated`, `msq_realtime`, `service_role`, RPC,
  triggers). Every SQL statement in `src/` that writes `app_user` listed (`owner-setup.ts` insert, `repo.ts`
  `updateDisplayName` and `setSecondFactorEnabled`, `account-data.ts` purge): all run on the server connection as the
  database owner.
- Supabase Auth behaviour checked in the current GoTrue source through Context7 (`/supabase/auth`, `internal/api/mfa.go`,
  `models/sessions.go`, `api.go`, read 2026-12-15): un-enrolling a **verified** factor needs a session at AAL2 (422
  `insufficient_aal`) and downgrades the user's sessions to AAL1; **enrolling a new factor while a verified one exists
  needs AAL2** (403 `insufficient_aal`); the friendly name must be unique per user; expired unverified factors are
  deleted at the next enrolment (`FactorExpiryDuration`); a successful verify issues a new AAL2 access token for the
  same session; the admin API offers `DELETE /admin/users/{id}/factors/{factorId}` with the secret key.
- Tests: the developer's tests read and run; new regression tests written for each fix (each fails without it).
- Secret scan of the added lines (key patterns as in §1): nothing. No dependency changes.

```mermaid
flowchart LR
  owner([Owner browser]) -- "API-002 password<br/>(off: session cookie at once)" --> app
  owner -- "API-117 password + 6-digit code<br/>API-118 password / API-119 code<br/>CSRF header + Origin, session cookie" --> app
  subgraph vercel[Trust boundary: Vercel]
    app[Next.js app<br/>AuthService]
  end
  subgraph supa[Trust boundary: Supabase]
    auth[Supabase Auth<br/>password, TOTP factors]
    db[(Postgres<br/>app_user.second_factor_enabled<br/>ops.user_session, ops.auth_challenge,<br/>ops.mfa_recovery_code)]
    dataapi[Data API / PostgREST<br/>aal2 policies]
  end
  app -- "password check, verify (AAL2),<br/>unenrol, admin factor delete" --> auth
  app -- "owner role, one transaction<br/>per change" --> db
  attacker([Someone with the password]) -. "direct /token, enrol / verify<br/>with the public key (SEC-019)" .-> auth
  attacker -. "AAL2 token if self-enrolled<br/>(SEC-019, C-1)" .-> dataapi
  dataapi --> db
```

| Flow | Threat (STRIDE) | Mitigation in A5 | Result |
|---|---|---|---|
| Sign-in with the factor off | **S** password guessing | RULE-066 lockout and the per-IP limit apply before the password check (`service.ts:140-166`); the setting is read from the server row | OK in the app; direct Supabase Auth bypasses the lockout → SEC-019 |
| Turn off (API-117) | **S/E** stolen session turns the protection off | password **and** a current 6-digit code (schema refuses recovery codes), failures count to RULE-066, 5/min per session, CSRF | OK |
| Turn off | **R** silent change | activity `mfa_disabled` (counts only), alert in-app + forced e-mail in the same transaction | OK |
| Turn on (API-118/119) | **S/E** attacker with the password locks the owner out | needs the password; challenge bound to session and user; other sessions revoked | Inherent while off (SEC-018); no alert before → **SEC-021 fixed** |
| `second_factor_enabled` | **T/E** Data API write | table-wide INSERT/UPDATE replaced by column grants without the column | OK (§8.4) |
| Provider factors vs. setting | **T/D** out of step after a partial failure or a factor enrolled at the provider | — | **SEC-020 fixed**; residual SEC-023 |
| Other sessions | **E** sessions opened by an attacker survive the change | revoked in the change's transaction (`repo.revokeOtherSessions`) | OK; Realtime tokens ≤ 10 min → SEC-026 |
| Logs and alerts | **I** codes or secrets in logs | activity metadata holds counts; provider errors log the HTTP status only; the alert carries no code (test) | OK |

### 8.2 NFR-004 and OWASP ASVS level 2

ASVS 4.0.3 chapter V2 ties its levels to NIST SP 800-63B: level 2 corresponds to **AAL2, which needs two authentication
factors**. With the factor **on** (the default, Q-11) nothing changes: password + TOTP for sign-in and re-authentication,
recovery codes scrypt-hashed and single use, the `aal2` policies in force. With the factor **off** the account is
**AAL1 (single factor)**, so for that account and while it stays off, NFR-004 ("meets ASVS level 2; owner sign-in with
a second factor") is **not met**. That is the owner's explicit choice (ENH-009, RULE-088), made behind a risk warning,
a password + code step, an e-mail and an activity entry; it is recorded as **SEC-018** for written sign-off. The
compensating controls that keep the off state acceptable for a single-owner v1 are: RULE-066 lockout, per-IP limits,
60-minute idle and 12-hour maximum sessions, re-authentication before every sensitive action, the alerts, and the
phase 09 Supabase settings of SEC-019. For v2 (customers, organisations) a Wave C rule should be able to force the
factor on (the per-person column already allows it).

| ASVS 4.0.3 | Requirement (short) | Result for A5 |
|---|---|---|
| V2 level 2 / NIST AAL2 | Multi-factor sign-in | **On:** pass. **Off:** not met by the owner's choice → SEC-018 (accepted risk proposed) |
| 2.2.1 | Anti-automation (brute force) | Pass in the app (lockout 5/15 min, 10/min per IP, 5/min per session on API-117..119); direct Supabase Auth → SEC-019 |
| 2.2.3 | Notification after changes to authentication details | Turn-off: pass. Turn-on: **failed, fixed** (SEC-021) |
| 2.1.5 / 2.1.6 | The user can change the password | **Not met** (pre-existing; no screen) → SEC-022 |
| 2.5.x | Recovery codes | Pass: deleted on turn-off, 10 new scrypt-hashed codes shown once on turn-on, single use; a recovery code cannot turn the factor off |
| 2.7 / 2.8 | One-time verifiers | Pass: TOTP verified by Supabase Auth; the turn-on challenge is single use, 5 minutes, bound to session and user (`repo.findOpenChallenge`) |
| 3.3.x | Session termination | Pass: other sessions revoked on both changes, current one kept (Q-12); SEC-026 residual |
| 3.7.1 | Re-authentication before sensitive changes | Pass: API-117 needs password + code, API-118 the password |
| 4.1.x / 4.2.1 | Access control, no write through the Data API | Pass (§8.4) |
| 4.2.2 / 13.2.3 | CSRF | Pass: `requireOwner` checks `X-Requested-With: msq` and `Origin` on API-117..119 |
| 7.1.1 / 7.1.2 | No credentials or tokens in logs | Pass |
| 14.1.x | Build and deploy | Deploy order → SEC-025 |

### 8.3 Findings

| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-018 | Medium | A07 / CWE-308 (single-factor authentication); ASVS V2 L2 (AAL2) | `src/modules/auth/service.ts:155-166` (password-only `signIn`), `:363-409` (`reauthenticate` without code) | With the factor off, the password alone gives a full session and every re-authentication (export, delete everything, AI keys, Telegram). The account is AAL1; NFR-004's ASVS L2 claim does not hold in that state. | RULE-088 as designed; tests TC-315 | Owner accepts in writing (ENH-009 is the owner's decision). Keep "on" as default and the warning text. Recommended, not required: an alert for a password-only sign-in from a new browser; a Wave C rule that forces the factor for organisations | **Accepted risk proposed** (owner sign-off in the A5 PR) |
| SEC-019 | Medium | A07 / CWE-307, CWE-1188 | Supabase project settings (outside the repo); `supabase-auth-provider.ts:82` (`/token?grant_type=password` is a public endpoint) | SEC-009 becomes more serious when the factor is off: password guesses sent straight to Supabase Auth with the public key skip the app's lockout (RULE-066), and a correct guess now opens the whole app. Also, with the factor off, anyone with the password can enrol a factor directly at Supabase Auth (AAL1 is enough when no verified factor exists) and get an **AAL2** token, which passes the `aal2` policies wherever the Data API is still exposed, outside the app's logging and alerts. | GoTrue `validateFactors` (enrolment needs AAL2 only when a verified factor exists); SEC-009 | Before the factor is turned off on any environment that holds real data: phase 09 checklist **C-1** (Data API off / no exposed schemas), **C-2** (lowest Auth rate limits for password sign-in and MFA verify), **C-4** (leaked-password protection, minimum length ≥ 12). If the owner wants extra safety: refuse API-117 unless the owner confirms these are done (owner decision) | **Open** → condition of this review (§8.6), TD-062 / phase 09 C-1, C-2, C-4 |
| SEC-020 | Medium | A04 / CWE-362, CWE-460 (improper clean-up on failure); A07 | `service.ts` `startEnableSecondFactor` (was: `enrollTotp` with an AAL1 token), `disableSecondFactor` (was: removed only the first verified factor), `confirmEnableSecondFactor` (other challenges stayed open) | The provider's factors could drift from the setting: an API-119 whose database step fails after Supabase verified the code, or a factor enrolled directly at Supabase while off (SEC-019), leaves a **verified** factor while the setting is off. GoTrue then refuses every new enrolment at AAL1 (403 `insufficient_aal`; the fixed friendly name would also conflict), so API-118 always answered 503 and **the owner could never turn the factor on again**; a planted factor also survived. API-117 removed only the first verified factor; a second open API-118 challenge could still be confirmed after the first. | GoTrue `validateFactors` and `UnenrollFactor` (Context7); new tests fail on the original code with 500 / leftover factor / open challenge | **Fixed:** API-118 deletes leftover verified TOTP factors with the admin key before enrolling (`service.ts:511-519`, new `AuthProvider.deleteFactorAsAdmin`, `DELETE /admin/users/{id}/factors/{factorId}`, 404 = already gone); API-117 removes extra verified factors with the admin key, then the checked one with the AAL2 token (`service.ts:452-459`; GoTrue downgrades the session after the first unenrol); API-119 closes the person's other open challenges in its transaction (`service.ts:578`). Tests "SEC-020 a verified factor left at the provider while off is removed by API-118 …", "SEC-020 turning off removes every verified factor …", "SEC-020 confirming API-119 ends every other open challenge …", provider "SEC-020 deleteFactorAsAdmin …" | **Fixed** (`fix(auth): SEC-020 …`) |
| SEC-021 | Medium | A09 / CWE-778; ASVS 2.2.3 | `service.ts` `confirmEnableSecondFactor` (now `:583-593`) | Turning the factor **on** sent no alert. While the factor is off, someone with the password alone can turn it on with **their own** authenticator: the owner's sessions are signed out, the attacker receives the new recovery codes, and the owner, now asked for a code they do not have, is locked out without being told why. | Only `secondFactorOff` existed; `notificationTemplates` | **Fixed:** the same security alert (in-app + forced e-mail, retried job, inside the transaction) with template `secondFactorOn` (en/ar). Test "SEC-021 ASVS 2.2.3 turning the factor on sends the security alert …" (also checks that no secret or recovery code is in the e-mail). Residual: recovering from such a lock-out needs the Supabase dashboard (delete the factor, reset the password, revoke sessions) → runbook item C-14 (§8.6) | **Fixed** (`fix(auth): SEC-021 …`); runbook open |
| SEC-022 | Medium | A07 / CWE-620; ASVS 2.1.5, 2.1.6 | `src/app/api/v1/auth/*` (no password change endpoint); `messages/en.json:744` and the lockout and Telegram alerts | The app has no way to change the password, yet the alerts tell the owner to "change your password". Pre-existing, but with the factor off the password is the only credential, so a fast change after a suspected leak matters more. | No route or screen; ADR-004 | Owner decision: (a) a CR for an in-app "change password" (current password + code if on, revoke other sessions, alert), or (b) document the Supabase dashboard reset in the phase 09 runbook and change the alert wording to point to it | **Open** → owner decision D-A5-2 |
| SEC-023 | Low | A04 / CWE-453 (insecure default state) | `src/modules/privacy/account-data.ts:98-103` (delete everything resets to on); `service.ts:445-485` (turn-off: provider first, database second) | Two ways reach "setting on, but no factor at the provider": "delete everything" while off (data-model.md §2.9 (P)), and a turn-off whose database transaction fails after Supabase removed the factor. Then the current session cannot re-authenticate or turn the factor off (a code is asked for; each try counts as a failure towards the lockout), Settings shows "On", and the next sign-in lets whoever has the password enrol a factor (the first-sign-in path, RULE-065). Rare, and only someone with the password benefits, but the state is misleading. | Test "US-096 RULE-062 after delete everything …" shows `mfaEnrollmentRequired: true` | Owner decision: either keep the setting unchanged on "delete everything" (it is a security setting, not content), or keep the reset and, in both cases, treat "on without a verified factor" as "set up now" (send the current session to the set-up screen instead of counting failures). Turn-off partial failure: accept (self-heals at the next sign-in) | **Open** → owner decision D-A5-3 (tech debt, not blocking) |
| SEC-024 | Low | A04 / transparency (PDPL / GDPR Art. 13 accuracy) | `messages/en.json:1292`, `messages/ar.json` `privacyPage.security` | The privacy page said every sign-in needs a password and an authenticator code, which is wrong when the factor is off. | Developer's open risk | **Fixed:** both languages now say "unless the owner turned the second factor off in Settings; then the password alone signs in". Test "SEC-024 …" | **Fixed** (`fix(auth): SEC-024 …`) |
| SEC-025 | Low | A05 / availability; ASVS 14.1 | `repo.ts:282` (`findLiveSession`, every authenticated request), `repo.ts:20,28`, `layout.tsx:40` | The code reads `app_user.second_factor_enabled` on every signed-in request and at sign-in. Deployed before the migration, every request fails (column missing): a full outage, including sign-in. The migration alone is safe with the old code (server uses the owner role; default `true`). | Code reading | Apply `20261215000000_optional_second_factor.sql` to staging and to production **before** the A5 code is deployed there (owner approval needed, CR-016 Q-17); never roll the migration back while A5 code runs. Add this to the release checklist | **Open** → condition (§8.6) |
| SEC-026 | Low | A07 / CWE-613 | `src/modules/chat/tokens.ts:11` (Realtime token 10 min); notification e-mail job; `service.ts` `startEnableSecondFactor` (provider session kept in the challenge) | After a change, (a) the Realtime tokens of the signed-out sessions stay valid until they expire (≤ 10 minutes, read-only Broadcast of the own account's topics; the server session is already revoked); (b) the alert e-mail is a queued job (normally within a minute, retried on failure; the in-app alert is immediate); (c) an abandoned API-118 keeps its encrypted AAL1 provider session in the challenge row (never sent to the browser; the challenge expires in 5 minutes, the provider session is not signed out). Same behaviour as sign-out and as the existing sign-in challenges. | Code reading | Accept for v1. Optional later: shorter Realtime tokens, sign out the provider session when a challenge expires | **Accepted risk proposed** (owner sign-off) |

Checked and found correct (no finding): the setting is read only on the server (`findUserByEmail`, `findUserById`,
`findLiveSession`), never from the request; unknown e-mail and wrong password still answer the same
`INVALID_CREDENTIALS`, and the off/on difference (`signedIn`) is only visible after a correct password (no new
enumeration); `reauthenticate` refuses a missing code with 400 before any password check while on, so it leaks
nothing; a sign-in challenge opened before the turn-off can neither enrol nor sign in (`openChallenge` checks the
setting; `closeOpenChallenges`); the turn-on challenge needs `purpose = 'enable_second_factor'`, the same session
**and** the same user, and the database check constraint forbids a sign-in challenge with a session or the reverse;
`session_id … on delete cascade` cannot be abused (sessions are revoked, not deleted, and `requireOwner` needs a live
session); the turn-off verifies at AAL2 and un-enrols with that token, and both provider tokens are signed out in
`finally`; the database changes of each flow are in one transaction; concurrent turn-offs fail safe (the second
verify finds no factor); `useChallenge` is atomic, so a double-submitted API-119 changes the setting once; recovery
codes are generated only after a correct code and stored as scrypt hashes; all request bodies are `z.strictObject`;
responses are `Cache-Control: private, no-store` (secret in `otpauthUri`, recovery codes); the activity metadata holds
counts only; provider errors log the HTTP status only; no `console` or logger call added; the e-mail template holds no
code or secret.

### 8.4 `app_user.second_factor_enabled` and the Data API (CR-016 §3.5 (a)–(e), TC-317)

- **Grants.** The initial schema grants `select, insert, update, delete on all tables in schema public to
  authenticated` (`20261121000000_initial_schema.sql` §15). The A5 migration revokes table-wide INSERT and UPDATE on
  `app_user` from `authenticated` (which also revokes the matching column privileges) and grants both again on the seven
  existing columns only (`20261215000000_optional_second_factor.sql:39-43`). `anon` has no table privileges in `public`
  (revoked and removed from default privileges in the initial schema); `msq_realtime` has none on application tables;
  `service_role` keeps full grants but its key exists only on the server. No role is granted `authenticated` or the
  table owner. Verified by the developer's tests with `has_column_privilege` for `authenticated`, `anon` and
  `msq_realtime`, a full before/after diff of `information_schema.role_table_grants` (only the two expected rows
  disappear) and of `pg_policies` (unchanged), and an `asUser` UPDATE/INSERT at AAL2 that is refused.
- **Nothing that worked breaks.** The app connects as the database owner (grants do not apply). The only `authenticated`
  path that writes `app_user` is the Data API, which the app does not use; `display_name` stays writable at AAL2 for the
  own row only (test "ADR-016 the other app_user columns keep exactly the privileges they had …").
- **No other write path.** `security definer` functions (`app.current_account`, `app.account_is_active`,
  `app.realtime_topic_allowed`, `ops.jobs_tick`, `app.reject_write_while_deleting`, `app.cr009_backfill`) only read
  `app_user` or do not touch it; triggers on `app_user` only set `updated_at`; there is no RPC that updates it. The only
  writers are server code: `repo.setSecondFactorEnabled` (API-117, API-119) and `purgeAccountData` (delete everything).
- **Delete and insert again.** `authenticated` keeps DELETE and column INSERT; an AAL2 Data API caller could delete its
  row and insert it again, but the column then takes its default `true`, so the only reachable value is the safe one,
  and an AAL2 token exists only while a factor is enrolled.
- **`aal2` policies and Realtime unchanged.** No policy changed (diff test); an AAL1 token reads and writes nothing in
  any `public` table in both states (PGlite test, and `tests/supabase/second-factor.test.ts` on a real Supabase stack);
  the Realtime token is still minted from our session with role `msq_realtime` and no `aal` claim in both states
  (integration test "US-096 TC-317 the Realtime token …"). **The `tests/supabase` part of TC-317 was not run in this
  environment** (no Supabase CLI here): it must be green in the CI `supabase` job of the A5 PR (condition).
- **Future columns.** A column added to `app_user` later is not writable by `authenticated` unless its migration
  grants it. That is the safer default; it is written in the migration header, and a future user-editable column needs
  an explicit `grant update (<column>)`.

### 8.5 The developer's open risks

| Risk | Assessment |
|---|---|
| Deploy order (column read on every signed-in page) | Real: outage if the code goes first → SEC-025, condition |
| Partial failure after provider unenrol / verify | Verify-then-database-failure left the owner unable to turn the factor on → **SEC-020 fixed**. Unenrol-then-database-failure gives "on without a factor" (self-heals at the next sign-in) → SEC-023 |
| Abandoned turn-on factors | Fine: `enrollTotp` deletes unverified factors first, GoTrue deletes expired unverified factors at the next enrolment, the challenge expires after 5 minutes and nothing changes before API-119 (EC-106). Leftover provider session → SEC-026 (c) |
| Future `app_user` columns not writable by default | Safer default, no finding (§8.4) |
| Privacy text wrong when off | **SEC-024 fixed** |
| Realtime tokens valid until expiry after revocation | ≤ 10 minutes, read-only, own topics → SEC-026, accept |
| Alert e-mail delay | Queued and retried by design (EC-104), in-app alert immediate → SEC-026, accept |

ADR-004 "open for the security review": **refuse turning off when the password is weak or after recent failures?**
The app cannot see the password's strength (Supabase stores it); the right control is Supabase's leaked-password
protection and minimum length (C-4, SEC-019). Refusing after recent failures adds little because API-117 already needs
the current code and counts failures; not recommended. **Alert to a second address?** Not needed for one owner in v1;
the alert goes to the account e-mail, and the in-app alert and activity entry remain. Reconsider with Wave C.

### 8.6 Conditions and owner decisions

Conditions for merging and using A5 (verdict **pass with conditions**):

| # | Condition | Who / when |
|---|---|---|
| A5-C1 | Sign SEC-018 (the factor off means password-only, ASVS L2 not met in that state) and SEC-026 in the A5 PR, or ask for changes | Owner, in the A5 PR |
| A5-C2 | SEC-019: phase 09 checklist C-1 (Data API off / no exposed schemas), C-2 (lowest Auth rate limits for password sign-in and MFA verify) and C-4 (leaked-password protection, minimum length ≥ 12) are done on an environment **before the factor is turned off there** (staging included when it holds real data) | Owner (Supabase dashboard) |
| A5-C3 | SEC-025: the A5 migration is applied **before** the A5 code is deployed, on staging and on production (with the owner's approval, CR-016 Q-17) | Owner + devops, at each deploy |
| A5-C4 | TC-317 Supabase-stack tests (`npm run test:supabase`, `tests/supabase/second-factor.test.ts`) green in the CI `supabase` job of the A5 PR | CI, before merge |
| A5-C5 | New runbook item **C-14** (phase 09): recover from a lock-out or a takeover with the Supabase dashboard (delete the user's factors, reset the password, revoke sessions; then turn the factor on again in the app) | devops, phase 09 |

Owner decisions (not blocking the merge; can become tech debt):

| # | Decision | Recommendation |
|---|---|---|
| D-A5-1 | SEC-018 / SEC-026: accept? | Yes, for single-owner v1 |
| D-A5-2 | SEC-022: add an in-app "change password" (CR) or document the Supabase reset and reword the alerts? | A small CR for "change password" before production |
| D-A5-3 | SEC-023: on "delete everything", keep the second-factor setting as it is, or keep the reset to "on" and send the owner straight to the set-up screen? | Keep the setting as it is (it is a security choice, not content) |

### 8.7 Commands run (2026-12-15)

| Command | Result |
|---|---|
| `scripts/gate-check.sh 7` | OK (gates 01–06 on `origin/main`) |
| `npx vitest run tests/integration/second-factor.test.ts …-migration.test.ts` (before changes) | 31/31 pass |
| New SEC tests against the original `service.ts` | 4/4 fail (regression proof), pass with the fix |
| `npm run typecheck` | pass |
| `npm run lint` (eslint, prettier, i18n 1402 keys ar/en, openapi) | pass |
| `npm test` (vitest + coverage) | 120 files, 1254 tests, pass |
| `npx playwright test tests/e2e/29-second-factor.spec.ts tests/e2e/02-sign-in.spec.ts` | 25/25 pass |
| `npm run test:supabase` | **not run** (no Supabase CLI in this environment) → A5-C4 |

## 9. CR-017 slices B1 and B2 review: e-mailed code at sign-in and re-authentication, authenticator switch (2026-12-15)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| `git diff origin/main...feat/ENH-009-optional-mfa` (B1/B2 = `533428c`, `6be8629` on top of the merge `f7433c6`), plus fix commit `fix(security): SEC-027 …` of this review | 2026-12-15 | security-reviewer (phase 07 agent) | L2 (NFR-004 as amended by CR-017) | CR-017 §8 row **B1/B2 review**: must pass before PR #88 is merged |

> **Plain language for the owner.** I checked that **the password alone never gets anyone in** any more, that the
> 6-digit codes are made, stored and checked safely, that they never show up in a page, an answer, a log, the activity
> log or the database, that Supabase's own sign-in and reset e-mails are refused, and that the authenticator switch
> does what you decided and nothing more. It does. I found **one Medium problem and fixed it**: someone who already had
> your password and sent many guesses **at exactly the same moment** from many internet addresses could try more than 5
> guesses against one e-mailed code. Now every guess is counted before it is checked, so 5 really means 5.
> Three Low items remain (small hardening; nothing blocks the merge). Before merging, the end-to-end tests for sign-in
> must be made green (they fail today because a test run sends more than 5 codes an hour, the limit you chose, not
> because of a security problem), and before this code runs on staging the database change must go first and the
> Supabase settings (hook and hardening) must be done.

**Verdict: PASS WITH CONDITIONS.** No Critical or High finding. SEC-027 (Medium) is fixed in this branch with a
regression test; SEC-028..SEC-030 are Low. Conditions B-C1..B-C5 in §9.6.

### 9.1 Scope and method

Scope (CR-017 §3.1, §3.4, §7 Q-1..Q-14, Q-26, §8 rows B1, B2, B1/B2 review; ADR-004, ADR-011, ADR-016 amendments
CR-017; progress.md §3ak, DEV-156..DEV-166): RULE-089 (no password-only path or success signal), RULE-090 (code
generation, keyed hash, single use, newest only, binding, attempts, RULE-066 interaction, advisory lock, resend and
hourly limits, step windows), RULE-091 (switch), RULE-094 (code secrecy), enumeration and timing at API-002/API-120/
API-121, API-123 (Send Email Hook), the short provider sessions of DEV-164, the migration
`20261215000000_sign_in_security.sql`, removal of API-004/API-005 and recovery codes, the `aal2` policies and Realtime,
CSRF and rate limits on every new endpoint, mail-down behaviour, KEK rotation. **Out of scope** (later slices): change
password and forgot password (B3), delete by category (B4), the hosted Supabase settings (B5). Accepted by the owner
on 2026-12-15 and not re-litigated: **R-19** (as safe as the mailbox), **R-22** (silent switch from an open session),
**R-23** (self-service reset, B3); I only checked that the code does not make them worse.

Method:
- Line-by-line review of `src/modules/auth/service.ts`, `repo.ts`, `email-code.ts`, `supabase-auth-provider.ts`,
  `auth-provider.ts`, `schemas.ts`, `src/lib/crypto/request-signature.ts` (`verifyStandardWebhook`), `src/lib/logger.ts`,
  `src/channels/email/resend.ts` (`sendSecurityCode`), every route under `src/app/api/v1/auth/*` and
  `webhooks/auth-email`, `src/app/_server/container.ts`, `profile.ts`, `layout.tsx`, `privacy/account-data.ts`, the
  UI components that send the requests, the migration and the tests (`sign-in-security.test.ts`,
  `code-secrecy.test.ts`, `sign-in-security-migration.test.ts`, `tests/supabase/second-factor.test.ts`).
- Call-site inventory: the only places that create an app session (`repo.insertSession` ← `createSession` ←
  `verifySignIn`), a re-authentication grant (`insertReauthGrant` ← `reauthenticate`) or check a password
  (`signInWithPassword` ← `signIn`, `reauthenticate`). No other route, job or test switch reaches them.
- Supabase behaviour checked through Context7 on 2026-12-15 (`/websites/supabase` auth-hooks and send-email-hook,
  `/supabase/auth` `internal/api/mail.go`, `verify.go`, README): the hook error object `{error: {http_code, message}}`
  is propagated to the caller and nothing is sent; the payload holds `email_data.token` / `token_hash`; admin
  `generate_link` type `magiclink` returns `hashed_token` **and** `email_otp`, sends no e-mail, writes the hash into the
  user's `recovery_token` (replacing any earlier one) with an audit entry "recovery requested", and the token stays
  valid for the mailer OTP expiry until it is verified.
- A race regression test that holds every read of the stored code until all parallel requests have read it (worst-case
  interleaving of a real database). It **failed on the original code** (the 12th entry, the right code, signed in after
  11 wrong ones) and passes with the fix.
- Secret scan of the added lines (patterns as in §1): nothing; only `.env.example` names. No dependency change
  (`package.json` / lockfile unchanged), so `npm audit` is as in §8.

```mermaid
flowchart LR
  owner([Owner browser]) -- "API-002 password → challenge only<br/>API-120 send code · API-003 method + code<br/>(per-IP limits, no session before the code)" --> app
  owner -- "API-121 code · API-007 password + code<br/>API-117/118/119 switch<br/>(session cookie, X-Requested-With + Origin)" --> app
  subgraph vercel[Trust boundary: Vercel]
    app[Next.js app<br/>AuthService]
    mail[Resend adapter<br/>sendSecurityCode]
  end
  subgraph supa[Trust boundary: Supabase]
    auth[Supabase Auth<br/>password, TOTP, admin API]
    db[(Postgres<br/>app_user.totp_enabled<br/>ops.auth_email_code HMAC only<br/>ops.auth_challenge, ops.user_session)]
    hook{{Send Email Hook<br/>calls API-123}}
  end
  app -- "password check, TOTP verify,<br/>admin factors, generate_link + verify (switch)" --> auth
  app -- "owner role, one transaction per step" --> db
  app -- "code (memory only)" --> mail --> inbox([Owner mailbox])
  auth -- "Standard Webhooks signature" --> hook --> app
  attacker([Someone with the password]) -. "direct /token, /otp, /recover<br/>(C-2, C-15 refusal, C-1)" .-> auth
```

| Flow | Threat (STRIDE) | Control as built | Result |
|---|---|---|---|
| API-002 password step | **S** password alone → session | Never a session: always a challenge (`service.ts:374-435`); a correct password is not recorded as a success (`recordSuccess` only after the code, `:194-206`) | OK (TC-325) |
| API-003 / API-007 code step | **S** code guessing | RULE-066 lockout, 10/min per IP (API-003), 5/min per session (API-007), 5 entries per code | Parallel guesses exceeded 5 per code → **SEC-027 fixed**; TOTP path → SEC-030 |
| Code at rest | **I** DB dump reveals codes | HMAC-SHA-256 with a key derived from the KEK, bound to the purpose; 64-hex check constraint; no column can hold a code | OK |
| Code in transit / logs | **I** leak through response, log, error, activity | Responses carry masked address and times only; logger redacts `code` (non-error-code shape), `otp`, tokens, `email_data`; validation errors never echo input; mail adapter returns `{ok:false}` only; activity metadata allow-list | OK (TC-351 scans responses, headers, logs through the real redaction, every table) |
| API-120 / API-121 | **D** mailbox bombing; **I** enumeration | Needs a challenge (correct password) or a session; 60 s per purpose, 5 per hour per person under an advisory lock; locked → 423, no code | OK; an attacker with the password can use up the hourly budget (inherent, same as RULE-066 lockout) |
| API-123 hook | **S/T** forged hook call; **E** Supabase sends a sign-in link | Standard Webhooks HMAC + 5-minute timestamp window, constant-time; no secret → 401; every non-notification type → 403 hook error (fail closed); unknown user → refused | OK; factor notifications silent → SEC-028 |
| API-117/118/119 switch | **E** stolen open session switches the app | Owner decision Q-10..Q-12 (R-22 accepted): session + CSRF + 5/min per session; old factors removed; first app code required; 5 wrong cancel | OK as decided; no lockout of the owner possible (e-mailed code always offered) |
| Provider session minted for the switch (DEV-164) | **I/E** token leak, side effects | Admin key only on the server; minted per call, signed out in `finally`; never stored or logged | OK; lingering e-mail OTP if `/verify` fails → SEC-029 |
| `totp_enabled` | **T/E** Data API write | Table-wide INSERT/UPDATE replaced by column grants without the column | OK (§9.4) |

### 9.2 NFR-004, ASVS level 2 and the e-mailed code

With the authenticator app **on**, the owner can always choose the e-mailed code instead (Q-2, no "app only"), so the
weakest path decides: **password + e-mailed code**. NIST SP 800-63B §5.1.3.1, which ASVS 4.0.3 V2 follows for its
levels, says methods that do not prove possession of a specific device, **such as e-mail, shall not be used for
out-of-band authentication**. Password + e-mailed code is therefore **not an AAL2 authenticator combination** in NIST
terms; it is a strong compensating control (two independent secrets: the password and the mailbox) and closes the
password-only gap of SEC-018. This is the owner's accepted risk **R-19** ("as safe as your mailbox", 2026-12-15).
Recommendation (documentation, not blocking): NFR-004's wording should say "ASVS L2 controls; the second step is an
e-mailed code (not an AAL2 authenticator under NIST SP 800-63B §5.1.3.1, accepted risk R-19) or the authenticator app".

| ASVS 4.0.3 | Requirement (short) | Result for B1/B2 |
|---|---|---|
| V2 L2 / NIST AAL2 | Multi-factor sign-in | Two factors always; e-mail is not an AAL2 out-of-band channel → R-19 accepted |
| 2.2.1 | Anti-automation | Pass after **SEC-027** (5 entries per code are now strict); lockout race on the TOTP path → SEC-030 |
| 2.2.3 | Notify on authentication changes | Switch: activity entry only by owner decision (Q-12, R-22); repair of out-of-step factors alerts in-app + e-mail |
| 2.7.2 / 2.7.3 | Out-of-band code expires (10 min) and is used once | Pass (`useEmailCode` conditional update in the session transaction; check constraint `expires_at <= created_at + 10 min`) |
| 2.7.6 | Code from a secure random generator, ≥ 20 bits | Pass: `crypto.randomInt(0, 1_000_000)` (≈ 19.9 bits, the same as a 6-digit TOTP, compensated by 5 entries per code and 5 codes per hour) |
| 2.8.x | One-time verifier (TOTP) | Pass: verified by Supabase Auth; first code on switch-on confirms the scan |
| 2.5.x | Recovery codes | Removed (Q-7); table dropped |
| 3.7.1 | Re-authentication before sensitive actions | Pass: API-007 needs password + code every time |
| 4.1.x / 4.2.1 | Access control, no Data API write of the setting | Pass (§9.4) |
| 4.2.2 / 13.2.3 | CSRF | Pass: API-117..API-119 and API-121 use `requireOwner` (`X-Requested-With: msq` + `Origin`); API-002/003/120 are pre-session (unchanged pattern) |
| 7.1.1 / 7.1.2 | No credentials or codes in logs | Pass (TC-351 plus logger unit test) |
| 14.1.x | Deploy order | SEC-025 still applies (condition) |

### 9.3 Findings (CR-017 B1/B2)

| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-027 | Medium | A07 / CWE-362, CWE-307 | `src/modules/auth/service.ts` `matchEmailCode` (was: `repo.findActiveEmailCode` read, compare, then `addWrongEmailCodeEntry`) | The 5-entries-per-code rule (RULE-090) was a read-then-write: parallel requests all read the code with `attempts < 5` before any wrong entry was written, so with many IPs (the per-IP limit is per address) someone holding the password could compare far more than 5 guesses against one code; the RULE-066 lockout check at the start of each request has the same race. The `useEmailCode` guard stops it only when the wrong entries happen to be written first. | New test "US-098 SEC-027 concurrent guesses …" (`tests/integration/sign-in-security.test.ts`): on the original code the right code, sent as the 12th of 12 parallel entries, **signed in** | **Fixed:** `repo.claimEmailCodeEntry` claims the entry in one `UPDATE … SET attempts = attempts + 1 WHERE … attempts < 5 RETURNING` (row lock + re-checked predicate) **before** the comparison; a wrong 5th entry ends the code (`endEmailCodeIfExhausted`). At most 5 comparisons per code, at most 5 codes per hour (advisory lock), so at most 25 e-mail-code guesses per hour per account whatever the concurrency | **Fixed** (`fix(security): SEC-027 …`) |
| SEC-028 | Low | A09 / CWE-778 | `service.ts` `handleProviderEmail` (`mfa_factor_*_notification` → accepted, no alert; DEV-159) | When C-16 is on, Supabase reports a factor enrolled or removed. All such notifications are dropped silently because the owner's own switch causes them. A factor enrolled **directly at Supabase** by someone with the password while the app is off (EC-118, a bypass sign) is then only noticed at the next sign-in. | Code reading; DEV-159 | In B3 (DEV-159 "re-check in B3"): alert on `mfa_factor_enrolled_notification` when `totp_enabled` is false **and** the user has no open `authenticator_on` challenge (the app's own switch always has one at verify time); keep the switch itself silent (Q-12) | **Open** (Low, B3) |
| SEC-029 | Low | A07 / CWE-640, CWE-613 | `supabase-auth-provider.ts` `mintSession` (admin `generate_link` magiclink → `/verify token_hash`) | Each mint writes a magic-link token into the user's `recovery_token` (replacing any pending one) with a Supabase audit entry "recovery requested", and the response holds a 6-digit `email_otp`. If `/verify` fails after `generate_link` (time-out, outage), that OTP stays valid at the public `/verify` endpoint until the mailer OTP expiry (default 1 hour). Guessing it there gives at most a Supabase **AAL1** session (no app session; useless while C-1 is done). Replacing a pending recovery token is harmless (Supabase reset e-mails are refused by C-15). | Context7 `/supabase/auth` `mail.go` (generate_link writes `recovery_token`, returns `email_otp`) | B5 checklist: set the Supabase **e-mail OTP expiry** low (for example 300 s) and keep C-1/C-2; optional: on a failed `/verify`, call `generate_link` again (it replaces the token). Accept for v1 | **Open** → B5 checklist / accepted risk proposed |
| SEC-030 | Low | A07 / CWE-362, CWE-307 | `service.ts` `verifySignIn` and `reauthenticate` (`method: 'totp'`); `assertNotLocked` / `recordFailure` | The RULE-066 lockout (5 failures in 15 minutes) is checked at the start of a request and written after the code check, so parallel app-code guesses from many IPs at API-003 pass the check together; each TOTP verification is done by Supabase Auth and is not capped per challenge. Pre-existing since slice 1 (same code path when the factor was mandatory); not made worse by CR-017, and e-mailed codes are now strictly capped (SEC-027). Needs the password and the app switched on. | Code reading | Tech debt: claim an attempt on the sign-in challenge atomically before the TOTP verify (the `auth_challenge.attempts` column exists), at most 5 per challenge, as SEC-027 does for e-mailed codes; Supabase C-2 (lowest MFA-verify rate limits) helps meanwhile | **Open** (Low, tech debt) |

Checked and found correct (no finding):
- **Password alone (RULE-089).** API-002 always returns a challenge (`mfaEnrollmentRequired: false`, never `signedIn`);
  the only session writer is `verifySignIn` after a matched e-mailed code or a Supabase-verified TOTP code, in one
  transaction with `useChallenge` and `useEmailCode`. API-007 checks the password and then a code; `totp` while the app
  is off is refused without a grant. A correct password is never recorded as a success (it would reset RULE-066).
  API-004/API-005 routes and `recovery-codes.ts` are gone; no remaining route sets a session cookie except API-003.
  The password-correctness signal at API-002 (a challenge and a code e-mail) is inherent in "the code is sent only
  after a correct password" (Q-4) and is rate-limited and locked out; API-007's distinct
  `INVALID_CREDENTIALS` / `MFA_CODE_INVALID` needs a live session and counts both.
- **Generation and storage (RULE-090, RULE-094).** `crypto.randomInt` (CSPRNG, uniform, leading zeros kept); HMAC key =
  HMAC(KEK, `msq-auth-email-code-v1`), never stored; the purpose is inside the MAC; constant-time compare of 32-byte
  values. **Binding:** sign-in codes to their challenge, re-authentication codes to the session (`challenge_id is not
  distinct from …`); check constraints force exactly one binding per purpose. **Newest only:** a new code supersedes the
  open code of the same purpose and binding (codes of a *different* sign-in attempt stay valid for their own attempt
  only, which is what "bound to its attempt" means; each is capped by SEC-027). **Single use:** conditional update.
  **Windows:** 10-minute code (constraint), step extended with each code but `least(…, created_at + 30 min)` and a
  constraint `expires_at <= created_at + 30 min`. **Limits:** 60 s per purpose and 5 per hour per person under
  `pg_advisory_xact_lock(hashtext('msq-email-code:'||user_id))`, checked and inserted in the same transaction (race-free);
  a failed send deletes the row (DEV-157). **Lockout:** wrong codes count to RULE-066; while locked API-002, API-003,
  API-120, API-121 and API-007 answer 423 and no code is sent.
- **KEK rotation (DEV-165).** A rotation makes codes issued in the last 10 minutes fail (the owner asks for a new one);
  the derived key is cached per server instance, and instances restart with the new environment. Acceptable.
- **Mail down (EC-110).** No adapter or a failed send → row deleted, `503 EMAIL_CODE_NOT_SENT` (API-120/121) or
  `emailCodeSent: false` at API-002 (DEV-158); never a session. The adapter swallows provider errors and never logs the
  body or address.
- **Code secrecy guard.** TC-351 really exercises the paths (fixed code `739214` injected only in that file; wrong,
  malformed, expired, resent, mail-failure, re-authentication, app on/off) and scans every response including headers,
  every log line through the production redaction, and every row of every table in `public`, `ops`, `auth`. Zod errors
  never echo values (`toFieldErrors`); `withApi` logs no request body. Pino redaction reaches the top level and one
  nested level (`*.code`); deeper nesting is not covered, which is acceptable because no auth log call nests request
  data (the safety net is not the primary control, ADR-013).
- **Enumeration and timing.** API-002: unknown e-mail and wrong password both call Supabase and answer the same
  `INVALID_CREDENTIALS` (pre-existing small difference: an activity insert for a known user). Everything that differs
  (masked address, code e-mail, send time up to 10 s) happens only after a correct password. API-120 needs a challenge,
  API-121 a session: neither takes an address.
- **Send Email Hook (API-123).** Body capped at 64 KB; signature checked before parsing; `v1,whsec_` prefix handled and
  `|`-joined secrets for rotation; 5-minute skew; refusal returns status 403 with the documented error object, so
  Supabase sends nothing and returns the error (fail closed; an app outage or a missing secret also fails closed).
  Refused: every type that is not `*_notification` (signup, invite, magiclink, recovery, email_change, reauthentication,
  unknown). Accepted: notification types (Supabase then sends nothing itself; the app raises its own alert, DEV-160 for
  `password_changed_notification` until B3). Logs only the action type (regex-filtered) and the outcome; the payload's
  token, hash and links are never read. No `webhook-id` replay store: a replay inside 5 minutes can only repeat an
  alert (Info).
- **Switch (RULE-091).** Only with a live session, CSRF and 5/min per session. On: all provider factors removed with
  the admin key, a new factor (new secret/QR), challenge bound to `purpose = authenticator_on`, the session **and** the
  user, 10 minutes; `totp_enabled` is set only after Supabase verified the first code for **that** factor id, in a
  transaction with `useChallenge` and the conditional `setTotpEnabled` (EC-144). Wrong first codes: atomic counter, not
  counted to RULE-066 (P), the 5th closes the set-up and deletes the factor. Off: every TOTP factor removed first
  (refusal → 503, nothing changes), then setting off and open sign-in and set-up challenges closed. No session revoked,
  no alert (Q-12). The owner cannot be locked out by the switch: the e-mailed code is always offered.
- **Repair at sign-in (EC-118/EC-119).** Runs after a correct password only; an attacker with the password cannot turn
  the app off (a verified factor cannot be removed at Supabase without AAL2, i.e. the app code).
- **Minted sessions (DEV-164).** Admin key only on the server; `generate_link` sends no e-mail and does not call the
  hook (Context7); the session is used for one factor call and signed out (`/logout?scope=local`) in `finally`; nothing
  is stored in the challenge (`provider_session` sealed empty). Residual → SEC-029.
- **Realtime and `aal2` policies.** No policy changed (diff test in `sign-in-security-migration.test.ts`); the Realtime
  token is minted from the app session with role `msq_realtime`, independent of the setting (TC-317 integration test).
- **Delete everything** never touches `totp_enabled` or the factor (SEC-023 test) and purges `ops.auth_email_code` and
  challenges of the account.

### 9.4 Migration `20261215000000_sign_in_security.sql`

- **`totp_enabled` not writable through the Data API.** Table-wide INSERT/UPDATE of `authenticated` revoked and the same
  privileges granted on the seven other columns only (as A5, §8.4); `anon` and `msq_realtime` have none. SELECT,
  DELETE, RLS and `app_user_require_aal2` unchanged (diff tests). A delete-and-reinsert at AAL2 yields the default
  `false` (app off; the e-mailed code still protects). Only server code writes the column (`setTotpEnabled`).
- **`ops.auth_email_code`.** RLS enabled with no policy, `revoke all … from anon, authenticated`, `grant all … to
  service_role` (server only); `code_hash ~ '^[0-9a-f]{64}$'`; `attempts between 0 and 5`; binding and purpose checks;
  `expires_at <= created_at + 10 min`; `delivery_id` ≤ 200 characters; cascades from account, user, challenge, session.
  Not in any Realtime publication.
- **`ops.auth_challenge`.** `purpose` check, `session_id` required exactly for `authenticator_on` / `password_change`,
  `attempts` 0..5, 30-minute ceiling; existing rows become `sign_in` challenges (they expire in minutes).
- **`auth.mfa_factors` read.** Dynamic SQL, skipped where the table does not exist (PGlite); fails the whole migration
  if it cannot be read (no silent "off" that the EC-118 repair would turn into a factor deletion). Correct.
- **`ops.mfa_recovery_code` dropped** with its rows (Q-7, Q-9). `activity_log_event_check` only widens.
- The **Supabase-stack part** (`tests/supabase/second-factor.test.ts`, real `generate_link` + `verify token_hash`, real
  grants) was **not run here** (no Supabase CLI / Docker) → condition B-C3.

### 9.5 Status of SEC-018..SEC-026 under CR-017

| ID | Status after CR-017 B1/B2 | Evidence |
|---|---|---|
| SEC-018 | **Closed (superseded by CR-017).** The password alone never signs in or re-authenticates. Residual: the e-mailed code is not an AAL2 authenticator under NIST SP 800-63B §5.1.3.1 → **R-19 accepted** by the owner 2026-12-15 (§9.2) | TC-325, call-site inventory (§9.3) |
| SEC-019 | **Open → condition B-C2.** App side done: codes are app-issued (nothing at Supabase can produce or verify them), hook refuses Supabase sign-in links and reset e-mails, repair of directly enrolled factors. Hosted settings C-1, C-2, C-4, C-15 (hook + secret), C-16 still to do (slice B5) | TC-337 (application half) |
| SEC-020 | **Closed (fix kept).** API-118 removes every provider factor before enrolling; the sign-in repair removes a factor found while off; API-119 closes other set-ups | Tests "SEC-020 (kept) …", TC-341 |
| SEC-021 | **Closed (superseded).** Owner decision Q-12: the switch writes only an activity entry, no alert (R-22 accepted). The alert remains for factors changed outside the app (EC-118/EC-119) | TC-338, TC-360 |
| SEC-022 | **Open → slice B3** (change password, forgot password) | CR-017 §8 |
| SEC-023 | **Closed.** Delete everything no longer touches the setting or the factor | Test "SEC-023 delete everything never touches the sign-in settings …" |
| SEC-024 | **Closed.** Privacy page (en/ar): every sign-in needs a password and a one-time code; the password alone never signs in | Test "SEC-024 the privacy page …" |
| SEC-025 | **Open → condition B-C1.** The column is now read on every app page (`layout.tsx`, `profile.ts`) and at sign-in: deploying the code before the migration is a full outage | Code reading |
| SEC-026 | **Closed (superseded).** No session is revoked on the switch (Q-12), no alert e-mail is queued, and the switch keeps no provider session (DEV-164). The sign-in challenge still holds the sealed AAL1 provider session while the app is on (≤ 30 minutes, never sent to the browser), as before | Code reading |

### 9.6 Conditions and owner decisions

Conditions (verdict **pass with conditions**):

| # | Condition | Who / when |
|---|---|---|
| B-C1 | SEC-025: apply `20261215000000_sign_in_security.sql` to staging (and later production) **before** the B1/B2 code is deployed there, with the owner's approval (Q-24); never roll it back while this code runs | Owner + devops, at each deploy |
| B-C2 | SEC-019: on staging **before the reworked A5 is deployed** and on production before the first sign-in: C-15 Send Email Hook (HTTPS, `…/api/v1/webhooks/auth-email`, secret in `SUPABASE_AUTH_HOOK_SECRET`), C-16 if the plan allows, C-1, C-2, C-4; add the **e-mail OTP expiry ≤ 300 s** (SEC-029) to the B5 checklist. Resend must be configured, or nobody can sign in while the app is off | Owner (Supabase dashboard, Vercel env), slice B5 |
| B-C3 | `npm run test:supabase` (`tests/supabase/second-factor.test.ts`, incl. the real `generate_link` + `verify token_hash` exchange) green in the CI `supabase` job of PR #88 | CI, before merge |
| B-C4 | The auth e2e specs green: today `17-one-time-code.spec.ts:100` ("Too many requests") and `29-second-factor.spec.ts:60` ("code is wrong or has expired") fail **on the developer's commit too** (identical without this review's fix). Cause: one e2e run sends the shared owner more than **5 e-mailed codes per hour** (RULE-090), so API-120 answers 429 and API-002 sends no new code while the helper reads the previous one. Fix in the test harness only (for example a fake-stack test endpoint that clears the owner's `ops.auth_email_code` history between specs); never relax the limit in the app | Developer, before merge |
| B-C5 | Phase 07 reviews of B3 and B4 before their merges (CR-017 §8); SEC-028 re-checked in B3 | security-reviewer |

Owner decisions: **none new.** R-19, R-22 and R-23 are already accepted. Optional: SEC-029 and SEC-030 can be accepted as
Low residuals for v1 (recommended) or scheduled as tech debt; SEC-028 is planned for B3.

### 9.7 Commands run (2026-12-15)

| Command | Result |
|---|---|
| `scripts/gate-check.sh 7` | OK (gates 01–06 on `origin/main`) |
| SEC-027 regression test against the original `service.ts` / `repo.ts` | **fails** (right code signs in as the 12th parallel entry); passes with the fix |
| `npm run typecheck` | pass |
| `npm run lint` (eslint, prettier, i18n, openapi) | pass |
| `npm test` (vitest + coverage) | 121 files, 1276 tests, pass |
| `npx playwright test tests/e2e/02-sign-in.spec.ts --project=chromium-desktop` (with its setup projects) | pass |
| `npx playwright test tests/e2e/17-one-time-code.spec.ts --project=chromium-desktop` | 23 pass, **1 fail** (`:100`, RULE-090 hourly cap in the harness; same on `6be8629` without the fix) → B-C4 |
| `npx playwright test tests/e2e/29-second-factor.spec.ts --project=chromium-desktop` | 20 pass, **1 fail** (`:60`), 2 not run (serial); same on `6be8629` → B-C4 |
| `npm run test:supabase` | **not run** (no Supabase CLI / Docker here) → B-C3 |
| Secret scan of added lines | nothing found |
