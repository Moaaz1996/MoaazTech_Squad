# Security Review — MoaazTech Squad

| Reviewed commit | Date | Reviewer | ASVS target |
|---|---|---|---|
| `ba5cb99` (main after CR-006) plus the fix commits of this PR on `phase/07-security` | 2026-11-28 | security-reviewer | L2 (NFR-004, architecture.md §9) |
| CR-016 slice A5 (ENH-009, optional second factor): `786088b`..`fdc7e0a` on `feat/ENH-009-optional-mfa` plus the fix commit of this review; see §8 | 2026-12-15 | security-reviewer | L2 (NFR-004 as amended by CR-016) |
| CR-017 slices B1/B2 (e-mailed code, authenticator switch): `533428c`, `6be8629` on `feat/ENH-009-optional-mfa` plus the SEC-027 fix commit; see §9 | 2026-12-15 | security-reviewer | L2 (NFR-004 as amended by CR-017) |
| CR-017 slice B3 (change password, forgot password, forced change): PR #92 head `8c488b6` on `feat/CR-017-change-password` plus the SEC-031..SEC-034 fix commits; see §10 | 2026-12-15 | security-reviewer | L2 (NFR-004 as amended by CR-017) |
| CR-018 slice B3b (password rules, certain save result): `git diff 652146a..df8dfd3` on `feat/CR-017-change-password` (PR #92) plus the SEC-037..SEC-040 fix commit; see §11 | 2026-12-16 | security-reviewer | L2 (NFR-004 as amended by CR-018; R-24 accepted) |
| CR-017 slice B4 (delete by category): `git diff c5a5e27...95f4566` on `feat/CR-017-delete-by-category` (PR #95) plus the SEC-045..SEC-047, SEC-050, SEC-051 fix commits; see §12 | 2026-12-16 | security-reviewer | L2 (NFR-004; RULE-062 / RULE-093 data deletion) |
| CR-020 Wave C design (no code): `cr/020-wave-c-design` at `ade2a4c` plus the design fixes of this review; see §13 | 2026-12-18 | security-reviewer | L2 (NFR-004) + multi-tenant controls (RULE-118, NFR-032, NFR-035, NFR-039) |
| CR-020 revision 3 re-review (no code): `git diff 2fa69a7..bc67099` on `cr/020-wave-c-design` (PR #100) plus the design fixes of this re-review; see §14 | 2026-12-18 | security-reviewer | L2 (NFR-004) + multi-tenant controls |
| CR-020 to CR-028 Wave C **build** (accounts, teams, admin portal, workspace): the code up to `f0b27cf` plus the SEC-097 fix; see §15 | 2026-12-26 | security-reviewer | L2 (NFR-004) + multi-tenant controls |
| CR-032 build (skills, agent memory, language check): the code of the PR with migration `20270118000000`; see §16 | 2026-12-30 | security-reviewer | L2 (NFR-004) + multi-tenant controls |
| CR-033 build (price page, demo, free and lifetime plans): the code of the PR with migration `20270119000000`; see §17 | 2026-12-30 | security-reviewer | L2 (NFR-004) + multi-tenant controls |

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

**CR-017 slice B3 (change password, forgot password, forced change), 2026-12-15:** review in §10, verdict **pass with
conditions**; SEC-031, SEC-032, SEC-033 (Medium) and SEC-034 (Low) fixed; SEC-035, SEC-036 (Low) accepted risk proposed;
SEC-022 and SEC-028 closed, SEC-030 closed except API-007 (conditions B3-C1..B3-C5).

**CR-017 slice B4 ("Delete everything" by category), 2026-12-16:** review in §12, verdict **pass with conditions**;
SEC-045, SEC-046, SEC-047 (Low) fixed; SEC-048 (Low) accepted risk proposed; SEC-049..SEC-053 (Info; SEC-050 and
SEC-051 fixed, SEC-052 → TD-077); TD-075 closed (conditions B4-C1..B4-C3).

**CR-020 Wave C design (tenancy, two regions, admin portal), 2026-12-18:** design review in §13, verdict **pass with conditions**;
SEC-054..SEC-077: 2 High (SEC-054 fixed; **SEC-055 open, owner decision before merge**), 11 Medium (SEC-056..SEC-063 fixed, SEC-064 and
SEC-066 partly fixed, SEC-065 owner decision), 9 Low (all fixed except SEC-074, owner decision), 2 Info (SEC-076 owner question, SEC-077
partly fixed). Conditions W-M1, W-M2 (merge) and W-C1a..W-C7 (slices).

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

> **Updated 2026-12-16 (CR-017 slice B5):** rows C-2 and C-4 changed (leaked-password protection is now **off** and the minimum
> length is 8, SEC-041, CR-018) and the sign-in settings were added. The current owner list is
> [production-settings-checklist.md](production-settings-checklist.md).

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

## 10. CR-017 slice B3 review: change password, forgot password, forced change (2026-12-15)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| `git diff origin/main...feat/CR-017-change-password` (PR #92, head `8c488b6`, on top of B1/B2 = PR #88), plus the fix commits `fix(security): SEC-031 …` .. `SEC-034 …` of this review | 2026-12-15 | security-reviewer (phase 07 agent) | L2 (NFR-004 as amended by CR-017) | CR-017 §8 row **B3 review**: must pass before PR #92 is merged |

> **Plain language for the owner.** I checked that nobody can learn from "Forgot password" whether an address has an
> account, that a reset can never be completed with the mailbox alone while your app is on, that a short password
> really locks the web app down to the change screen (Telegram and jobs keep working), that codes and passwords never
> show up anywhere, that every session really ends after a change or reset, and how the app talks to Supabase.
> I found **three Medium problems and fixed them all**:
> (1) with the authenticator app **on**, changing your password with an **e-mailed** code always failed at Supabase
> (it wants the app-level sign-in for that call), and the app then signed every browser out and sent you a wrong
> "your password was changed" e-mail although nothing had changed; it now uses the call that works and treats a clear
> "no" from Supabase as "nothing changed";
> (2) Supabase cannot store passwords longer than 72 bytes (about 36 Arabic letters or 18 emoji), so such a password
> passed our checks and then failed in the same bad way; it is now refused at once with a clear message;
> (3) someone sending many app-code guesses **at exactly the same moment** could try more than 5 per attempt (at
> sign-in, change or reset); now at most 5 are ever checked.
> One Low item (a way to find out whether an address has an account by first locking it) is fixed too. Two Low items
> need your yes or no (below), and your two questions are answered in §10.5.

**Verdict: PASS WITH CONDITIONS.** No Critical or High finding. SEC-031, SEC-032, SEC-033 (Medium) and SEC-034 (Low) are
fixed in this branch with regression tests that fail on the developer's commit; SEC-035 and SEC-036 (Low) are proposed
as accepted risks. Conditions B3-C1..B3-C5 in §10.6.

### 10.1 Scope and method

Scope (CR-017 §3.1, §3.6, §3.6b, §7 Q-15..Q-20, §8 row B3 review; ADR-004 amendment §6..§7; progress.md §3al,
DEV-167..DEV-171, TD-070..TD-072): account enumeration at API-125/API-126 (answers, timing, side channels), reset
takeover paths and R-23, the forced change (RULE-096) on every route and page, code and password secrecy (RULE-094) on
API-121/122/124..128, attempt limits and atomic claims (codes, app codes, attempts), session revocation (request,
retried job `auth.revoke_sessions`, current session, grants), CSRF and re-authentication on the change endpoints, the
password policy (8..64, leaked check and its fail-open, Q-17), the RULE-066 interaction, races (two confirmations,
reset vs. change), the Supabase calls (`PUT /user`, admin update, `generate_link` for the reset app code), the
migration `20261216000000_password_change.sql`, the alert e-mails, and SEC-022, SEC-028, DEV-160, SEC-029/SEC-030.
Accepted by the owner and not re-litigated: **R-19**, **R-22**, **R-23** (with the app off, the mailbox alone can
reset); I checked that B3 does not make them worse.

Method:
- Line-by-line review of the diff: `modules/auth/service.ts` (`startPasswordChange`, `confirmPasswordChange`,
  `claimAndSetPassword`, `finishPasswordChange`, `requestPasswordReset`/`performPasswordReset`, `verifyPasswordReset`,
  `verifyPasswordResetAppCode`, `completePasswordReset`, `handleProviderEmail`, `sendEmailCode`), `repo.ts`,
  `password-policy.ts`, `supabase-auth-provider.ts`, `schemas.ts`, `_server/guards.ts`, `_server/session.ts`, every
  new route, `jobs/handlers.ts`, the two UI components, the migration, `messages/*.json` and the tests.
- Call-site inventory for the forced change: every reader of the session cookie is `requireOwner` (API) or
  `sessionUser`/`currentUser` (pages). Only five API operations pass `allowWhilePasswordChangeRequired` (GET `/me`,
  sign-out, API-121, API-122, API-124); API-121 refuses `reauthenticate` in the service. Every page with data calls
  `currentUser()` (redirect), and so does the `(app)` layout; `sessionUser()` is used only by the forced screen, the
  forgot-password page, the theme and the i18n config. No server actions exist. Routes without a session (Telegram
  webhook, mail webhook, job tick/run, health) never call `requireOwner`, so Telegram and jobs are not blocked.
- Supabase behaviour checked through Context7 on 2026-12-15 (`/supabase/auth` `internal/api/user.go` `UserUpdate`,
  `admin.go` `adminUserUpdate`, `password.go` `checkPasswordStrength`, `models/user.go` `UpdatePassword`): `PUT /user`
  with a session that is not AAL2 is refused `401 insufficient_aal` when the user has a verified factor; both
  `PUT /user` and the admin update run `checkPasswordStrength`, which refuses more than **72 bytes** with
  `400 validation_failed`; the admin update signs out **every** provider session and both clear the user's recovery
  and one-time tokens.
- Race tests that hold every read of the lockout row until all parallel requests have read it (worst interleaving of
  a real database), as in SEC-027.
- Regression tests for each fix were run against the developer's code: all **7 fail** there (SEC-031 ×3, SEC-032,
  SEC-033 ×2, SEC-034) and pass with the fixes.
- Secret scan of the added lines: nothing (test passwords are plain words; no key-shaped literals). No dependency
  change, so `npm audit` is as in §8.

```mermaid
flowchart LR
  owner([Owner browser]) -- "API-122 current + new password<br/>API-121 change code · API-124 code + new password<br/>(session cookie, X-Requested-With + Origin, 5/min per session)" --> app
  anyone([Anyone on the internet]) -- "API-125 e-mail → always 202<br/>API-126 e-mail + reset code → 401 or resetToken<br/>API-127 resetToken + app code · API-128 resetToken + new password<br/>(10/min per IP)" --> app
  subgraph vercel[Trust boundary: Vercel]
    app[Next.js app<br/>AuthService, requireOwner guard]
    job[[job auth.revoke_sessions<br/>retried, exactly once]]
    mail[Resend adapter]
  end
  subgraph supa[Trust boundary: Supabase]
    auth[Supabase Auth<br/>/token, admin update,<br/>generate_link + verify, factors]
    db[(Postgres ops.auth_challenge<br/>new_password_hmac, attempts,<br/>password_set_at, completed_at<br/>ops.user_session flag)]
  end
  app -- "check current password, admin update,<br/>minted session for the reset app code" --> auth
  app -- "claims, one transaction per step" --> db
  app --> job --> db
  app -- "code, alerts (memory only)" --> mail --> inbox([Owner mailbox])
  pwned[(Pwned Passwords<br/>5 hex of SHA-1)] 
  app -- "k-anonymity range query" --> pwned
```

| Flow | Threat (STRIDE) | Control as built (after this review) | Result |
|---|---|---|---|
| API-125 ask | **I** enumeration (answer, timing); **D** mail bombing | Same `202` body and headers for every address; the lookup and the e-mail run after the answer (`after()`); 10/min per IP; RULE-090 60 s / 5 per hour per account; nothing stored for unknown addresses | OK (TC-354); budget use by strangers → SEC-035 |
| API-126 reset code | **S** code guessing; **I** enumeration | Same `401` for every failure, never `423`; 5 entries per code (SEC-027 claim); wrong codes count to RULE-066 | Lockout side channel → **SEC-034 fixed**; small timing residual (§10.3) |
| API-127 app code | **S/E** mailbox holder takes over an account with the app on (EC-136) | Reset token from API-126 required; app code checked at Supabase with a minted, at-once signed-out session; RULE-066 | Parallel guesses passed the lockout check together → **SEC-033 fixed** |
| API-128 new password | **T** set a password without the codes; **I** current-password oracle | `resetToken` + `email_verified_at` + (`totp_verified_at` when on); policy; admin update; one transaction ends everything | OK; same-as-current try → SEC-036 |
| API-122 / API-124 change | **S** stolen open session changes the password; **R** no trace | Current password (counted) + code; CSRF; per-session limit; HMAC binds the new password to the check; claim with the retried job; alert + activity | App on + e-mailed code never worked and signed everyone out → **SEC-031 fixed** |
| Provider password update | **T/D** unknown vs. refused outcome | 4xx = definite refusal (not changed: job cancelled, no alert); only 5xx / no answer = unknown (DEV-170 fail-safe) | Was: every non-422 answer treated as unknown → **SEC-031**, **SEC-032 fixed** |
| Forced change (RULE-096) | **E** a short-password session uses the app | `requireOwner` refuses with `403 PASSWORD_CHANGE_REQUIRED` except five operations; every data page redirects | OK (TC-358; Telegram/jobs not blocked by construction, TD-071) |
| Revocation | **E** old sessions survive a change or reset | One transaction ends every `user_session` (current too), grants, challenges, codes; retried job if it fails; cookie cleared; provider sessions signed out by the admin update | OK (TC-345, TC-357) |
| Secrecy (RULE-094) | **I** code or password in response, log, Sentry, activity | No code or password in any response; logger redacts `code`, `currentPassword`, `newPassword`, `resetToken`, `changeToken`; Zod errors never echo; activity metadata allow-list empty for the new events; the new log lines carry event names, HTTP status and GoTrue's error code only | OK (TC-351 extended to B3) |

### 10.2 NFR-004, ASVS level 2 and the password flows

| ASVS 4.0.3 | Requirement (short) | Result for B3 |
|---|---|---|
| 2.1.1 / 2.1.2 | At least 8 characters; at least 64 allowed | Pass: 8..64 Unicode characters after NFC; **plus** the provider's 72-byte limit as `too_long` (SEC-032). 64 ASCII characters are always allowed; with Arabic letters the real maximum is 36, which ASVS 2.1.2 ("at least 64") does not meet for non-ASCII text: an inherent bcrypt limit of Supabase Auth, stated to the owner in the UI text |
| 2.1.3 / 2.1.4 | No truncation; any printable Unicode | Pass: never truncated (refused instead of bcrypt truncation); any characters, NFC only for counting and sameness |
| 2.1.5 / 2.1.6 | User can change the password; needs current and new | Pass: API-122 needs the current password (checked at Supabase, counted) and then a code → **SEC-022 closed** |
| 2.1.7 | Checked against breached passwords | Pass with fail-open by owner decision Q-17 (warning and a log line; k-anonymity, only 5 hex characters leave the server, `Add-Padding`) |
| 2.1.9 | No composition rules | Pass ("any characters"; a provider `characters` rule is a configuration error and now answers 503 without ending sessions) |
| 2.2.1 | Anti-automation | Pass after **SEC-033** (5 app codes per attempt) and SEC-027 (5 per e-mailed code); per-IP 10/min on the public reset steps; RULE-066 |
| 2.2.3 | Notify on credential change | Pass: "password changed" / "password reset" alert in-app and by e-mail; no false alert on a definite refusal any more (SEC-031) |
| 2.5.1 / 2.5.2 / 2.5.4 | Recovery secret not sent in clear, no hints, no shared accounts | Pass: reset code by e-mail only (6 digits, 10 min, single use, keyed hash at rest); no secret questions |
| 2.5.6 | Forgotten-password flow uses a secure recovery mechanism (e.g. TOTP, OTP) | Pass: reset code + app code when on; R-23 (mailbox alone with the app off) accepted by the owner |
| 2.5.7 | If authentication factors are lost, identity proofing at the same level as enrolment | Partly: app on + phone lost needs the operator runbook C-14 (by design, EC-131) |
| 3.3.1 / 3.3.3 | Logout and session end after a credential change | Pass: every app session ends, the current one too, with the retried job as back-up (EC-124); Supabase provider sessions all signed out by the admin update |
| 4.2.2 / 13.2.3 | CSRF | Pass: API-121/122/124 use `requireOwner` (`X-Requested-With: msq` + `Origin`); the public reset steps carry no cookie and change nothing without the reset token |
| 7.1.1 / 7.1.2 | No credentials or codes in logs | Pass (TC-351 plus logger unit test) |
| 8.3.4 | Sensitive data inventory | Pass: only a keyed HMAC of the new password (EC-142) and the sealed AAL1 provider session (app on only, TD-070) are stored, never a password |

### 10.3 Findings (CR-017 B3)

| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-031 | Medium | A04 / CWE-754, CWE-841 | `service.ts` `confirmPasswordChange` (`provider.updatePassword(accessToken, …)` = `PUT /user` with the AAL1 provider session of API-122); `supabase-auth-provider.ts` `passwordUpdate` (every non-422 answer threw `SERVICE_UNAVAILABLE`) | GoTrue refuses `PUT /user` with `401 insufficient_aal` when the person has a verified factor and the session is not AAL2. With the app **on** and "E-mail me a code" (always offered, Q-2) the change could **never** succeed; worse, the refusal was treated as an unknown outcome (DEV-170), so the claimed attempt kept the revocation job: **every session ended and a "Your password was changed" alert was sent although the password had not changed**. The same false path followed any other definite refusal (expired provider session, `reauthentication_needed`, rate limit, a `characters` rule). The fake provider did not model AAL2 for this call, so TC-342 "app on, e-mail" passed. | Context7 `/supabase/auth` `user.go` `UserUpdate` (`HasMFAEnabled() && !session.IsAAL2()` → `insufficient_aal`); tests "SEC-031 …" fail on `8c488b6` (422 instead of 200; sessions ended on a refusal) | **Fixed:** API-124 sets the password with the admin update (`PUT /admin/users/{id}`), as API-128 does: it runs the same `checkPasswordStrength` (so the CR's reason for `PUT /user` does not hold, as the developer noted) and signs out every provider session; same-as-current was already checked at API-122 against the verified current password. The adapter now returns every **4xx** as a definite refusal `{ok:false}` (policy reasons → `422`; anything else → `503` "not changed, start again"), the job is cancelled, `password_set_at` is cleared (DEV-160), no session ends and no alert is sent; only 5xx or no answer is unknown. With the app off the provider session of API-122 is signed out at once and not stored (reduces TD-070). Fake provider models `insufficient_aal`; a Supabase-stack test proves both GoTrue answers | **Fixed** |
| SEC-032 | Medium | A04 / CWE-20, CWE-1173 | `password-policy.ts` `lengthReasons` (8..64 characters only) | Supabase stores bcrypt hashes and refuses a password over **72 bytes** (`400 validation_failed`). An Arabic letter is 2 bytes and an emoji 4: a 37-letter Arabic passphrase (74 bytes) passed every app check, a code was sent, and then the provider refused it; with the old mapping this ended every session and sent a false alert (change), or closed the reset for good. In a bilingual Arabic/English product this is a plausible owner choice | Context7 `password.go` `MaxPasswordLength = 72`; test "SEC-032 …" fails on `8c488b6` (200 and a code sent for 37 Arabic letters) | **Fixed:** `too_long` also when the password as typed is over 72 bytes in UTF-8 (before any code, at API-122, API-128 and `owner:create`); UI texts (en/ar) say "fewer with Arabic letters or emoji (at most 72 bytes)"; openapi info notes it. The owner should read the Arabic text | **Fixed** |
| SEC-033 | Medium | A07 / CWE-362, CWE-307 | `service.ts` `verifyPasswordResetAppCode` (API-127), `confirmPasswordChange` (`totp`), `verifySignIn` (`totp`, = SEC-030) | The RULE-066 lockout is read at the start of a request and written after the app code was compared, so parallel guesses from many IPs all pass the check; nothing capped app codes per attempt. At API-127 this needs only the mailbox (a reset token), and the app code is the **only** thing that keeps a mailbox holder from resetting an account whose app is on (EC-136, the condition of R-23). Burst size was bounded only by IP count and Supabase's own verify limits | Tests "SEC-033 …" (12 parallel entries, right code last): on `8c488b6` the right code was **accepted** at API-127 and **signed in** at API-003 | **Fixed:** `repo.claimAppCodeEntry` claims one entry with `UPDATE … SET attempts = attempts + 1 WHERE … attempts < 5 RETURNING` (row lock, re-checked predicate) **before** the provider compares the code, on the sign-in, change and reset challenge. At most 5 app codes per attempt whatever the concurrency; with at most 5 reset codes per hour (RULE-090) that is ≤ 25 app-code guesses per hour at the reset. Uses the existing `attempts` column (0..5 check); the B3 migration only updates its comment | **Fixed** (SEC-030 closed for API-003; API-007 residual, below) |
| SEC-034 | Low | A07 / CWE-204 | `service.ts` `verifyPasswordReset` (API-126) | Wrong reset codes were counted towards RULE-066 only for an existing address with an open reset. Recipe: API-125 for an address, 5 wrong codes at API-126, then API-002 answers **`423`** if the address has an account and `401` if not (lockout is keyed by the e-mail hash for every address). Defeats RULE-095 "identical answer" (EC-133); low value in a one-owner product | Test "SEC-034 …" fails on `8c488b6` (`401 INVALID_CREDENTIALS` vs. `423`) | **Fixed:** the lockout key is the typed address; every API-126 failure (unknown address, no open reset, wrong code) is counted the same way; a lock answers `401` for every address. Residual: an existing address with an open reset does one more `UPDATE` (the code-entry claim) than an unknown one (a few ms; with the 10/min per-IP limit and the lockout after 5, not practically measurable) | **Fixed** |
| SEC-035 | Low | A04 / CWE-799, CWE-400 | `service.ts` `performPasswordReset` + `issueEmailCode` (RULE-090: 5 codes per person per hour, **all purposes**) | Anyone who knows the owner's address can request 5 reset codes per hour (one every 60 s) with no password. They use up the owner's shared hourly code budget, so with the app **off** the owner cannot get a sign-in code for up to an hour, again every hour, and the mailbox receives up to 120 reset e-mails a day (Resend free plan: 100 a day, ADR-011, so other e-mails may stop). Same class and size as **SEC-016** (repeated 15-minute lockout by anyone who knows the address, accepted 2026-11-28); a new reset request also ends an older reset once its own code was sent (the owner continues with the new code) | Code reading | Owner decision: **accept** (recommended for v1; the app on gives the owner a way in that needs no e-mail), **or** a CR for a sub-limit (for example at most 3 reset codes per hour, so at least 2 sign-in codes always remain; still within RULE-090's "at most 5") and a daily cap per account | **Accepted risk proposed** (owner sign-off) |
| SEC-036 | Low | A07 / CWE-204 | `service.ts` `completePasswordReset` (same-as-current: one provider sign-in try with the new password) | Whoever holds a valid reset token (reset code, and the app code when on) can test candidate passwords against the **current** one at API-128 without being counted (`422 same_as_current`), 10 per minute per IP for at most 10 minutes per reset. Such a person can already reset the password (R-23), so the extra gain is learning the old password without changing it (for reuse elsewhere); needs the mailbox | Code reading | Accept (RULE-092 asks for "not the current one", and the provider's admin update has no same-password check). Optional later: count same-as-current refusals on the reset (at most 5) | **Accepted risk proposed** (owner sign-off) |

Checked and found correct (no finding):
- **Enumeration at API-125.** Identical status, body and headers for owner, unknown, upper-case-with-spaces and locked
  addresses; the work runs in `after()` (TC-354 median difference < 100 ms; real Resend latency is outside the answer
  by construction, TD-072). The per-IP `429` does not depend on the address.
- **Reset takeover paths.** API-127 and API-128 find the reset only by the hash of a fresh 256-bit token issued at
  API-126 (the API-125 token is random and never given out); `email_verified_at` is required; with the app on,
  `totp_verified_at` is required at API-128 and API-127 refuses when the app is off (`409`), so the mailbox alone never
  completes a reset of an app-on account. A newer reset closes the older one. All steps are bound to the 30-minute
  ceiling. Supabase's own `/recover` stays refused by the hook (C-15). R-23 is not made worse.
- **Change attempt binding.** The `changeToken` is found only with the same session **and** user (`findOpenChallenge`
  scope); another session gets `409`; the new password is bound to the check by an HMAC keyed from the KEK and the
  token (constant-time compare; mismatch closes the attempt, not counted, EC-142). A wrong current password is counted
  and no code is sent (Q-15); a policy refusal after a correct current password is a current-password oracle only for
  the holder of a live session, and the current password check itself is counted.
- **Atomic claims and races.** Two confirmations: `claimPasswordAttempt` (`used_at is null`) lets exactly one win
  (TC-345). Reset vs. change: different attempts, both may set a password (last writer wins at Supabase), each ends
  every session and alerts; whichever finishes first closes the other attempt if it is not yet claimed
  (`endEverySession` closes every open challenge). Request vs. job: `completePasswordAttempt` makes step 3 run exactly once (row lock on `completed_at`).
- **Session revocation.** Every `ops.user_session` of the person is revoked, the current one included, with its
  `reauth_grant` rows; open challenges and e-mailed codes end; the cookie is cleared; the job (30 s, retries 15/30/60
  s, `maxAttempts` 6, ids only in the payload) does the same if the request could not. The admin update also signs
  out every Supabase session and clears one-time tokens. Realtime tokens are short-lived and read-only (API-044,
  pre-existing, Info). Telegram links stay by decision (Q-16).
- **Forced change (RULE-096).** Complete as listed in §10.1; only the yes/no is stored, never the length; the flag
  disappears with the sessions after a change or reset; `PATCH /me`, API-007, API-121 `reauthenticate` and every other
  route answer `403 PASSWORD_CHANGE_REQUIRED`. TD-071 (no dedicated Telegram/jobs test) stays Low.
- **Policy and the leaked-password check.** 8..64 after NFC (+72 bytes, SEC-032); same-as-current with the verified
  current password (change) or one provider try (reset, SEC-036); Pwned Passwords: SHA-1 of the password as typed,
  only 5 hex characters sent, padded responses, 3 s time-out; any failure is `unavailable` → accepted with a warning
  and the log line `auth.leaked_password_check_unavailable` without any part of the password (Q-17 fail-open, owner
  decision). Supabase's own HIBP setting is not relied on.
- **Lockout interaction.** Wrong current password (API-122), wrong change code (API-124), wrong reset code (API-126)
  and wrong reset app code (API-127) count towards RULE-066; codes are not sent while locked (API-121, API-125);
  `422 PASSWORD_TOO_WEAK` is never counted (DEV-168). A completed change or reset records a success.
- **Code secrecy (RULE-094).** TC-351 now drives the B3 routes (change with e-mail and app code, wrong code, mail
  failure, resend; reset with wrong and right reset and app codes, complete, mail down) and scans responses, headers,
  logs through the production redaction and every table. The new log lines of this review carry only event names,
  an HTTP status and GoTrue's `error_code` (regex-filtered). Alert texts hold no code (TC-346).
- **Hook (API-123).** **SEC-028 closed:** a factor enrolled while the app is off and no `authenticator_on` set-up is
  open (or used in the last 10 minutes) raises `authenticatorAddedOutside` (in-app + e-mail); the switch stays silent.
  **DEV-160 resolved:** a provider "password changed" notice within 10 minutes of the app's own claim raises no second
  alert; after this review a refused change clears `password_set_at`, so a later outside change is still reported.
- **Migration `20261216000000_password_change.sql`.** Additive only; `password_change_required` `not null default
  false` on sessions (existing sessions unmarked); the new challenge columns are nullable with check constraints that
  tie each to its purpose (`new_password_hmac` exactly for `password_change`, 64 hex; reset steps only for
  `password_reset`; `password_set_at`/`completed_at` only for change and reset). No grant, RLS policy, `aal2` policy or
  publication changes (diff tests); `ops` stays server-only. This review adds only a column **comment** (SEC-033).
  The deploy-order rule SEC-025 applies again (the session lookup reads the new column) → B3-C1.

**Status of earlier items in this area**

| ID | Status after B3 | Evidence |
|---|---|---|
| SEC-022 | **Closed.** In-app change password (current password + code; every session ends; alert) and forgot password exist; the lockout and Telegram alerts point to Settings → Security → Change password | TC-342, TC-346 |
| SEC-028 | **Closed** in B3 (alert on a factor enrolled outside the app while it is off) | TC-337 (updated), TC-347 |
| DEV-160 | **Resolved** (no double alert for the app's own change; refused changes no longer mask outside changes) | TC-347, test "SEC-031 a definite provider refusal …" |
| SEC-029 | **Open, Low → B5 checklist** (e-mail OTP expiry ≤ 300 s). B3 adds one more user of minted sessions (API-127); SEC-033 caps it at 5 mints per reset, and a completed change or reset clears the user's recovery and one-time tokens at Supabase (admin update), which also ends any lingering minted OTP | Context7 `models/user.go` `UpdatePassword` |
| SEC-030 | **Closed for API-003** (SEC-033). **Residual, Low:** API-007 re-authentication with `totp` has no challenge row to claim; it needs a live session **and** the password, and is limited to 5/min per session, so parallel guesses need a stolen session. Tech debt TD-073 | Code reading |
| SEC-025 | **Open → B3-C1** (deploy order for the new migration) | Code reading |
| SEC-019 | **Open → B5** (hosted settings). B3 adds: keep "Secure password change" and "Require current password" **off** (the admin update ignores them, but `PUT /user` callers would break); HIBP fail-closed is irrelevant (the app checks itself) | ADR-004 §7 |

### 10.4 Migration and documents

- Migration reviewed in §10.3; not applied anywhere; the review did not touch any database.
- **Documents that now differ from approved text (for the next document CR, not changed here):** CR-017 §3.6 step 3
  and ADR-004 amendment (line ~250) say the change uses `PUT /user` "so Supabase's policy applies; the admin update
  would skip it". Current GoTrue runs the policy in both and `PUT /user` cannot work with an AAL1 session when a factor
  is verified (SEC-031); the build now uses the admin update for both change and reset. CR-017 §2 (lines 99..101) has
  the same outdated statement. RULE-092's "64 characters" needs the note "and at most 72 bytes" (SEC-032). The as-built
  openapi, api-documentation and sequence diagram of API-124 were updated in this PR.

### 10.5 The developer's two questions

1. **Owner decision 2026-12-16 overrides this recommendation:** an unknown provider answer is now treated as a refusal (job cancelled, no session ends, no alert, `503` "try again"; test "DEV-170 no answer from the provider counts as a refusal"). Accepted residual risk: in the rare case Supabase did set the password but gave no answer, the other sessions stay signed in until the owner changes the password again or signs them out. The reviewer's original reasoning follows for the record.
   **DEV-170 (unknown provider answer: sessions still end and the alert is still sent).** **Acceptable, now that it
   is limited to truly unknown outcomes.** Before this review every non-422 answer counted as "unknown", which caused
   SEC-031 and SEC-032. Now only a time-out, a network failure or a 5xx keeps the job: if the password did change,
   leaving the old sessions alive would be the worse error (EC-124), and the alert tells the owner to act only "if
   this was not you". A definite "no" from Supabase (any 4xx) cancels the job, sends nothing and answers "start again".
   Optional wording improvement for a later CR: "Your password was changed, or a change was being made when the
   connection failed."
2. **TD-070 (abandoned change keeps a provider session until it expires, 1 hour).** **Accept as Low; no clean-up job
   needed for v1.** After this review the provider session is kept **only when the app is on** (for "Use my app");
   with the app off it is signed out at once. What remains is an AAL1 token sealed with the KEK in
   `ops.auth_challenge`, never sent to the browser, useless at the Data API (`aal2` policies, C-1) and unable to change
   the password at Supabase without AAL2 (SEC-031 evidence). Reaching it needs the database **and** the KEK. A later
   option: verify the app code at API-124 with a minted session (as API-127 does) and store nothing. Do not shorten
   the Supabase JWT lifetime below 30 minutes while it is kept (the "Use my app" step would fail with "start again").

### 10.6 Conditions and owner decisions

Conditions (verdict **pass with conditions**):

| # | Condition | Who / when |
|---|---|---|
| B3-C1 | SEC-025: apply `20261216000000_password_change.sql` to staging (and later production) **before** the B3 code is deployed there, with the owner's approval; the session lookup reads the new column on every signed-in request, so code first is a full outage | Owner + devops, at each deploy |
| B3-C2 | `npm run test:supabase` green in the CI `supabase` job of PR #92, including the new "SEC-031 SEC-032 … against GoTrue" test (real `insufficient_aal` and 72-byte answers) | CI, before merge |
| B3-C3 | The owner reads the changed Arabic texts `changePassword.rules` and `changePassword.reason_too_long` (SEC-032) in the PR | Owner, before merge |
| B3-C4 | B5 checklist additions: e-mail OTP expiry ≤ 300 s (SEC-029); keep "Secure password change" and "Require current password" off; Resend configured (no code, no change, no reset otherwise) | Owner, slice B5 |
| B3-C5 | Next document CR corrects CR-017 §2/§3.6 and ADR-004 on `PUT /user` vs. admin update, and adds "at most 72 bytes" to RULE-092 (§10.4) | Business analyst / architect, next CR |

Owner decisions:
- **SEC-035** (strangers can use up the 5 codes per hour with "Forgot password"): accept for v1 (recommended, same as
  SEC-016) or ask for a CR with a reset sub-limit.
- **SEC-036** (a reset-token holder can test guesses against the current password): accept (recommended).
- **DEV-170** and **TD-070**: answers in §10.5 (accept both as they are now).

### 10.7 Commands run (2026-12-15)

| Command | Result |
|---|---|
| `scripts/gate-check.sh 7` | OK (gates 01–06 on `origin/main`) |
| New tests "SEC-031 …".."SEC-034 …" against the developer's `service.ts`, `repo.ts`, `password-policy.ts`, `supabase-auth-provider.ts` | **7 fail** (as described in §10.3); all pass with the fixes |
| `npm run typecheck` | pass |
| `npm run lint` (eslint, prettier, i18n 1,487 keys, Redocly) | pass |
| `npm test` (vitest + coverage) | 124 files, 1,333 tests, pass |
| `npm run build` | pass |
| `npx playwright test` (every project, after the fixes) | 207 passed (chromium-sign-in 19, setup 1, chromium-desktop 156 incl. `30-password.spec.ts`, chromium-mobile-360 30, chromium-delete-everything 1); none failed or flaky |
| `npm run test:supabase` | **not run** (no Supabase CLI here) → B3-C2 |
| Secret scan of added lines | nothing found |

## 11. CR-018 slice B3b review: password rules and a certain save result (2026-12-16)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| `git diff 652146a..df8dfd3` on `feat/CR-017-change-password` (PR #92; the B3 part was reviewed in §10 at `652146a`), without the doc-only changes of the main merge `d3ca6d3`, plus the fix commit `980abcb` (`fix(security): SEC-037 SEC-038 SEC-039 SEC-040 …`) of this review | 2026-12-16 | security-reviewer (phase 07 agent) | L2 (NFR-004 as amended by CR-018; deviations R-24 accepted by the owner, Q-5) | CR-018 §8 row **B3b review**: must pass before PR #92 is merged |

> **Plain language for the owner.** I checked the new password rules and the new "the save result is never unknown"
> logic. The important parts are sound: the server enforces the rules on every screen even if someone skips the
> browser; sign-in and the "current password" field still accept your old password; the waiting copy of a new
> password is encrypted with the app's key, never logged or sent anywhere, and deleted on every ending (saved, not
> saved, after 24 hours, after a restart); and the result is written exactly once even when the request, the
> background check and the hourly job race. Nobody but you (signed in with your code, or holding your mailbox and,
> when it is on, your app) can start a save, so the new "a change is still being confirmed" answer cannot be used by
> a stranger to block you.
> I found **no Critical, High or Medium problem**. I fixed **four Low** items: (1) the size of the encrypted copy
> showed the exact length of the new password; (2) the log filter (a safety net) did not know the new "confirm
> password" and "save token" fields; (3) `owner:create` did not run the leaked-password check; (4) the two save
> endpoints had no explicit time limit on Vercel, so with a short project default a slow Supabase could cut the
> request before you see "We couldn't confirm the change yet" (now 90 seconds; the worst case is about 60). The
> GitHub CodeQL warning on `service.ts` is the same false alarm as before. Two Low items need your yes or no (§11.6).

**Verdict: PASS WITH CONDITIONS.** No Critical, High or Medium finding. SEC-037..SEC-040 (Low) are fixed in this branch
with regression tests that fail on `df8dfd3`; SEC-041 and SEC-042 (Low) are proposed as accepted risks; SEC-043 and
SEC-044 are Info. Conditions B3b-C1..B3b-C4 in §11.6.

### 11.1 Scope and method

Scope (CR-018 §3.1, §3.4, §3.6 option A, §7.1 incl. Q-1..Q-8, §8 row B3b review; progress.md §3al CR-018 part,
DEV-172..DEV-181, TD-074; API-129): the sealed pending password (encryption, binding, every terminal path, grants and
RLS, logs, job payloads, responses, export and purge), the exactly-once finish (request, retry chain, hourly resume,
24-hour end, late answers, DEV-177), the pending state (`409 PASSWORD_SAVE_PENDING`, API-129, the `saveToken`), server
enforcement of RULE-097 on API-122, API-124, API-128 and `owner:create`, the forced change for non-compliant passwords
(RULE-096 as amended), code secrecy (RULE-094, TC-379), enumeration and timing at the reset, time-outs and Supabase
rate limits, the migration `20261217000000_password_save_check.sql`. Accepted by the owner and not re-litigated:
**R-24** (the rules differ from ASVS 2.1.2 / 2.1.4 / 2.1.9, Q-5), **R-25** (a sealed copy exists while a save is
pending, Q-6 option A), **Q-7** (24-hour end).

Method:
- Line-by-line review of `src/lib/password-policy.ts`, `modules/auth/password-policy.ts`, `service.ts`
  (`policyReasons`, `startPasswordChange`, `confirmPasswordChange`, `saveNewPassword`, `finishPasswordSave`,
  `checkPasswordSave`, `endUnconfirmedSave`, `resumePendingPasswordSaves`, `passwordSaveStatus`,
  `completePasswordReset`, the sign-in flag), `repo.ts` (claim, lock, finish, status, resume, `appSetPasswordSince`),
  `supabase-auth-provider.ts` (answer classes, time-out), `owner-setup.ts`, `scripts/create-owner.ts`, `schemas.ts`,
  `jobs/handlers.ts`, `privacy/repo.ts` (housekeeping), `privacy/export.ts` and `account-data.ts`, the four routes,
  `_server/profile.ts`, `_server/container.ts`, the three components, `lib/crypto/envelope.ts`, `lib/logger.ts`, the
  migration and the tests.
- Interleavings of the request, the job chain and the hourly resume worked through against the SQL guards
  (`where save_state = 'pending'`, `used_at is null`, the per-person advisory lock); the existing race test TC-377
  (three parallel checks) re-run.
- Regression tests for each fix were run against `df8dfd3`: all **4 fail** there (SEC-037, SEC-038, SEC-039, SEC-040)
  and pass with the fixes.
- This review was interrupted once by a usage limit and finished in a second run, which re-checked every fix and test
  of the first run and corrected SEC-040 (60 s → 90 s, see §11.3).
- Secret scan of the added lines: nothing (test values built from parts). No dependency change, so `npm audit` is as
  in §8.

```mermaid
flowchart LR
  owner([Owner browser]) -- "API-122 current + new + confirm<br/>API-124 code + new password<br/>(session, CSRF, 5/min per session)" --> app
  anyone([Anyone on the internet]) -- "API-128 resetToken + new + confirm (10/min per IP)<br/>API-129 saveToken → pending / saved / not_saved (30/min per IP)" --> app
  subgraph vercel[Trust boundary: Vercel]
    app[Next.js app<br/>RULE-097 check, saveNewPassword<br/>password in memory only]
    job[[job auth.password_save_check<br/>payload: attempt id only<br/>30 s for 10 min, then 2 min, until 24 h]]
    hourly[[hourly maintenance<br/>resumes a lost chain]]
  end
  subgraph supa[Trust boundary: Supabase]
    auth[Supabase Auth<br/>PUT /admin/users/id]
    db[(ops.auth_challenge<br/>save_state, save_token_hash,<br/>save_deadline, pending_password<br/>= AES-256-GCM with the KEK, padded, AAD attempt+person)]
  end
  kek{{APP_KEK<br/>Vercel env only}}
  app -- "claim + sealed copy + first check (one transaction)" --> db
  app -- "admin update, 7.5 s, up to 3 calls" --> auth
  job -- "open copy in memory, same update" --> auth
  job --> db
  hourly --> job
  kek -. seals / opens .-> app
  kek -. opens .-> job
```

| Flow | Threat (STRIDE) | Control as built (after this review) | Result |
|---|---|---|---|
| Sealed pending password | **I** password read from the database, a backup or a log | Envelope encryption with the KEK (ADR-014): fresh DEK, AES-256-GCM, AAD `password-save:<attempt>:<person>`; padded to 64 bytes (SEC-037); only `findPendingSave` selects it; never in a job payload (id only), response, activity entry or log (TC-379); `ops` has RLS on and no grant to `anon`/`authenticated` (table-level revoke covers the new columns); excluded from the export; deleted in the statement that writes the result | Length leak → **SEC-037 fixed**; residues in backups / DEV-174 → SEC-042 |
| Finish | **T** two results, a refusal after a success, a late 2xx | One `update … where save_state = 'pending'` writes the result, deletes the copy and, in the same transaction, ends the sessions, writes the activity and the alert (dedupe key per attempt); the losing run reads the written state | OK (TC-377: request vs. three parallel checks) |
| Pending state | **D** owner locked out of change and reset | `409` only for a person with a pending save, which only that person can start (session + current password + code, or reset token + app code when on); the save ends at the first answer from Supabase or at 24 h | OK; residual → SEC-044 (Info) |
| API-129 | **I** account enumeration, status oracle | Public, `saveToken` 256-bit random, only its SHA-256 stored (unique index); unknown, old and malformed tokens get the same `404`; answers only `pending`/`saved`/`not_saved`; `no-store`; 30/min per IP | OK |
| Rules | **T** browser checks bypassed (EC-160) | `policyReasons` on API-122 (with `confirmPassword`) and API-128 (with `confirmPassword`); API-124 is bound to API-122 by the keyed HMAC; `owner:create` uses the same function; leaked check after the rules (DEV-178) | OK; `owner:create` leaked check → **SEC-039 fixed** |
| Forced change | **I** password length stored | `passwordChangeRequired: !meetsPasswordRules(password)` at sign-in, a boolean only; the password and its length stay in memory | OK |
| Logs | **I** confirm value or save token in a log line | No log line carries them; the redaction list now also covers `confirmPassword`, `saveToken`, `pendingPassword`, `pending_password`, `sealedPassword` | Safety net → **SEC-038 fixed** |

### 11.2 NFR-004, ASVS level 2 and B3b

| ASVS 4.0.3 | Requirement (short) | Result for B3b |
|---|---|---|
| 2.1.1 | At least 12 (L1 text) / 8 with MFA context | Pass at 8 (as in §10.2; every sign-in also needs a code) |
| 2.1.2 | At least 64 characters allowed | **Deviation, accepted (R-24, Q-5):** maximum 20 |
| 2.1.3 | No truncation | Pass: a longer password is refused (`too_long`), never cut |
| 2.1.4 | Any printable Unicode, spaces included | **Deviation, accepted (R-24):** the 94 printable ASCII characters only (owner decision A-3) |
| 2.1.7 | Checked against breached passwords | Pass on change and reset (fail-open, Q-17); `owner:create` after **SEC-039** |
| 2.1.8 | Strength feedback | Pass: live rules list (RULE-098) |
| 2.1.9 | No composition rules | **Deviation, accepted (R-24):** four required character types (owner decision A-2) |
| 2.2.3 | Notify on credential change | Pass: "changed" / "reset" alert on saved (request or background), in-app notice on a background "not saved" of a change (Q-8), e-mail at the 24-hour end (Q-7) |
| 3.3.1 / 3.3.3 | Sessions end after a credential change | Pass: every app session ends in the transaction that records "saved" and at the 24-hour end; while pending, sessions continue by design (the change is not confirmed) |
| 6.2.1 / 6.4.1 | Approved authenticated encryption, keys outside the database | Pass: AES-256-GCM envelope, KEK in the environment, versioned keyring; an unreadable copy ends the save as Q-7 |
| 7.1.1 / 7.1.2 | No credentials in logs | Pass (TC-379; SEC-038 safety net) |
| 8.3.4 / 8.3.8 | Sensitive data inventory and retention | Pass: the sealed copy is listed in data-model §2.11, kept at most 24 h (deleted on the result, at the deadline, never purged early by housekeeping); backups → SEC-042 |
| 11.1.6 | Concurrency of business logic | Pass: exactly-once finish under the SQL guard; per-person advisory lock for a new save |

### 11.3 Findings (CR-018 B3b)

| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-037 | Low | A02 / CWE-200 | `service.ts` `saveNewPassword` (`sealToBlob(keyring, newPassword, …)`) | AES-GCM keeps the length of the plaintext, so `octet_length(pending_password)` = 91 + the length of the new password: anyone who can read `ops.auth_challenge` or a backup (and, with DEV-174, for every save, not only pending ones) learned the exact length (8..20) of the new password. The CR and the migration say no password length is stored in clear (the same principle as RULE-096's boolean) | Test "SEC-037 …" fails on `df8dfd3` (99 bytes for 8 characters, 111 for 20) | **Fixed:** the password is sealed as `2-byte length ‖ password ‖ zero bytes`, padded to a multiple of 64 bytes (every RULE-097 password → 155 bytes); the padded buffer is zeroed after use; a malformed copy is treated like an unreadable one (Q-7 ending). No stored rows to migrate (the migration is applied nowhere) | **Fixed** |
| SEC-038 | Low | A09 / CWE-532 | `lib/logger.ts` `REDACTED_KEYS` | The redaction list (the safety net of RULE-094 / NFR-025) knew `password`, `currentPassword` and `newPassword` but not the new body field `confirmPassword` (a full clear password), nor `saveToken` or the sealed copy's names. No current log line passes them; a future `logger.x({ body })` or a field copied into a log would have written the confirm value in clear | Test "SEC-038 …" fails on `df8dfd3` (the confirm value appears in the log line) | **Fixed:** `confirmPassword`, `saveToken`, `pendingPassword`, `pending_password`, `sealedPassword` added to the list | **Fixed** |
| SEC-039 | Low | A07 / CWE-521 | `owner-setup.ts` `createOwner`, `scripts/create-owner.ts` | RULE-097 "not a known leaked password" applies to `owner:create` (CR-018 §3.1, decision B-4), but `owner:create` checked only the composition rules: a compliant leaked password such as the TC-372 example was accepted | Test "SEC-039 …" fails on `df8dfd3` (the identity is created) | **Fixed:** the script runs the same Pwned Passwords range check before connecting (leaked → refused with the "weak" text; unreachable → accepted with a notice, Q-17); `createOwner` takes an optional `leakedPasswords` check (`found_in_breach`, same reason as the screens) for any other caller | **Fixed** |
| SEC-040 | Low | A04 / CWE-400, CWE-754 | `app/api/v1/auth/password/confirm/route.ts` (API-124), `…/password-reset/complete/route.ts` (API-128) | The in-request save takes up to about 30 s (3 calls of 7.5 s, pauses of 2 s and 5 s). Worst case of the whole request: API-124 with the app code about **60 s** (app-code check, 2 provider calls of up to 10 s; the save; the provider sign-out, up to 10 s), API-128 about **53 s** (sign-in try and its sign-out, up to 10 s each; leaked check 3 s; the save). Neither route set `maxDuration`, so the limit was the project default: 300 s with fluid compute (Vercel's default, Context7 `/websites/vercel`, "Duration limits"), but 10 s (Hobby) / 15 s (Pro) when fluid compute is off. With a short limit Vercel cuts the request: the owner gets a generic error instead of `202` with the `saveToken` ("We couldn't confirm the change yet"), and a retry answers `409 PASSWORD_SAVE_PENDING`. Fail-safe (DEV-174: the background check still finishes the save), but RULE-099's "the owner always sees one of three answers" would not hold. The interrupted first run of this review set 60 s, which is below the API-124 worst case and lower than the fluid default; corrected before commit | Test "SEC-040 …" fails on `df8dfd3` (`maxDuration` undefined) and with 60 s (it derives the worst cases above plus a 15 s margin) | **Fixed:** `export const maxDuration = 90` on both routes, as the repository's other long routes do (`vercel.json`, ADR-007); within the Hobby maximum (300 s) | **Fixed** |
| SEC-041 | Low | A04 / CWE-367 | `supabase-auth-provider.ts` `passwordUpdate`; `service.ts` `saveNewPassword` / `checkPasswordSave` (a refusal after a lost call = not saved) | CR-018 §3.6 trusts a refusal after a call without an answer only when the first call "would have been refused the same way". That holds for the rules and the key, **except** for Supabase's own leaked-password protection, which is fail-open on an HIBP outage: the lost first call may have been applied (HIBP unreachable) and the retry refused `422 weak_password pwned` (HIBP back). The app would record "not saved" while the new password is in effect, and the other sessions stay signed in (the DEV-170 residual risk, in a much narrower form). Similar for `401`/`403` if the secret key is rotated between two calls | Context7 `/supabase/auth` (§10.3 SEC-019 row: HIBP fail-open unless "fail closed"); code reading | Keep Supabase's own **leaked-password protection off** (the app checks itself, Q-17; added to the B5 checklist, B3b-C3), so no refusal can differ between two identical calls; rotate the secret key only with no save pending. Alternative (a CR): treat a `pwned` refusal after a lost call as "no answer" | **Accepted risk proposed** (owner sign-off; condition B3b-C3) |
| SEC-042 | Low | A02 / CWE-212, CWE-226 | `service.ts` `saveNewPassword` (DEV-174: copy written at the claim, before the first call); Supabase backups / PITR | (a) DEV-174 writes the sealed copy for **every** save, not only when it goes pending, so a copy exists for the few seconds of every change or reset. This **is** needed to finish a save whose request dies before an answer (EC-169), and the copy is deleted in the same request when Supabase answers; the extra exposure is a ciphertext for seconds. (b) A deleted value stays in the database's write-ahead log and in backups for their retention period, so "deleted at once" means "unreadable without the KEK" rather than "gone". (c) `privacy/export.ts` still describes `ops.auth_challenge` as "minutes long" (a pending save lasts up to 24 h; the table is excluded from the export and purged by "Delete everything", so this is wording only) | Code reading; data-model §2.11; R-25 | Accept: the copy is AES-256-GCM under the KEK, which is never in the database or its backups, bound to one attempt and one person, and padded (SEC-037). Keep `APP_KEK` out of any database backup or export (ADR-014, unchanged). Reword R-25 to mention backups at the next document CR. (c) fixed in this review: the export's description now says "a pending password save up to 24 hours, encrypted" | **Accepted risk proposed** (owner sign-off) |
| SEC-043 | Info | A09 / CWE-778 | `repo.ts` `appSetPasswordSince` (DEV-160 extended by CR-018 §3.6) | While a save is pending (up to 24 h) every Supabase "password changed" notice is treated as the app's own, so a change made at Supabase by someone else in that window raises no "changed outside the app" alert. Supabase's own recovery stays refused by the hook (C-15), an outside change needs the secret key or a provider session, and the background check would set the owner's new password again on top of it | Code reading; test "US-102 TC-376 DEV-160 …" | None (owner-approved design, CR-018 §3.6). Noted for the B5 staging check of the hook | **Info** |
| SEC-044 | Info | A04 / CWE-645 | `service.ts` `startPasswordChange`, `saveNewPassword`, `completePasswordReset` (`409 PASSWORD_SAVE_PENDING`) | While a save is pending, change and reset answer `409` for up to 24 h. Only the owner can start a save (session + current password + code, or reset token + app code when on; with the app off, a mailbox holder can, which is R-23), so no stranger can trigger it; it lasts only while Supabase gives no answer, in which case no change or reset could work anyway. If Supabase answered `408`/`409`/`429`/`5xx` for this one user only, the owner would wait for the 24-hour end | Code reading; TC-377 | Runbook C-14 addition (B5): how to end a pending save by hand (mark it `not_saved` and delete the copy with the database console) if the owner must reset at once | **Info** (runbook, B3b-C4) |

Checked and found correct (no finding):
- **The sealed copy is never in clear.** Sealed before the claim transaction, opened only in `checkPasswordSave`
  (memory), never in a job payload (`{ challengeId }` only, Zod-validated), response (`202` carries only `saveToken`
  and `checkAgainAfterSeconds`), activity entry or log line (TC-379 scans responses, logs, activity and job rows for
  the clear password and for the copy as hex and base64). `findPendingSave` is the only reader of the column; no
  `select *` on the table; the export excludes the table, "Delete everything" purges it (an orphaned check then finds
  no row and stops). Grants: `ops.auth_challenge` keeps RLS on and `revoke all … from anon, authenticated` from
  `20261122000000`; a table-level revoke covers new columns, and the migration adds no grant, policy or publication.
- **Every terminal path deletes the copy.** Saved and not saved (request or background) and the 24-hour end all use
  `finishPasswordSave` (`pending_password = null` in the same statement); an unreadable or malformed copy ends as
  Q-7 at once; the CHECK `pending_password is null or save_state is not distinct from 'pending'` makes a copy outside
  the pending state impossible (DEV-181). A restart: the claim, the copy and the first check (+45 s) are committed
  together before any call (DEV-174), so a crash at any point is finished by the job; a lost chain is re-queued by the
  hourly job (`pendingSavesWithoutCheck` ignores saves with a queued or running check; stale `running` jobs are
  reclaimed by their lease). Housekeeping never deletes a pending row (so the copy cannot outlive its row unnoticed)
  and keeps a finished one 10 minutes for API-129.
- **Exactly once.** The request checks the state before each retry; the first background check runs at +45 s, after
  the request's own save loop (at most about 30 s after the claim; the loop, not `maxDuration`, bounds it), so they do not overlap in normal operation; when they do (a
  slow request, a duplicate job, the resume), each sends the same password (idempotent in effect) and only the first
  `update … where save_state = 'pending'` writes a result and its side effects; the others read the written state, so
  the request answers what was recorded (a refusal arriving after "saved" answers `200`). A late `2xx` after the
  24-hour end cannot change the record; its only effect would be the new password in force after the owner was told to
  reset, which the reset fixes (fail-safe, Q-7). A refusal is trusted after a lost call only for classes that repeat
  (SEC-041 is the exception).
- **DEV-177 ("same password" on a retry = saved).** Correct: `422 same_password` means the provider's current password
  equals the new one, which is exactly "the new password is in effect"; the app has already refused a new password
  equal to the current one before any call. Per §10 (SEC-036 note) the admin update has no same-password check today,
  so the branch is dormant and harmless.
- **API-129 and the `saveToken`.** 256-bit random (`randomToken`), returned once, kept only in the page's memory (no
  storage, no URL); only `sha256(token)` is stored and looked up through a unique index. A constant-time compare is not
  needed: the database compares hashes of a high-entropy token, so timing reveals nothing about the token; unknown,
  expired and malformed tokens answer the same `404` problem. The answer holds no account data. The endpoint changes
  nothing, so CSRF does not apply.
- **No lock-out by strangers (409).** See SEC-044; API-125/API-126 do not look at the save state, so the reset start
  and the code check answer exactly as before (TC-354 still passes); the `409` at API-128 comes only after a valid
  reset token. `Me.passwordSavePending` is behind the session.
- **Server enforcement of RULE-097.** API-122: `passwordRuleReasons(newPassword, confirmPassword)` + same as the
  verified current password + leaked check → `422` with every reason, no code sent (TC-369); API-124: the new password
  must equal the one checked at API-122 (keyed HMAC, constant-time compare, now without NFC); API-128: the same rules
  with `confirmPassword`, same-as-current by one provider try (SEC-036, now only for compliant passwords); the forced
  change uses API-122/API-124; `owner:create` uses the same function (SEC-039 adds the leaked check). `confirmPassword`
  is required by the request schemas (`strictObject`), bounded to 1,024 characters. The rules never apply to the
  sign-in password (1..256) or `currentPassword` (1..256) (TC-370).
- **Forced change.** Only `password_change_required` (boolean) is stored on the session; the password and its length
  are evaluated in memory at sign-in and not logged (TC-371).
- **Time-outs and Supabase limits.** Each admin call has a 7.5 s abort; `408`, `409`, `429` and `5xx` are "no answer"
  and retried, never "not saved". The background chain makes at most about 20 calls in the first 10 minutes and one
  every 2 minutes after (about 700 a day for one pending save; only one save per person can be pending); admin calls
  use the secret key and are not subject to the per-IP Auth limits of sign-in. The e2e short timings are used only
  with `E2E_FAKES=1` and never on Vercel (`e2eUpstreamOrigin`).
- **Migration `20261217000000_password_save_check.sql`.** Additive only; five null-safe CHECKs tie the save columns
  together (token hash 64 hex; copy only while pending; pending needs copy, token and deadline); a unique index on the
  token hash and a partial index for pending saves per person. No grant, RLS policy or publication change. Not applied
  anywhere; SEC-025 deploy order applies again (B3b-C1).
- **CodeQL "Use of password hash with insufficient computational effort" on `service.ts` line 239 (alert 10, at
  `df8dfd3`): false positive, same as at `8c488b6`.** Line 239 is the `.update(…)` of `newPasswordHmac`: HMAC-SHA-256
  keyed with a key derived from the KEK (never in the database), over the attempt's `changeToken` (256-bit, never
  stored) and the new password. It is not a password store: it only proves at API-124 that the password is the one
  checked at API-122 (EC-142), it is compared in constant time, and it is usable only during the attempt (at most 30 minutes).
  The six sources are the `newPassword` reads of API-122 / API-124 that reach this one sink. No new hash sink of a
  password came with B3b: `padForSeal` / `sealToBlob` encrypt (AES-256-GCM), `sha256Hex` hashes only the random
  `saveToken`, and the SHA-1 of the Pwned Passwords range query is the earlier `password-policy.ts` alert (k-anonymity,
  five hex characters leave the server). Recommendation: dismiss as "false positive" with a link to this section.

**Status of earlier items in this area**

| ID | Status after B3b | Evidence |
|---|---|---|
| SEC-032 | **Closed by design** (at most 20 ASCII characters = 20 bytes; `PASSWORD_MAX_BYTES` removed) | `password-policy.ts`, TC-364 |
| SEC-036 | **Unchanged** (accepted risk proposed in §10): the reset's same-as-current try now runs only for a compliant password | `completePasswordReset` |
| DEV-170 | **Replaced** by RULE-099 (no answer is never treated as a refusal any more; §10.5 item 1 is historical) | TC-374..TC-378 |
| SEC-019 | **Open → B5**, plus: Supabase leaked-password protection **off** (SEC-041) and no Supabase character requirements beyond RULE-097 (a `characters` refusal is logged as a configuration mismatch and answers "not saved") | ADR-004 §7 |
| SEC-025 | **Open → B3b-C1** (deploy order for the new migration) | Code reading |
| SEC-014 | **Unchanged (phase 09)**; CodeQL now runs on PR #92 (the repository is public since 2026-12-11), which covers its SAST part for this PR | PR #92 checks |

### 11.4 The developer's open points

- **DEV-174 (copy written before the first call):** acceptable and needed for EC-169; the added exposure is a padded
  ciphertext for the seconds of the request (SEC-042).
- **DEV-175 (chain of jobs instead of one retried job):** acceptable; the hourly resume and the 24-hour end bound it.
- **DEV-177:** correct (§11.3).
- **DEV-178 (leaked check only when the rules pass):** improves privacy (no hash prefix leaves for a refused password).
- **TD-074 (a page opened during a pending save does not poll):** no security effect; the alert and in-app notice tell
  the owner the result.

### 11.5 Documents

- Not changed by this review (for the next document CR): R-25 should say that a deleted sealed copy remains in
  backups for their retention period (SEC-042); data-model §2.11 can note the 64-byte padding (SEC-037).

### 11.6 Conditions and owner decisions

Conditions (verdict **pass with conditions**):

| # | Condition | Who / when |
|---|---|---|
| B3b-C1 | SEC-025: apply `20261217000000_password_save_check.sql` to staging (and later production) **after** `20261216000000_password_change.sql` and **before** the B3b code is deployed there, with the owner's approval; every change and reset writes the new columns | Owner + devops, at each deploy |
| B3b-C2 | `npm run test:supabase` green in the CI `supabase` job of PR #92 (B3-C2 still stands) | CI, before merge |
| B3b-C3 | B5 checklist additions: Supabase **leaked-password protection off** and no Supabase character requirements (SEC-041, SEC-019); rotate the Supabase secret key only when no password save is pending | Owner, slice B5 |
| B3b-C4 | Runbook C-14 addition: ending a pending password save by hand (SEC-044) | DevOps, slice B5 |

Owner decisions:
- **SEC-041** (a refusal after a lost call is trusted although Supabase's own leaked check can change its mind):
  accept with B3b-C3 (recommended), or ask for a CR that keeps checking after such a refusal.
- **SEC-042** (the encrypted copy is written for every save and stays in backups until they expire): accept
  (recommended; it is unreadable without the app key, which is never in the database).

### 11.7 Commands run (2026-12-16)

| Command | Result |
|---|---|
| `scripts/gate-check.sh 7` | OK (gates 01–06 on `origin/main`) |
| New tests "SEC-037 …".."SEC-040 …" against `df8dfd3` (worktree with the new test files) | **4 fail** (SEC-037: 99 vs 111 bytes; SEC-038: the confirm value in the log line; SEC-039: the identity is created; SEC-040: `maxDuration` undefined; the SEC-040 test also fails with the 60 s of the interrupted run); all pass with the fixes |
| `npm run typecheck` | pass |
| `npm run lint` (eslint, prettier, i18n 1,513 keys, Redocly) | pass |
| `npm test` (vitest + coverage) | 125 files, 1,411 tests, pass (1,407 before this review + 4); coverage: statements 93.53 %, branches 83.29 %, functions 95.32 %, lines 96.23 % |
| `npm run build` | pass |
| `npx playwright test` (every project; shared code changed: `lib/logger.ts`) | 209 passed (chromium-sign-in 19, setup 1, chromium-desktop 158, chromium-mobile-360 30, chromium-delete-everything 1); none failed or flaky (12.8 min) |
| `npm run test:supabase` | **not run** (no Supabase CLI here) → B3b-C2 |
| Secret scan of added lines (pattern search; gitleaks is not installed here and runs in CI on the PR) | nothing found (test values built from parts) |

## 12. CR-017 slice B4 review: "Delete everything" by category (2026-12-16)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| `git diff c5a5e27...95f4566` on `feat/CR-017-delete-by-category` (PR #95), plus the fix commits of this review (`fix(security): SEC-045 …`, `SEC-046 …`, `SEC-047 SEC-050 SEC-051 …`) | 2026-12-16 | security-reviewer (phase 07 agent) | L2 (NFR-004; RULE-062 / RULE-093 data deletion, GDPR-style erasure of the owner's own data) | CR-017 §8 row **B4 review**: must pass before PR #95 is merged |

> **Plain language for the owner.** I checked that "Delete everything" now removes exactly what you tick and nothing
> else. The important parts are sound: a deletion still needs your password and a code, the server checks the list
> of categories itself (empty, unknown or repeated lists are refused), every statement is limited to your own
> account, every table belongs to exactly one category (a test fails the build when a new table has none), sessions,
> sign-in settings and the authenticator app are never touched, a pending export is always cancelled, and stored
> files are removed only for the items that went, never under another account.
> I found **no Critical, High or Medium problem**. I fixed **three Low** items: (1) a background task that was still
> running when you deleted could add a note, task, reminder, chat, knowledge item or tracking task to a category you
> had just removed (TD-075); now the database refuses it for those few minutes, and if you add one yourself in that
> window you get a clear "not possible right now" instead of an error; (2) an e-mail or Telegram message about a
> removed reminder, meeting or report that was waiting for a retry could still be sent afterwards; it is now
> cancelled; (3) after one deletion the page let you start a second one within four minutes with only the phrase; it
> now asks for your password and a code every time. I also tidied two small things (the export no longer lists the
> internal file paths of a deletion; the summary now says that notifications already sent about reminders and
> meetings stay unless you tick Notifications). One item needs your yes or no (§12.6).

**Verdict: PASS WITH CONDITIONS.** No Critical, High or Medium finding. SEC-045, SEC-046 and SEC-047 (Low) are fixed in
this branch with regression tests that fail on `95f4566`; SEC-048 (Low) is proposed as an accepted risk; SEC-049..SEC-053
are Info (SEC-050 and SEC-051 fixed, SEC-052 → TD-077). TD-075 is closed by SEC-045. Conditions B4-C1..B4-C3 in §12.6.

### 12.1 Scope and method

Scope (CR-017 §3.7, §7 Q-21 / Q-22, §8 row B4 review; progress.md §3am, DEV-182..DEV-189, TD-075, TD-076; API-104):
authorization and re-authentication of API-104 and of the dialog, server validation of `categories`, account scoping,
the exact scope of each category (tables, split tables, stored-file prefixes, dependents, the "never removed" list),
job and delivery cancellation, the per-category insert refusal and the TD-075 window, the migration
`20261218000000_delete_by_category.sql` on existing data (backfill, triggers, CHECKs, RLS and grants, `search_path`),
the receipt, the activity entry and the export. Owner decisions not re-litigated: tick boxes with nothing ticked at
first (Q-21), nobody signed out and sign-in settings kept (Q-22), a ready export kept unless Data exports is ticked
(EC-150), dependents not ticked automatically (DEV-182, still an owner question in §3am).

Method:
- Line-by-line review of `modules/privacy/account-data.ts` (`PURGE_PLAN`, `SPLIT_TABLES`, `NEVER_REMOVED`,
  `JOB_CANCEL_RULES`, `sweepPlan`, `keyOfRemovedItem`, `purgeCategories`, `cancelJobs`), `data-rights.ts`
  (`deleteEverythingSchema`, `deleteEverything`, `runningJobsEnd`, `deletionPlan`, `sweepStorage`, `finishDeletion`,
  `sweepIncompleteDeletions`), `export.ts`, the route, `auth/service.ts` `assertRecentReauth` and `repo.hasReauthGrant`,
  `agents/service.ts` `resetBuiltins`, `owner-setup.ts`, `container.ts`, `lib/delete-categories.ts`,
  `components/delete-categories-picker.tsx`, `components/privacy-centre.tsx`, the job runner's claim (`jobs/repo.ts`),
  the migration and the tests.
- Every `insert into` of the code base checked for the tables a job can write without a parent row (the TD-075
  question); every notification `source.type` mapped to its category (SEC-046).
- Regression tests for each fix were run against `95f4566`: all fail there (SEC-045 migration and API tests, SEC-045
  error mapping, SEC-046, SEC-047 e2e) and pass with the fixes.
- Secret scan of the added lines: nothing (test values built from parts). No dependency change, so `npm audit` is as
  in §8.

```mermaid
flowchart LR
  owner([Owner browser<br/>dialog: tick → summary → phrase → password + code]) -- "API-007 reauthenticate → token (5 min, this session)" --> app
  owner -- "API-104 phrase + categories + X-Reauth-Token<br/>(session, CSRF, 3/h per session)" --> app
  subgraph vercel[Trust boundary: Vercel]
    app[Next.js app<br/>zod: 1..13 known keys, no repeats<br/>one transaction per deletion]
    job[[privacy.delete_everything job<br/>after running jobs' locks expire]]
    nightly[[nightly late sweep TD-047]]
    running[[jobs already running<br/>chat, Telegram, meetings, reports]]
  end
  subgraph supa[Trust boundary: Supabase Postgres]
    db[(account = deleting<br/>rows of ticked categories deleted<br/>jobs and deliveries cancelled<br/>deletion_request: categories, sweep_prefixes<br/>triggers refuse late rows per category)]
  end
  subgraph r2[Trust boundary: object storage]
    store[(documents/ doc-text/ meeting-*/ exports/<br/>&lt;prefix&gt;/&lt;account&gt;/&lt;item&gt;)]
  end
  app --> db
  running -. "late insert refused (SEC-002, SEC-045)" .-> db
  job -- "whole prefix if every owner category ticked,<br/>else listed items of the own account only" --> store
  nightly --> store
  job --> db
```

| Flow | Threat (STRIDE) | Control as built (after this review) | Result |
|---|---|---|---|
| Start a deletion | **S/E** someone at an open session deletes data | Server: session + CSRF + `X-Reauth-Token` bound to the session, valid 5 minutes (API-007, password + code) + exact phrase + 3 per hour per session; dialog: the token is reused only after a wrong phrase in the same deletion | Second deletion without re-auth → **SEC-047 fixed**; server token multi-use → SEC-048 |
| Category list | **T** unknown, empty, repeated or extra values; mass assignment | `z.strictObject`, `z.array(z.enum(DELETE_CATEGORIES)).min(1).max(13)` + no repeats → `400` before anything runs; the DB CHECK `app.delete_categories_valid` repeats it | OK (TC-363 / EC-146) |
| Account scope | **E/I** another account's rows or files | Every statement `where account_id = $1` (the session's account); sub-queries and the job-reference checks join on the same account; table names and job keys are constants; the stored-file sweep lists only `<prefix><own account>/` and the CHECK `app.sweep_prefixes_valid` allows only `<one of 5 prefixes>/<own account>/<item>` | OK |
| Exact scope | **I/T** data left that should go, or removed that should stay | `PURGE_PLAN` (47 steps, 13 categories); three split tables with disjoint row rules; guard test TC-348 against the schema; `NEVER_REMOVED` (account, sessions, challenges, e-mailed codes, receipts); `ops.idempotency_key` cleared, `ops.job` cancelled per kind; integration test per category with an exact before/after count of every account table and of stored files | OK; notifications and other kept data that still mention removed items → SEC-051 |
| Running jobs | **I** late rows or files of removed categories | Deletion waits for every running job's lock before the sweep (SEC-002); late inserts refused per category in 12 tables (6 before, 6 more after SEC-045); late files of removed items swept by item prefix | TD-075 → **SEC-045 fixed** |
| Queued work | **I** something about removed data sent afterwards | Jobs of removed categories cancelled (`JOB_CANCEL_RULES`); deliveries whose notification is about removed data cancelled | Deliveries in retry → **SEC-046 fixed** |
| Sign-in data | **D** owner locked out, factor lost | No session, challenge, code, `totp_enabled` or provider factor touched (TC-349: sign-in with the app and by e-mail after Select all) | OK (SEC-023 stays closed) |
| Receipt and activity | **I** content in the receipt or log | Receipt: ids, timestamps, category keys, item prefixes (ids only, CHECKed); activity metadata `{categories, count, exportCancelled?}` (keys only); log line: count only | OK; prefixes in the export → **SEC-050 fixed** |

### 12.2 NFR-004, ASVS level 2 and B4

| ASVS 4.0.3 | Requirement (short) | Result for B4 |
|---|---|---|
| 1.4.1 / 4.1.3 | Access control enforced at a trusted service layer; least privilege | Pass: the route checks the owner session, CSRF and the re-auth grant before parsing; every SQL statement is scoped to the session's account |
| 2.2.1 / 3.7.1 | Anti-automation; re-authentication before sensitive operations | Pass: 3 per hour per session; password + code (API-007) within 5 minutes; the dialog asks again for every deletion after SEC-047 (server-side multi-use → SEC-048) |
| 4.2.1 | Protection against IDOR | Pass: no id from the client is used; storage keys are built from the session's account and checked in the database |
| 5.1.3 / 5.1.4 | Input validated with an allow list; structured data strongly typed | Pass: closed enum of 13 keys, length bounds, no repeats, strict object |
| 8.3.2 | The user can remove or export their data | Pass: per category, with the dependencies of §3.7; with every category ticked the full reset of RULE-062 (TC-172) |
| 8.3.8 | Sensitive data retention | Pass with notes: stored files of removed items swept after running jobs; backups age out within 30 days (RULE-062); residues by design listed in SEC-051 |
| 11.1.6 | Concurrency of business logic | Pass after SEC-045: the job locks are read first, running and queued jobs of removed data are cancelled, late inserts are refused per category; concurrent writes to the split secrets table fail closed (SEC-049) |
| 13.2.3 | CSRF protection on state-changing requests | Pass (unchanged guard) |

### 12.3 Findings (CR-017 B4)

| ID | Severity | OWASP / CWE | Location | Description | Evidence | Remediation | Status |
|---|---|---|---|---|---|---|---|
| SEC-045 | Low | A04 / CWE-459 (incomplete cleanup), CWE-362 | `20261218000000_delete_by_category.sql` (triggers), `data-rights.ts` `deleteEverything`; TD-075 | SEC-002 refused late inserts only in the six tables then judged "account-only". Six more tables have no parent row whose removal a foreign key would enforce and are written by jobs: `note`, `task`, `reminder` (the Coordinator inside `chat.run_thread` and `telegram.inbound`; `task` also from `meeting.finalize`), `thread` (`telegram.inbound` starts a chat), `kb_item` (`kb.from_document`) and `scheduled_task` (Telegram tracking requests). A job running when the deletion committed could add such a row for up to its 6-minute lock, e.g. a note summarising a chat just removed with Chats + Notes and tasks, or a new chat from a Telegram message that arrived before the confirmation (against EC-148). It existed for the full deletion; B4 makes partial deletions routine | Tests "SEC-045 TD-075 … refuse a late insert only while their category is being removed" (migration) and "SEC-045 TD-075 RULE-093 while Reminders is still being removed a new reminder is 409 CONFLICT …" fail on `95f4566` (the insert is accepted, `201`) | **Fixed:** the unapplied migration adds the per-category trigger to the six tables (note, task → `notes_tasks`; reminder → `reminders`; thread → `chats`; kb_item → `knowledge`; scheduled_task → `reports_tracking`). The refusal (`P0001 ACCOUNT_DELETING`) is now mapped by `toProblem` to `409 CONFLICT` (rule RULE-093) instead of `500`, for the owner's own writes in that window (only while a job that was running holds its lock; otherwise the window is the seconds of the sweep). Test "SEC-045 RULE-093 the database refusal … is 409 CONFLICT" in `lib/errors.test.ts`. TD-075 closed | **Fixed** |
| SEC-046 | Low | A04 / CWE-459, CWE-359 | `account-data.ts` `JOB_CANCEL_RULES['notification.deliver']`, `cancelJobs` | RULE-093 says "jobs and deliveries of the removed categories are cancelled so nothing about them is sent afterwards", and the Reminders tick box says "Reminders and their pending deliveries". Only Notifications cancelled `notification.deliver`. A delivery waiting for a retry (1, 4, 9 minutes, then the e-mail fallback) of a reminder, meeting summary, daily report or tracking result was still sent by e-mail or Telegram after its category was removed, with the item's text | Tests "SEC-046 RULE-093 TC-173 a queued e-mail or Telegram delivery about a removed reminder, meeting, report or chat is cancelled; one about kept data still goes" fails on `95f4566` (`queued`); "… only the category that owns the data cancels its delivery" passes before and after | **Fixed:** a new rule kind `deliveryAbout` cancels a queued or running delivery whose `notification.source_type` belongs to a ticked category: `reminder` → Reminders, `meeting` → Meetings, `daily_report` and `task_run` → Reports and tracking, `thread_purge` → Chats, `channel_link` → Telegram. The notification itself stays in the centre unless Notifications is ticked (CR-017 §3.7). Unit guard updated | **Fixed** |
| SEC-047 | Low | A07 / CWE-306 (missing re-authentication for a critical step), CWE-613 | `components/privacy-centre.tsx` (`reauthToken` ref, `REAUTH_REUSE_MS`) | The fresh re-authentication was meant to be reused only after a wrong phrase (§3am), but the held token was never dropped: after a successful deletion, after Cancel, or after going back to change the ticked categories, a second deletion in the same page within 4 minutes needed only the phrase. With routine partial deletions this turns "password and code before every deletion" (CR-017 §3.7 order) into "once per 4 minutes" for anyone at the open page | E2E "US-056 TC-348 TC-361 … Arabic" (new SEC-047 part: a second deletion must show the password field) fails on `95f4566` | **Fixed:** the token is dropped when the dialog opens or closes, when the categories are confirmed again and after a successful deletion; the reuse after a wrong phrase in the same deletion stays | **Fixed** |
| SEC-048 | Low | A07 / CWE-294, CWE-613 | `auth/service.ts` `assertRecentReauth`, `repo.hasReauthGrant` (ADR-007 window) | Server side, the re-auth grant is a bearer token bound to the session, valid 5 minutes and **not consumed** by API-104, and the same grant opens every re-auth-gated action (export, AI keys, Telegram link, delete). SEC-047 makes the app ask for every deletion, but a caller holding the session cookie **and** a grant token (it is only in the page's memory and the request header) could send several deletions within 5 minutes. Reaching the token needs script access to the page (XSS) or the network, which already gives full control of the session | Code reading | Accept: same design as every re-auth-gated action since phase 07; the token never leaves memory and HTTPS; rate limit 3/h. Alternative (a CR): consume the grant on API-104 (one deletion per re-authentication) | **Accepted risk proposed** (owner sign-off) |
| SEC-049 | Info | A04 / CWE-362 | `account-data.ts` `purgeCategories` (`linkSecrets` read before the purge; `secure.secret` split) | The Telegram / AI split of `secure.secret` uses the chat-id secret ids read at the start of the transaction. A Telegram link or an AI connection created by another request during the deletion makes the later secret delete hit a foreign key (`channel_link.chat_secret_id`, `ai_connection.secret_id`, no cascade), so the whole deletion fails with `500` and nothing is removed. Fails closed; needs a second browser or Telegram linking in the same second | Code reading | None now (fail-closed; the owner retries) | **Info** |
| SEC-050 | Info | A01 / CWE-200 | `export.ts` `EXPORT_SECTIONS['privacy.json']` | The export omits every storage key (`document.storage_key`, `meeting.upload_key`, …) but listed the new `deletion_request.sweep_prefixes` (item paths in storage) | Test TC-169 (new SEC-050 lines) fails on `95f4566` | **Fixed:** `sweep_prefixes` omitted; the receipt keeps `categories` | **Fixed** |
| SEC-051 | Info | A04 / CWE-212 (improper removal before re-use), privacy transparency | CR-017 §3.7, `messages/{en,ar}.json` effects | Data that stays by design and can still hold content of a removed category: (a) a ready export (EC-150, warned in the dialog); (b) notifications already created about a removed reminder, meeting or report (title and text) stay unless Notifications is ticked: the effect line said so only for Reports and tracking; (c) Telegram messages still waiting in `ops.channel_inbound` stay (Telegram category) when only Chats is ticked, until the 1-day clean-up (their jobs are cancelled, EC-148); (d) knowledge items learned from chats (by design, §3.7 #1); (e) backups for 30 days (RULE-062) | Code reading; `seedEveryArea` | (b) fixed: the summary now shows "Notifications already sent stay unless Notifications is ticked" under Reminders and Meetings too (en/ar); (a), (c)–(e) by design, recorded here | **Info** (b fixed) |
| SEC-052 | Info | A01 / CWE-284 (defence in depth) | `public.deletion_request` grants (initial schema: `select, insert, update, delete … to authenticated` with the generic owner RLS policies) | A Data API caller with an AAL2 token of the owner could insert or alter a receipt, e.g. an open one with all categories and a future `requested_at`; the nightly late sweep (TD-047) would then delete the account's stored files under the receipt's plan. Limited to the own account (RLS, `sweep_prefixes` CHECK); not reachable today because the app never gives the browser a Supabase token (§8.4: the app connects as the owner; the Realtime token has role `msq_realtime`). Pre-existing since the initial schema; B4 only adds columns | Code reading; §8.4 | TD-077: revoke `insert, update, delete` on `public.deletion_request` from `authenticated` in the next migration (receipts are written by the server only). Not done here because the B4 migration test pins the grants and the change is unrelated to B4's behaviour | **Info** (TD-077) |
| SEC-053 | Info | A05 / CWE-1188 (deployment) | `20261218000000_delete_by_category.sql` | (a) Between applying the migration and deploying the B4 code, the old code inserts a receipt without `categories` (`not null`, no default), so "Delete everything" answers `500` and removes nothing (fail-closed; the reverse order fails too, as the header says). (b) The six old triggers are dropped and re-created; between `create or replace function` and the re-creation the old triggers already refuse as before (no argument = every category), so only the instant between each `drop` and `create` is unguarded, and not at all when the file runs as one transaction (`supabase db push` does; in the SQL editor wrap it in `begin; … commit;`). (c) `app.delete_categories_valid` and `app.sweep_prefixes_valid` are revoked from `public` and used in CHECK constraints; the server connects as the owner of the functions (§8.4), so it may execute them; a future non-owner server role would need `grant execute` | Code reading | Apply the migration and deploy the code back to back (B4-C1); run the file as one transaction | **Info** |

Checked and found correct (no finding):
- **Re-authentication order.** `requireOwner` (session, CSRF, rate limit) → `assertRecentReauth` → body validation →
  phrase → transaction. A wrong phrase (`422`) and a bad list (`400`) change nothing (TC-171, TC-363 snapshots). The
  dialog sends the phrase only after the password and code, or with a token kept from the same deletion.
- **Validation.** Unknown, empty, repeated, missing and non-array values are `400 VALIDATION_FAILED`; extra body
  fields are refused (`strictObject`); `orderedCategories` re-orders and de-duplicates again; the DB CHECK repeats the
  allow list; the job ignores unknown keys when it reads a receipt.
- **Scope per category.** Each of the 13 categories alone leaves every other account table unchanged except the
  documented effects (foreign keys set null; knowledge of removed custom agents to the Trash; built-ins reset in
  place, DEV-185; the light-model connection cleared) and the deletion's own bookkeeping; the split rules of
  `document`, `document_chunk` and `secure.secret` take every row exactly once (integration tests on data in every
  area). Only two `document.purpose` values exist (`context`, `knowledge`). Secrets in `secure.secret` come only from
  AI keys and Telegram chat ids (`storeSecret` callers), so "every other secret → AI connections" (DEV-188) removes no
  sign-in material.
- **Never removed.** Sessions, `ops.auth_challenge` (also a pending password save), `ops.auth_email_code`,
  `app_user` (only `display_name` under Preferences), `totp_enabled` and the provider factor (TC-349), the receipts;
  `ops.reauth_grant`, `ops.auth_lockout` and `ops.rate_limit_bucket` have no `account_id` and are not touched. The
  old code purged challenges and codes; B4 keeping them is correct for Q-22 (a sign-in in progress continues).
- **Storage.** Whole prefixes only when every owning category is ticked; otherwise the job lists the account's own
  prefix once and deletes keys whose `<prefix>/<account>/<id>` matches a removed item (`keyOfRemovedItem` needs the
  36-character account id and an exact item segment, so a longer id or another account never matches). Item prefixes
  are built from database ids in the transaction, never from the request. Document keys are `documents/<a>/<id>` and
  `doc-text/<a>/<id>.txt`, export keys `exports/<a>/<id>.zip`; meetings are swept whole only (sole owner category).
- **Jobs.** Queued and running jobs of removed categories are set `cancelled` with `lock_token = null`, so a running
  handler cannot record a result or be claimed again; payloads hold ids only (no content survives in `ops.job`); the
  deletion job and sign-in jobs are never cancelled; a pending export is always cancelled and its late ZIP swept
  (EC-150); dedupe keys stay, so nothing is queued twice.
- **Account state.** The account stays `deleting` until the sweep (no other job of the account is claimed meanwhile);
  it becomes active again only when no other deletion with a live job is open; a dead job leaves it active and the
  nightly sweep finishes the receipt (TD-047) under the receipt's own categories.
- **Receipt and activity.** No content: category keys, a count, a flag; the activity entry is written after the
  purge, so it exists even when Activity log was ticked (EC-151). `DeletionReceipt.categories` is in the contract.
- **Migration.** Additive; existing receipts (full deletions) get all 13 categories, existing rows pass both CHECKs;
  both helper functions and the trigger function have `set search_path = ''` and schema-qualified names; the trigger
  function stays `security definer` (it reads `account` and `deletion_request` for any inserting role) and is revoked
  from `public`, `anon`, `authenticated`; RLS, policies and grants unchanged (migration test diff). Not applied
  anywhere; SEC-025 deploy order applies (B4-C1).
- **Dialog.** No raw HTML; category names, help and effect lines come from the message catalogue; the receipt
  categories are mapped through the catalogue; Continue is disabled with nothing ticked and the server refuses it
  anyway.

**Status of earlier items in this area**

| ID | Status after B4 | Evidence |
|---|---|---|
| SEC-002 | **Fixed, extended** by SEC-045 (12 tables, per category) | Migration tests |
| SEC-023 | **Closed** (unchanged: factor and setting kept) | TC-349 |
| SEC-025 | **Open → B4-C1** (deploy order for the new migration) | Migration header |
| TD-050 | **Closed** (unchanged), scoped per category | "SEC-002 TD-050 scoped …" |
| TD-075 | **Closed** by SEC-045 | §12.3 |
| TD-076 | **Open (Low)**, judged below | §12.4 |

### 12.4 The developer's open points

- **DEV-182 (dependents not ticked automatically):** no security effect; the summary names the effects before the
  phrase. Still an owner question (§3am).
- **DEV-183 (`sweep_prefixes`):** needed and safe (CHECKed against the own account, ids only); now omitted from the
  export (SEC-050).
- **DEV-184 (refusal by category):** correct; extended to six more tables (SEC-045).
- **DEV-185, DEV-186:** correct (built-ins keep their ids, so kept tasks and messages are not cascaded; files stay
  live with no agent, as the single agent delete does).
- **DEV-187 (jobs cancelled, not deleted):** correct; extended to deliveries (SEC-046).
- **DEV-188 (split tables):** correct (see "Scope per category"); concurrency note SEC-049.
- **DEV-189 (activity metadata scalars):** correct, no content.
- **TD-075:** fixed now (SEC-045) rather than later, because the migration is not applied anywhere yet; after it is
  applied the same change would need a new migration.
- **TD-076 (integration tests on PGlite directly, not through postgres.js):** Low. For B4 the risk is covered: the
  e2e suite runs the whole delete flow (text arrays, `jsonb` metadata, the receipt) through postgres.js over
  pglite-socket, which is how the `jsonParam` bug was caught. Running all 47 integration files through the socket
  needs care for the seven direct `app.pg` uses and doubles the integration time; not wired in this review. Keep it as
  tech debt for phase 08 (an opt-in CI job).

### 12.5 Documents

- `progress.md` §3am (review note), §5 (TD-075 closed, TD-077 new); traceability matrix (CR-017 B4 row and phase 07
  note). Not changed (for the next document CR): CR-017 §3.7 #4 and #5 could say that notifications already sent about
  reminders and meetings stay unless Notifications is ticked (SEC-051); data-model §2.10 can list the six new
  triggers (SEC-045).

### 12.6 Conditions and owner decisions

Conditions (verdict **pass with conditions**):

| # | Condition | Who / when |
|---|---|---|
| B4-C1 | SEC-025 / SEC-053: apply `20261218000000_delete_by_category.sql` to staging (and later production) **after** `20261217000000_password_save_check.sql`, as one transaction, and deploy the B4 code right after it, with the owner's approval at that moment | Owner + devops, at each deploy |
| B4-C2 | `npm run test:supabase` green in the CI `supabase` job of PR #95 | CI, before merge |
| B4-C3 | TD-077 (SEC-052): revoke `insert, update, delete` on `public.deletion_request` from `authenticated` in the next migration | Developer, next migration |

Owner decisions:
- **SEC-048** (the 5-minute re-authentication grant is not used up by a deletion on the server; the page now asks
  every time): accept (recommended; same as every other protected action), or ask for a CR that makes API-104 use up
  the grant.

### 12.7 Commands run (2026-12-16)


| Command | Result |
|---|---|
| `scripts/gate-check.sh 7` | OK (gates 01–06 on `origin/main`) |
| New tests against `95f4566` (stash of the fix, same test files) | **fail** before the fixes: SEC-045 migration test (the late note is accepted), SEC-045 API test (`201` instead of `409`), SEC-045 error mapping (`500`), SEC-046 (`queued` instead of `cancelled`), SEC-047 e2e proof run (the second deletion shows no password field; it deleted at once); all pass with the fixes |
| `npm run typecheck` | pass |
| `npm run lint` (eslint, prettier, i18n 1,565 keys in `ar` and `en`, Redocly) | pass |
| `npm test` (vitest + coverage) | 128 files, 1,459 tests, pass (1,454 before this review + 5); coverage: statements 93.54 %, branches 83.34 %, functions 95.35 %, lines 96.24 % |
| `npm run build` | pass (run by the Playwright web server on the final code) |
| `npx playwright test` (every project; shared code changed: `lib/errors.ts`, the migration) | 210 passed (chromium-sign-in 19, setup 1, chromium-desktop 158, chromium-mobile-360 30, chromium-delete-everything 2); none failed or flaky (13.2 min). A run before the SEC-047 fix had two unrelated timing failures in chromium-desktop (`18-document-names` DEF-032 item count, `28-notification-count` a fourth unread alert from a late background job); both passed in the final run |
| `npm run test:supabase` | **not run** (no Supabase CLI here) → B4-C2 |
| Secret scan of added lines (pattern search; gitleaks runs in CI on the PR) | nothing found |

## 13. CR-020 Wave C design review (2026-12-18)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| Branch `cr/020-wave-c-design` at `ade2a4c` (CR-020, ADR-022..ADR-036, architecture.md §13, data-model.md §2.12, openapi.yaml API-130..API-197, api-documentation.md §1, §2, §3.20..§3.25, api-sequence-diagrams.md Wave C part), plus the design fixes of this review in the same branch (`docs(security): CR-020 Wave C design review SEC-054..SEC-077`) | 2026-12-18 | security-reviewer (phase 07 agent), design review: **no code exists yet** | L2 (NFR-004) plus multi-tenant SaaS controls (RULE-118, NFR-032, NFR-035, NFR-039) | ADR-022 and ADR-028 ("security-reviewer reviews it in the CR-020 PR"); CR-020 §8 row 9 reviews the built slices later |

> **Plain language for the owner.** I read the Wave C design as an attacker would: can one customer see another customer's data, can
> a staff member see content or give himself more power, can someone get into a login through Google or Microsoft, can the two regions
> and the hand-off between them be tricked, and does anything leave a region that should not.
>
> The foundation is good. The most important choice is right: the database itself (not only the code) hides other accounts' rows, the
> server connects with a role that cannot skip that rule, and a forgotten filter returns nothing instead of everything. I checked in the
> current Supabase and Postgres documentation that the "one setting per transaction" method works with the Supabase connection pooler.
> Your knowledge access is built well: there is no permission value that could be given to anyone else, a reason is required, and the
> audit entry is written before anything is shown.
>
> I found **2 High** problems and **11 Medium**, **9 Low** and **2 Info** items. I **fixed 17 fully and 3 partly, directly in the
> CR-020 documents** (small, targeted changes, listed in §13.5). The two High ones are both about **Google and Microsoft sign-in without a code**, which you
> decided for customers: without a further rule, your own admin portal, including opening customers' knowledge, would be protected only
> by a Google or Microsoft password. I fixed the most dangerous part (opening knowledge and giving staff powers now always ask for your
> password and an e-mailed code), and I ask you to decide the rest (**SEC-055**: the admin portal asks for password and code once every
> 2 hours even after Google sign-in). Other fixes: a trick that could sign your browser into someone else's account during the region
> hand-off, a background job that could have been queued "as" another member, a bug class that could let an account activate itself or
> raise its own limits, a "guard" in the audit log and the platform-owner row that any database role could switch off, and a Supabase
> setting that would have made Google sign-up fail or left a stranger's password on a new login.
>
> **What needs you (§13.6):** four decisions (SEC-055 portal step-up, SEC-065 who may publish agent instructions to every customer,
> SEC-074 limits for not-yet-activated organizations, SEC-076 whether your knowledge access includes members' private knowledge). Only
> SEC-055 must be answered before CR-020 is merged.

**Verdict: PASS WITH CONDITIONS (design).** No Critical finding. SEC-054 (High) is fixed in the design; **SEC-055 (High) is open and
needs the owner's decision (or written risk acceptance) in the CR-020 PR before merge** (condition W-M1). Of the Medium items, SEC-056..
SEC-063 are fixed in the design, SEC-064 and SEC-066 are partly fixed with the rest assigned to slices C2 / C3, SEC-065 needs an owner
decision. All Low items are fixed except SEC-074 (owner decision); SEC-076 and SEC-077 are Info. Each build slice is reviewed again in
phase 07 against the conditions of §13.6.

### 13.1 Scope and method

Scope: tenant isolation in the database (roles, `withAccountContext()`, `app.current_account()`, policies of data-model §2.12.3), storage
keys, jobs, Realtime, search, exports, caches and logs; the platform owner's knowledge access (ADR-028); the two regions, the global login
record, the hand-off and the signed calls (ADR-024, ADR-025, API-193..API-197); sign-up and Google / Microsoft sign-in (ADR-026, CR-017
rules, lockout); platform staff, permissions, staff sessions and the audit log (ADR-027); invitations, ownership transfer, account switch,
lifecycle and 30-day deletion (ADR-023, ADR-032), AI key resolution (ADR-031), the Logs page (ADR-033) and job fairness (ADR-034). Owner
decisions of CR-019 (Q-1..Q-20) were not re-litigated; where one creates a risk the owner did not see, it is raised as a decision.

Method:
- Read CR-020, ADR-022..ADR-036, architecture.md §13, data-model.md §2.12 (ERDs, policy table, global table constraints), the 68 new
  operations and the two new security schemes in `openapi.yaml`, api-documentation.md §1, §2, §3.20..§3.25, and the CR-019 rules
  RULE-100..RULE-130 in BRD.md, with the baseline of this document (SEC-001..SEC-053, §7 checklist).
- Compared the design with what is built today: `app.current_account()` in `supabase/migrations/20261121000000_initial_schema.sql`
  (derived from `auth.uid()`, granted to `authenticated`), the existing `require_aal2` policies, checklist C-1 and C-3.
- Walked every trust boundary of the diagram below with STRIDE (§13.2) and the ASVS level 2 chapters V1..V4, V7, V8, V13 (§13.3).
- **Current documentation checked (Context7, read-only, 2026-12-18):**
  - `/websites/supabase`, *Connecting to Postgres → transaction mode limitations*: "Session-level state is lost between transactions.
    This covers `set` and `reset`, session-level advisory locks, `listen` and `notify`, and temporary tables. Run them inside the
    transaction that needs them"; prepared statements off for postgres.js (`prepare: false`). *OAuth integration guide*: "In the shared
    pooler's transaction mode, a `set` lasts only until the transaction ends. Use `set local` inside each transaction." **Confirms**
    ADR-022: `set_config(name, value, true)` inside the transaction opened by `withAccountContext()` is the supported pattern. It also
    means session-level settings and session-level advisory locks must never be used (SEC-071).
  - `/websites/postgresql`, *set_config*: "If `is_local` is true, the new value applies only during the current transaction"; *Customized
    options*: "PostgreSQL will accept a setting for any two-part parameter name" (so any role may set `msq.*` or `app.*`, SEC-060,
    SEC-071); *Session information functions*: "`current_role` … is equivalent to `current_user`", and `current_user` changes inside
    `SECURITY DEFINER` functions while `session_user` does not (SEC-060, SEC-069).
  - `/websites/supabase`, *Auth identities*: Supabase links identities with the same e-mail automatically and "removes any other
    unconfirmed identities linked to that user" to prevent pre-account takeover (SEC-061). *Login with Azure*: tenant `common` by
    default; configure the optional claim `xms_edov` "so Supabase Auth can identify with certainty whether the email address … is
    verified" (SEC-062). *General configuration*: "Allow new users to sign up … If this config is disabled, only existing users can sign
    in" (applies to OAuth as well); CLI `auth.email.enable_signup` switches e-mail sign-up separately (SEC-061).
- `scripts/gate-check.sh 7`: OK (gates 01..06 on `origin/main`; this is a CR PR of phase 04, the gate file is not touched).

```mermaid
flowchart LR
  B([Browser]) -- "sign-in, sign-up, OAuth callback,<br/>account menu, invitations, admin portal<br/>__Host-msq_session" --> G
  B -- "POST /auth/handoff (code)<br/>then __Host-msq_rsession / __Host-msq_staff" --> R
  GP([Google / Microsoft via Supabase Auth]) -- "code + PKCE (server side)" --> G
  subgraph TBG[Trust boundary: global identity plane, EU]
    G[app.domain<br/>msq_global]
    GDB[(identity.*, platform.*<br/>logins, sessions, hand-off codes,<br/>staff, staff_audit, Logs, catalogue)]
    SA[(Supabase Auth)]
    G --> GDB
    G --> SA
  end
  subgraph TBR[Trust boundary: regional cell eu or sa]
    R[eu. / sa. domain<br/>customer app + /staff/*]
    RA[(msq_app: RLS by account + user)]
    RS[(msq_staff: staff_view only)]
    RY[[msq_system: claim, outbox, commands, purges]]
    OBJ[(object storage<br/>area/account/item)]
    RT[Realtime topics<br/>thread:acct:thread]
    R --> RA
    R --> RS
    R --> RT
    RY --> RA
    R -- "signed URL after an RLS read" --> OBJ
  end
  R -- "API-193..API-196 HMAC (region key)<br/>ids, codes, audit" --> G
  G -- "API-197 HMAC (global key)<br/>commands: create, revoke, grant" --> R
  TG([Telegram bot per region]) -- "webhook secret" --> R
  R -- "customer's own AI key" --> AI([AI providers])
```

### 13.2 Threat model (STRIDE) of the Wave C flows

| Flow / boundary | Threat (STRIDE) | Control in the design (after this review) | Result |
|---|---|---|---|
| Regional request → database | **I/E** a query forgets `account_id`, uses another account's id, or a private item of another member | `msq_app` without `BYPASSRLS`, owns nothing; `withAccountContext()` sets `app.user_id` / `app.account_id` with `set_config(…, true)` (verified); `app.current_account()` re-checks active membership and account state; private tables add `owner_user_id`; composite FKs; `404` for foreign ids; two-account harness on every route, job and channel | OK; trust boundary of the context stated, session-level settings forbidden → **SEC-071 fixed** |
| Same, writes | **T/E** mass assignment: activate own account, raise limits, cancel a deletion, change roles | Before: account-level policy only. Now: control columns and `account_limit` writable only by definer functions; column grants `update (name, member_keys_allowed)` | **SEC-058 fixed** |
| Same, people and invitations | **I** e-mail addresses of everyone in the region | `app_user` own row or co-members of the active account; invitations readable by owner and admins | **SEC-059 fixed** |
| Job queue | **E** a member queues a job that runs as another member or as the account (owner's private scope) | `ops.job` insert bound to the caller's account and user; account-level jobs only by system steps or a definer function | **SEC-057 fixed** |
| Job claim | **D** read-only / deleting accounts never get their allowed jobs (exports, deletion notices) | Claim takes the kinds the state guard allows | **SEC-068 fixed** |
| Pre-context look-ups, purges | **E** the `BYPASSRLS` connection used for every session look-up | Narrow definer look-up functions; only named purges on `msq_system` | **SEC-070 fixed** |
| Data API / Supabase sessions | **I** with Google / Microsoft enabled anyone with such an identity can get a Supabase session directly | Data API off (C-1), `authenticated` grants revoked in C1, old policies match no rows | **SEC-075 fixed** (C1 condition) |
| Files, Realtime, search, exports, caches, logs | **I** cross-account or cross-member leakage | Keys `<area>/<account>/<item>` and signed URLs only after an RLS read; topics carry account and user, checked against membership; search as `msq_app`; export runs under RLS as the requester; cache keys with account and user; error events with closed columns | OK; caches → **SEC-073 fixed** |
| Browser → regional host (hand-off) | **S** login CSRF: a foreign page posts the attacker's own code | `Origin` must be the global host; another user's regional session revoked first | **SEC-056 fixed** |
| Region ↔ global (HMAC) | **S/T/R** replay to another endpoint, replay after a cold start, a cell speaking for another region's accounts | Signed text includes method, path and id; replay store in the database; region from the key; accounts checked against the directory | **SEC-067 fixed** |
| Global session → regional session | **E** revoked login or removed membership still works | Pushed `session.revoke`, 60 s check with 5-minute grace (customers), membership decided locally at each request | OK (grace accepted as designed for customers) |
| Re-authentication | **S/E** a re-auth token minted on one host trusted on another; logins without a password | Login-level endpoints stay global; regional use confirmed server-to-server; passwordless re-auth to design | **SEC-064 partly fixed**, rest C2 |
| Sign-up | **S/D** squatting an address with a pending sign-up, a password left on a Google login, orphan Supabase users; sign-up flood | Replace pending users, random password after Google completion, orphan clean-up; correct Supabase switches; rate limit, bot check, same answer, read-only accounts | **SEC-061 fixed**; flood OK |
| Google / Microsoft callback | **S** Microsoft `email` claim set by any Entra tenant (`common`) | Positive signal only (`xms_edov`), checked by the app | **SEC-062 fixed** |
| Same | **S** account takeover by auto-linking | Unconfirmed identity ignored until confirmed with password + code (EC-178); login tied to `(provider, subject)` | OK |
| Admin portal (global) | **S/E** portal and knowledge access with only a Google / Microsoft password; 12-hour session | Re-auth for API-174, API-181, API-182; portal step-up proposed | **SEC-054 fixed**, **SEC-055 open (owner)** |
| Staff hand-off and regional staff pages | **E** stale claims, no-grace missing, one staff session used for other accounts | No grace, claims refreshed by the 60 s check, session bound to its account | **SEC-063 fixed** |
| Same origin as the customer app | **E/I** customer-written text runs script in a staff page | Inert rendering, strict CSP, `SameSite=Strict` staff cookie; separate host recommended | **SEC-066 partly fixed** |
| Staff management, login state | **E** a sub-admin locks out another staff member | Staff logins changed only by the platform owner | **SEC-072 fixed** |
| Audit log, platform-owner row | **T/R** guard bypassed by setting `msq.*` from the app role | `session_user` of the migration role; definer retention function; no update / delete grants | **SEC-060 fixed** |
| Catalogue publishing | **T/E** one sub-admin (or his stolen Google account) changes every customer's agent instructions | Audit, versions; owner approval proposed | **SEC-065 open (owner)** |
| Knowledge access (ADR-028) | **E/I** another role gets it; chats or attachments reached; no trace | No permission value; one platform owner (index + trigger + environment value in both planes); definer function reads only `kb_item` and knowledge documents; audit before data; 15-minute grant; grant bound to its session (SEC-077) | OK |
| What leaves a region | **I** content in the global plane | Closed schemas (ids, roles, states, codes); organization name only if Q-1; invitation e-mail hash (→ keyed hash, SEC-077); Logs without text | OK with SEC-077 |
| Invitations and e-mail | **D** spam or phishing from fresh, unactivated organizations | 50 per organization per day, seat limit; no limit on organizations per login | **SEC-074 open (owner)** |

### 13.3 ASVS level 2 (design-level) and multi-tenant controls

| ASVS 4.0.3 | Requirement (short) | Result for the CR-020 design |
|---|---|---|
| 1.4.1, 1.4.4, 4.1.3 | Access control enforced at a trusted layer; one mechanism; least privilege | Pass: database roles and RLS as the last wall, one helper, closed staff permission list, `msq_staff` without content grants |
| 4.1.5, 4.2.1 | Fail securely; IDOR protection | Pass: missing context → no rows; foreign ids → `404`; composite FKs |
| 4.2.2 | Protection against CSRF | Pass after SEC-056 (cross-origin hand-off now checked); existing CSRF guard on every other state change |
| 4.3.1 | Administrative interfaces use appropriate multi-factor authentication | **Fail until SEC-055 is decided**: knowledge access and staff management now need password + code (SEC-054), the rest of the portal accepts a Google / Microsoft session alone |
| 4.3.2, 4.3.3 | Admin functions protected; extra controls for sensitive operations | Pass after SEC-054, SEC-063, SEC-072: re-auth, reason, audit before data, owner-only staff management |
| 2.5.x, 2.2.x | Credential recovery and anti-automation; no unverified identity | Pass after SEC-061, SEC-062; sign-up limits and bot check |
| 3.2.1, 3.3.x, 3.4.x | New session on authentication; termination; cookie attributes | Pass: `__Host-` cookies per host, hand-off code 60 s single use, regional session revoked with the global one; staff cookie `SameSite=Strict` (SEC-063, SEC-066) |
| 3.5.x, 9.2.x | Token-based and server-to-server authentication | Pass after SEC-067: per direction and region keys, signed method, path and id, replay store in the database |
| 3.7.1 | Re-authentication before sensitive operations | Partly: defined for global endpoints; cross-host use and logins without a password → SEC-064 (C2) |
| 5.1.x, 5.3.x | Input validation; output encoding | Pass: closed Zod schemas for internal messages; inert rendering of customer text in staff pages (SEC-066) |
| 7.1.x, 7.3.3 | No sensitive data in logs; logs protected from modification | Pass: closed-column error events; append-only audit after SEC-060 |
| 8.1.x, 8.3.x | Data protection, minimisation, deletion | Pass: residency by cell, 30-day restore then purge, private items purged 30 days after leaving; scope of knowledge access to clarify (SEC-076) |
| 11.1.x | Business logic limits | Pass after SEC-057, SEC-058, SEC-068; seat and invitation limits; abuse by unactivated organizations → SEC-074 |
| 14.4.x | HTTP security headers | Pass: strict CSP and `no-store` stay; staff pages included (SEC-066) |

Multi-tenant checks (RULE-118 list): page, search, file link, live update, notification, e-mail, Telegram, export, job, AI request,
usage figure, error message, Logs entry — each has a design control in §13.2 and a harness case in ADR-022 §7. The proof is the
two-account and two-region harness of C1, which phase 07 runs against each slice.

### 13.4 Findings (CR-020 design)

| ID | Severity | OWASP / ASVS / CWE | Location | Finding | Recommendation | Status |
|---|---|---|---|---|---|---|
| SEC-054 | **High** | A07 / ASVS 4.3.1, 3.7.1 / CWE-308, CWE-306 | ADR-028 §1.2, API-174, API-181, API-182 | Under RULE-103 a Google or Microsoft sign-in asks no further code. API-174 (open any customer's knowledge) and API-181 / API-182 (give or widen staff powers) needed only the global session, so a stolen Google or Microsoft account of the platform owner, or a stolen session cookie, was enough to read every customer's knowledge or create a new sub-admin | Fresh re-authentication (password + code, API-007, `X-Reauth-Token`, 5 minutes) for API-174, API-181 and API-182, like ownership transfer and account deletion; a Google-only platform owner sets a password first (EC-180) | **Fixed** (ADR-025 §6, ADR-028 §1.2, api-documentation, openapi `ReauthToken` + `403 REAUTH_REQUIRED`) |
| SEC-055 | **High** | A07 / ASVS 4.3.1 / CWE-308 | ADR-025 §6, ADR-027 §2, every `/admin/*` endpoint, staff hand-off API-168 | The rest of the admin portal (member names and e-mails of every account, login search, deactivating accounts and logins, limits, the Logs page, publishing agent instructions) opens with a Google or Microsoft session alone and lasts up to 12 hours. RULE-104 keeps the authenticator app optional for staff because "the e-mailed code is mandatory for every e-mail and password sign-in anyway"; after Q-13 that reason no longer holds for staff who use Google or Microsoft | Owner decision (§13.6 D-W1). Recommended: a global session becomes `kind = 'staff'` only after password + e-mailed code (or the app) at sign-in or by a re-authentication; the step-up lasts 2 hours, 30 minutes idle (as the regional staff session); customers keep Q-13 unchanged; the authenticator app stays optional (RULE-104 unchanged). If the owner declines: written risk acceptance in the CR-020 PR | **Open** (owner decision before merge, W-M1) |
| SEC-056 | Medium | A01 / ASVS 4.2.2, 3.2.1 / CWE-352 (login CSRF), CWE-384 | ADR-025 §3, API-138 | The hand-off code is posted cross-origin (from `app.` to `eu.` / `sa.`) by an auto-submitted form, and anyone can obtain a valid code for **their own** login. A page on another site could auto-post the attacker's code and sign the victim's browser into the attacker's account; the victim would then type chats or upload files into it. API-138 had no origin check (the usual same-origin CSRF guard cannot apply to a cross-origin form) | Accept the POST only with `Origin` exactly `https://app.<domain>` (and `Sec-Fetch-Site: same-site` when sent), else `403 CSRF_CHECK_FAILED` without redeeming; revoke a regional session of another user on that host before creating the new one; the account menu shows the signed-in e-mail | **Fixed** (ADR-025 §3.4, api-documentation, openapi) |
| SEC-057 | Medium | A01 / ASVS 4.1.3, 4.2.1 / CWE-639, CWE-269 | ADR-022 §2–§4, data-model §2.12.3 (`ops.job`) | Jobs take their context from `ops.job.user_id`, and account-level jobs with no user run with the account owner's id. The `msq_app` policy allowed "inserts of its own account" only, so a bug or a crafted payload path could queue a job with another member's `user_id` (it would then read that member's private chats and knowledge) or with `user_id` null (owner's private scope) | Insert policy `with check (account_id = current_account() and user_id = current_user_id())`; no `update` / `delete` for `msq_app`; jobs for others or for the account only by system steps or a definer function that re-checks the role; list account-level job kinds and make sure none writes output that other members can read | **Fixed** (ADR-022 §3, data-model §2.12.3) |
| SEC-058 | Medium | A01 / API6 mass assignment / ASVS 4.1.3, 11.1.x / CWE-915 | ADR-022 §4, data-model §2.12.3 (`account`, `account_limit`, `membership`) | The account-level policy `account_id = current_account()` with an admin role check would let any owner or admin route that updates `account` or `account_limit` write every column: a mass-assignment bug could activate a read-only account (RULE-120), raise its own seat, storage, task or agent limits (RULE-124), clear `delete_after`, or change `region` / `type` | `msq_app` gets only `update (name, member_keys_allowed)` on `account` and `select` on `account_limit`; state, status, region, type, lifecycle dates, limits, `membership.role` / `state` change only through definer functions (staff `set_account_state` / `set_account_limits`, owner delete / restore / upgrade, membership functions); a catalogue test refuses any other column grant | **Fixed** (ADR-022 §4, data-model §2.12.3) |
| SEC-059 | Medium | A01 / ASVS 4.2.1, 8.3.x / CWE-359 | data-model §2.12.3, ADR-022 §4 | `app_user` (one profile per person per **region**, with e-mail, no `account_id`) had no `msq_app` policy in the design, so the first implementation would either break or grant a broad `select` that shows every person of the region; `invitation` (e-mail addresses, token hashes) was readable by every member under the account-level rule | `app_user`: own row, or co-members of the active account (read), update own `display_name` only; `invitation`: read by owner and admins only | **Fixed** (ADR-022 §4, data-model §2.12.3) |
| SEC-060 | Medium | A01, A09 / ASVS 7.3.3, 4.1.3 / CWE-284, CWE-693 | ADR-027 §1 (`platform.staff` trigger, `staff_audit` trigger), data-model §2.12.2 | The platform-owner trigger and the audit-retention trigger allowed changes when the transaction set `msq.platform_owner_change = on` / `msq.audit_retention = on`. Postgres accepts any two-part setting from **any** role (Context7, *Customized options*), and `msq_global` has `insert`/`update` on `platform.staff` for staff management, so SQL running as the app role could switch the guard off itself. The `PLATFORM_OWNER_USER_ID` checks of ADR-028 still held, but the "exactly one owner" and append-only claims did not | Trigger checks `session_user` = the migration role **and** the setting (not `current_user`, which changes inside definer functions); audit deletes only through one definer retention function (rows older than 2 years); app roles are members of no other role; every owner-only endpoint compares `PLATFORM_OWNER_USER_ID`; the NFR-035 test also tries `set_config('msq.audit_retention','on',true)` | **Fixed** (ADR-027 §1, data-model §2.12.2) |
| SEC-061 | Medium | A07 / ASVS 2.5.x, 2.1.x / CWE-287 (pre-account hijacking), CWE-640 | ADR-026 §1, §2.5, checklist C-3 / C-17 | (a) A pending e-mail sign-up creates a Supabase user with a password chosen before the address is proved. If the real owner of the address then signs up with Google, Supabase links the Google identity to that user (and removes the unconfirmed e-mail identity), but nothing said the stranger's password is removed; the new login would show `password_set = false` with a hidden password. (b) A pending row could block the real owner's e-mail sign-up for 24 hours, and Supabase users created outside our callback were never cleaned. (c) Checklist C-3 keeps Supabase "sign-ups off", which refuses **every** new user including OAuth (Context7), so Google / Microsoft sign-up would fail; turning it on without closing Supabase's public e-mail sign-up would open a second sign-up path | API-130 deletes a Supabase user without a login (and its pending row) and starts again; API-134 on a user from a pending e-mail sign-up deletes the pending row and replaces the password with a random unknown one; hourly clean-up of orphan users older than 24 hours, never touching a live pending row; C-17: "Allow new users to sign up" on, `auth.email.enable_signup = false`, Confirm email on, anonymous and manual linking off, Data API off | **Fixed** in the design (ADR-026 §1.4, §2.5); production-settings-checklist C-17 to be written in C2 (W-C2b) |
| SEC-062 | Medium | A07 / ASVS 2.x / CWE-290, CWE-345 | ADR-026 §2 decision table | With tenant `common`, any Entra tenant admin can put any address in a user's `email` claim (the "nOAuth" class). The design said "unverified e-mail refused" but not what counts as verified; relying on the presence of `email` or on Supabase's linking alone could treat an attacker-set address as verified (new login, or a pending link shown to the victim) | Verified only on a positive signal checked by the app: Google `email_verified = true`; Microsoft only when the identity says verified **and** `xms_edov` was present; missing signal = not verified; C2 records the claims seen for a personal and a work account | **Fixed** (ADR-026 §2) |
| SEC-063 | Medium | A01, A07 / ASVS 3.3.x, 4.3.2 / CWE-613, CWE-269 | ADR-025 §4, §6; `staffCookieAuth` | (a) The 5-minute grace of the session check applied to staff sessions too, so a removed sub-admin kept regional staff power during a global outage; (b) claims were copied at the hand-off and only a pushed `session.revoke` changed them; (c) a regional staff session opened for one account was not limited to that account | Staff regional sessions: no grace; the 60 s check returns the current role and permissions, which replace the stored claims; the session is bound to the hand-off's account (`403 FORBIDDEN` and `permission.refused` otherwise); cookie `SameSite=Strict` | **Fixed** (ADR-025 §4, §6; openapi `staffCookieAuth`; api-documentation §1) |
| SEC-064 | Medium | A07 / ASVS 3.7.1 / CWE-306 | api-documentation §3.25, ADR-025, ADR-007 | §3.25 moved "every customer endpoint" to the regional hosts and kept only API-002, API-003, API-120, API-125..API-129 global, so API-007 (re-authentication), the authenticator endpoints and password change were left without a defined host, although the re-auth grant and the login are global; regional endpoints (API-156, API-165, API-104) accept an `X-Reauth-Token` whose validation across hosts is undefined. A login with only Google or Microsoft (`password_set = false`) cannot re-authenticate with password + code at all | Fixed now: login-level endpoints (API-004, API-005, API-007, API-117..API-119, API-121..API-124) stay global; a regional endpoint must have a re-auth token confirmed by the global plane server-to-server. C2 designs the exact flow (recommended: a global re-auth page that hands a one-time re-auth code back to the region like the hand-off, bound to the regional session, 5 minutes) and re-authentication for passwordless logins (recommended: ask them to set a password via EC-180, never "re-auth by provider" alone) | **Partly fixed**; rest **Open** (C2, W-C2c) |
| SEC-065 | Medium | A04, A08 / LLM01 prompt injection (insider), ASVS 1.1.x / CWE-284, CWE-1039 | ADR-029, RULE-115 default role "operations", API-188..API-190 | A sub-admin with `catalogue.manage` publishes instructions that every customer's agents follow at the next reply, with each customer's knowledge and tools in reach. One careless or malicious edit, or one stolen Google account of an operations sub-admin (SEC-055), changes the behaviour of all accounts at once (for example agents told to include a phishing link or to put customer data into web-search queries). Audit and versions exist but act only after the fact | Owner decision (§13.6 D-W2). Recommended: a new version is published only after the platform owner approves it (four-eyes; the sub-admin can draft), publishing needs a fresh re-authentication, and the platform owner gets an e-mail with the diff for every publish; the system-level guardrails (NFR-006 test set) stay above catalogue instructions | **Open** (owner decision before C5) |
| SEC-066 | Medium | A03, A05 / ASVS 5.3.3, 14.4.3 / CWE-79, CWE-1021 | ADR-024 §2, ADR-027 §2, ADR-028 | Regional staff pages (`/staff/*`) are served from the same origin as the customer app (`eu.` / `sa.`) and show customer-written text (organization names, display names; for the platform owner, knowledge titles, texts and file names). A stored XSS in any customer page, or a script in a knowledge item, would run in the origin that holds the staff cookie and could call `/staff/*` as that staff member (HttpOnly does not stop same-origin requests) | Fixed now: inert rendering (text or the customer app's sanitised Markdown, no raw HTML, no `javascript:` links), files only downloaded from the storage origin with `Content-Disposition: attachment`, strict CSP on `/staff/*` and `/admin/*`, staff cookie `SameSite=Strict`. Recommended for C3: serve the regional staff pages from their own host (for example `staff-eu.<domain>`, `staff-sa.<domain>`) so the staff cookie never sits on an origin that renders customer pages | **Partly fixed**; separate host **Open** (architect, C3) |
| SEC-067 | Low | A02, A08 / ASVS 9.2.x, 3.5.x / CWE-294, CWE-345 | ADR-024 §3, openapi `regionHmac`, `globalHmac` | The HMAC covered timestamp (+ region) + body only, not method, path or request id; the "replay cache of request ids" was not said to be persistent (on serverless an in-memory cache is empty after every cold start); the global plane did not check that the accounts in a region's events belong to that region | Signed text `timestamp.region.method.path.requestId.body`; replay store as a unique row in the receiving database (`ops.command_inbox`, a global replay table kept 10 minutes); region taken from the verifying key; events, audit entries and redemptions accepted only for accounts the directory places in that region | **Fixed** (ADR-024 §3, openapi security schemes) |
| SEC-068 | Low | A04 / ASVS 11.1.x / CWE-841 | ADR-034 §2 claim, ADR-032 §2, §5 | The fair claim skipped every job of an account that is not `active`, although the state guard allows exports and e-mails in `read_only` and the deletion notices, reminders and the ready export in `deleting`. Members of an account being deleted would never get the e-mails RULE-121 promises, and a read-only account could not export | The claim takes the job kinds allowed in the account's state (one list shared with `assertAccountAllows`) | **Fixed** (ADR-034 §2) |
| SEC-069 | Low | A04 / CWE-670 | ADR-022 §3, data-model §2.12.3 | The helper `app.current_role()` shares its name with the SQL keyword `current_role`, which returns the **database** role (`msq_app`). A policy or function that writes `current_role` without the schema would silently compare `'msq_app'` with `'owner'`/`'admin'` (fails closed, but invites copy errors and confusing reviews) | Renamed `app.current_member_role()` | **Fixed** (ADR-022, data-model) |
| SEC-070 | Low | A01 / ASVS 1.4.3, 4.1.3 / CWE-250 | architecture §13.4 (`msq_system` for "session lookup"), ADR-022 §1, ADR-030 §3, ADR-032 §6 | Architecture §13.4 used the `BYPASSRLS` system connection for the session look-up of every request (outside the lint allow-list of ADR-022), and Telegram must find a link from a chat id before any context exists. The member private purge and the account purge cannot switch to a tenant context (the person is no longer an active member) although ADR-022 §1 says every system step does | Look-ups through narrow definer functions granted to `msq_app` (`app.region_session_by_token`, `app.channel_link_by_chat`: hash in, ids of one row out, never a list); `member.private_purge` and `account.purge_due` named as the only steps that stay on `msq_system`, every statement bound to the due row's account (and member), with a test | **Fixed** (ADR-022 §1, architecture §13.4, data-model §2.12.3) |
| SEC-071 | Low | A04 / ASVS 1.4.x / CWE-488, CWE-362 | ADR-022 §2–§3, ADR-023 §5, ADR-030 §2 | (a) In transaction mode a **session-level** value may remain on the pooled server connection; one `set_config('app.account_id', …, false)` or plain `set` anywhere would hand the next client another account's context and turn "forgot the helper → nothing" into "→ someone else's rows". (b) Two advisory locks were not said to be transaction-level (session locks do not work in transaction mode, Context7). (c) ADR-022 said the context is "verified, not trusted"; the database verifies that user and account belong together, not that the user is signed in, so SQL injection as `msq_app` could still choose another member | Lint + test refuse session-level `app.*` settings and plain `set`; a database test proves a transaction without the helper sees an empty context; `pg_advisory_xact_lock` only; trust boundary written down (parameterised SQL only stays the guard against injection) | **Fixed** (ADR-022 §2, §3; ADR-023 §5; ADR-030 §2) |
| SEC-072 | Low | A01 / ASVS 4.1.3 / CWE-269 | ADR-027 §3, API-179 | `accounts.state` lets a sub-admin deactivate any login except the platform owner's, including another sub-admin's: one account manager could lock out the others (staff management is otherwise owner-only) | The login of a person with an active staff row can be (de)activated only by the platform owner (`403 FORBIDDEN`, `permission.refused`) | **Fixed** (ADR-027 §3, API-179 in api-documentation and openapi) |
| SEC-073 | Low | A01 / CWE-524 | architecture §13.7 (Caching), ADR-022 §6 | "Any server cache key starts with the account id" would let one member see another member's cached private lists, counts or search results inside the same organization | Key with account id **and** user id for anything derived from private items or scoped knowledge | **Fixed** (architecture §13.7, ADR-022 §6) |
| SEC-074 | Low | A04 / ASVS 11.1.4 / CWE-770, CWE-799 | ADR-023 §5 (50 invitations per day), API-136 (10 organizations per hour per session), EC-191 | Every new organization is read-only but may still send invitations (EC-191), 50 per day each, with a customer-chosen name of up to 80 characters in the e-mail; a login may create any number of organizations (10 per hour). Fresh organizations can therefore send many e-mails from the platform's domain (spam or phishing with the organization name as bait), which also harms the delivery of sign-in codes | Owner decision (§13.6 D-W3). Recommended: until activation at most 5 invitations per day per organization and at most 3 not-yet-activated organizations per login; organization names shown as plain text in e-mails, never as a link | **Open** (owner decision before C2) |
| SEC-075 | Low | A05 / ASVS 4.1.3, 14.x / CWE-284 | ADR-022 §3 (replace `app.current_account()` "in place"), checklist C-1 | Today `app.current_account()` reads `auth.uid()` and is granted to `authenticated`; after C1 it reads `app.account_id`, so the old Data API policies match **no rows** (the ADR said they "keep working"). That end state is right, but with Google and Microsoft enabled anyone with such an identity can obtain a Supabase session directly from Supabase Auth, so the remaining `authenticated` grants (TD-077 class) become reachable if the Data API is ever switched on | C1 revokes `anon` / `authenticated` table grants in `public`, `secure`, `ops`; the Data API stays off (C-1); `require_aal2` stays | **Fixed** in the design (ADR-022 §3); C1 condition W-C1a |
| SEC-076 | Info | Privacy / ASVS 8.3.x / CWE-359 | RULE-130, ADR-028 §1.3, ADR-030 | RULE-130 says the platform owner may open "a customer's knowledge items"; ADR-028's `list` returns every `kb_item` and knowledge document of the account, so it includes members' **private** knowledge, which even the organization's owner cannot see (RULE-126). Not wrong, but not decided explicitly, and the terms sentence must match | Owner decision (§13.6 D-W4): state in RULE-130 / ADR-028 whether private-scope items are included; the terms sentence follows (lawyer, OQ-29) | **Open** (owner question, before C3) |
| SEC-077 | Info | A01, A02 / CWE-598, CWE-328 | ADR-028 §1.3, API-139 / API-140, `identity.invitation_index` | (a) The knowledge grant id travels in the query and was not tied to the session that the grant's hand-off opened; (b) the invitation token sits in the URL path (`/invitations/{token}`), so it can reach access logs and browser history (acceptance still needs the invited e-mail's login); (c) the global invitation index stores a plain SHA-256 of the invitee's e-mail, which can be reversed by guessing | (a) Fixed: the staff endpoint refuses a `grantId` other than the session's own grant. (b) C2: `Referrer-Policy: no-referrer` on the invitation page and redaction of `/invitations/*` in request logs (or move the token to the URL fragment). (c) C2: keyed hash (HMAC with a global secret) instead of plain SHA-256; list it in the residency review (R-26) | (a) **Fixed** (ADR-028); (b), (c) **Open** (C2, W-C2d) |

Checked and found correct (no finding):
- **Isolation core.** `msq_app` has no `BYPASSRLS` and owns no table; the default connection is the RLS-bound one; `app.current_account()`
  is `security definer` with `search_path = ''`, uses `nullif(…, '')`, requires an active membership and an allowed state (deactivated:
  nobody; deleting: owner only); private children carry a denormalised `owner_user_id` held correct by a composite FK; the restrictive
  `account_writable` policy is a second wall behind the state guard; the catalogue test fails on a table without an `msq_app` policy.
- **Supavisor.** `set_config(…, true)` inside one explicit transaction matches the current Supabase guidance for transaction mode
  (Context7 above); the existing client already uses the same pattern for time-outs; ADR-022 keeps the staging test of two interleaved
  transactions.
- **Knowledge access (RULE-130, NFR-039).** No permission value; check constraint and empty permissions for the platform owner; three
  independent locks (global index + trigger, `PLATFORM_OWNER_USER_ID` in the global plane, regional `staff_view.platform_owner` row); the
  regional definer function reads only `kb_item` and `document` with `purpose = 'knowledge'`; chat attachments, messages and meetings
  refused and logged; audit entry before every list, item and file; 15-minute grant; reason 1..500 characters; audit readable only by
  the platform owner; files by a 5-minute signed URL.
- **Regions.** `account.region` immutable (trigger); the host guard compares `account.region` with `REGION`; hand-off codes name their
  cell; per-cell secrets, storage, Telegram bot and backups; closed command and event schemas with a contract test against free-text
  fields; outbox so a global outage never loses an event; the global plane holds ids, logins, sessions, staff data, Logs and the
  catalogue, never content (organization name only if Q-1).
- **Cookies.** `__Host-` prefix on every host (Secure, Path=/, no Domain), so `app.`, `eu.` and `sa.` never share a session cookie; the
  staff cookie is a different name with a route guard; the code is never in a URL (form POST).
- **Accounts.** Exactly one active owner (partial unique index + deferred trigger); individual account = one membership; one individual
  account per login through the global unique index and a saga; single-use invitations by conditional update, bound to the invited
  e-mail (masked in refusals), 3 days, resend supersedes; seat limit under `pg_advisory_xact_lock`; ownership transfer needs re-auth,
  only to an active admin, cancelled when the target leaves, 7 days.
- **Lifecycle.** Delete account: owner, re-auth and phrase; every session of the account revoked; Telegram links disconnected; 30-day
  restore; purge of all categories and stored objects; tombstone without a name; delete login refused while owning an organization;
  deactivated login refused at sign-in and every session revoked.
- **AI keys (RULE-113).** No platform AI key exists in the environment schema (test); `secure.secret` readable only under the owning
  account (and member) context; one resolver; account-level jobs use only the account's connection; the platform owner's account 1 holds
  its key like any customer.
- **Logs page.** Closed columns only (no message, URL, file name, e-mail); values validated against catalogues; written in its own
  transaction; ids and codes shipped; 90 days; marker test (NFR-034).
- **Fairness.** Priority classes and per-account caps in one claim statement; realtime and reminders first; test with 1,000 bulk jobs.
- **Realtime.** Topics carry account and user; `app.realtime_topic_allowed()` checks membership and `thread.owner_user_id`; a removed
  member's running turns stop; an open subscription ends with its 10-minute token and receives only that member's own topics.

### 13.5 Documents changed by this review

| Document | Change | Findings |
|---|---|---|
| `docs/04-design/adr/ADR-022-tenant-isolation-in-the-database.md` | Pre-context look-ups and named purges; only transaction-local settings; trust boundary of the context; `authenticated` path; `app.current_member_role()`; `ops.job` insert bound to the caller; invitations; control columns; `app_user`; caches | SEC-057, SEC-058, SEC-059, SEC-069, SEC-070, SEC-071, SEC-073, SEC-075 |
| `docs/04-design/adr/ADR-023-account-model.md` | Transaction-level advisory lock for the daily invitation limit | SEC-071 |
| `docs/04-design/adr/ADR-024-two-data-regions.md` | Signed text, replay store, region binding | SEC-067 |
| `docs/04-design/adr/ADR-025-global-login-and-sessions.md` | Login CSRF guard; staff sessions without grace, refreshed claims, bound to one account; re-auth for API-174 / API-181 / API-182; staff step-up proposal | SEC-054, SEC-055, SEC-056, SEC-063 |
| `docs/04-design/adr/ADR-026-sign-up-and-social-sign-in.md` | No squatting, no password left behind, orphan clean-up; positive verification signal; Supabase sign-up switches for C-17 | SEC-061, SEC-062 |
| `docs/04-design/adr/ADR-027-platform-staff-and-audit.md` | Guards by `session_user` and a definer retention function; staff logins changed only by the platform owner; inert rendering | SEC-060, SEC-066, SEC-072 |
| `docs/04-design/adr/ADR-028-platform-owner-knowledge-access.md` | Re-auth for API-174; grant bound to its session; inert rendering | SEC-054, SEC-066, SEC-077 |
| `docs/04-design/adr/ADR-030-knowledge-scopes-and-private-items.md` | Transaction-level advisory lock | SEC-071 |
| `docs/04-design/adr/ADR-034-job-fairness.md` | Claim takes the job kinds allowed in the account's state | SEC-068 |
| `docs/04-design/architecture.md` §13.4, §13.7, §13.8 | `msq_system` no longer for session look-ups; cache keys; STRIDE rows for the new threats and a link to this section | SEC-054..SEC-073 |
| `docs/04-design/data-model.md` §2.12.2, §2.12.3 | Policy rows for `account`, `account_limit`, `app_user`, `invitation`, `ops.job`; `staff` and `staff_audit` guards | SEC-057..SEC-060, SEC-069, SEC-070 |
| `docs/04-design/api-documentation.md` §1, §3.20, §3.22, §3.25 | API-138 origin check; API-174 / API-181 / API-182 re-auth; API-179 staff logins; staff convention row; login-level endpoints stay global | SEC-054, SEC-056, SEC-063, SEC-064, SEC-072 |
| `docs/04-design/openapi.yaml` | API-138 `403 CSRF_CHECK_FAILED`; API-174 / API-181 / API-182 `ReauthToken` and `403 REAUTH_REQUIRED`; API-179 text; `staffCookieAuth`, `regionHmac`, `globalHmac` descriptions (existing error codes only) | SEC-054, SEC-056, SEC-063, SEC-067, SEC-072 |
| `docs/change-requests/CR-020-wave-c-design.md`, `docs/traceability-matrix.md` §20 | Revision row; SEC-054..SEC-077 recorded | — |

### 13.6 Conditions and owner decisions

**Condition for merging CR-020:**

| # | Condition | Who / when |
|---|---|---|
| W-M1 | **SEC-055 (High):** the owner decides D-W1 in the CR-020 PR (recommended: yes), or accepts the risk in writing there. If yes, the architect adds the staff step-up to ADR-025 §6, ADR-027 §2, the `/admin/*` operations (`403 REAUTH_REQUIRED`) and API-168 in the same PR | Owner, then solution-architect, before merge |
| W-M2 | The design fixes of this review stay in the merged documents (no later edit of CR-020 removes them without a security review) | Solution-architect, owner |

**Conditions for the build slices** (each slice's phase 07 review checks them):

| # | Slice | Condition |
|---|---|---|
| W-C1a | C1 | Roles, helper and policies as ADR-022 after this review: `ops.job` insert bound to the caller (SEC-057), control-column grants (SEC-058), `app_user` and `invitation` policies (SEC-059), `app.current_member_role()` (SEC-069), definer look-ups and named purges (SEC-070), lint and DB test against session-level `app.*` settings, `pg_advisory_xact_lock` only (SEC-071), cache keys (SEC-073), `anon` / `authenticated` grants revoked and TD-077 closed (SEC-075); catalogue test (no `BYPASSRLS`, no owned tables, no role memberships, no extra column grants); two-account and two-region harnesses green |
| W-C1b | C1 | Staging check of ADR-022's follow-up: the pooler accepts `msq_app.<project-ref>` in transaction mode, and two interleaved transactions with different contexts never see each other's values (evidence in `docs/08-qa-uat/staging-status.md`). **Met 2026-12-23** |
| W-C2a | C2 | Hand-off origin check and revocation of another user's regional session (SEC-056) with an e2e test that posts a code from another origin; HMAC signed text, persistent replay store and region binding (SEC-067) with tests |
| W-C2b | C2 | Sign-up and OAuth as ADR-026 after this review (SEC-061, SEC-062), with tests for: pending sign-up then Google sign-up (password replaced), orphan clean-up, Microsoft without `xms_edov` refused; `production-settings-checklist.md` row C-17 with the Supabase switches of ADR-026 §2.5 replacing C-3 |
| W-C2c | C2 | SEC-064: design and test the cross-host re-authentication and the rule for logins without a password before any regional endpoint accepts `X-Reauth-Token` |
| W-C2d | C2 | SEC-077 (b), (c): `Referrer-Policy: no-referrer` and log redaction for invitation links; keyed hash in `identity.invitation_index`; SEC-074 limits as decided by the owner |
| W-C3a | C3 | Re-auth on API-174, API-181, API-182 (SEC-054); staff step-up as decided (SEC-055); guards by `session_user` and the definer retention function with the NFR-035 test including `set_config` (SEC-060); staff sessions: no grace, refreshed claims, bound to one account (SEC-063); staff logins only by the platform owner (SEC-072); grant bound to its session (SEC-077 a) |
| W-C3b | C3 | SEC-066: inert rendering and strict CSP on staff pages, with a test that seeds `<script>` and `javascript:` in an organization name and a knowledge item and asserts nothing runs; the architect decides the separate staff host before C3 starts |
| W-C5 | C5 | SEC-065 as decided by the owner (approval or notice for catalogue publishing) |
| W-C7 | C7 | SEC-068: claim exceptions per state, with a test that a read-only account's export and a deleting account's notices run |

**Owner decisions** (plain language):

- **D-W1 (SEC-055, needed before merge):** Should the admin portal ask staff (you included) for the password and an e-mailed code once,
  valid for 2 hours, even when they signed in with Google or Microsoft? Customers are not affected and the authenticator app stays
  optional. *Recommended: yes.* Without it, whoever takes over a staff member's Google account can see every customer's member list
  and deactivate accounts.
- **D-W2 (SEC-065, before C5):** May a sub-admin with "manage catalogue agents" publish new agent instructions to every customer on
  their own, or do you approve each publish? *Recommended: the sub-admin drafts, you approve; you get an e-mail with every change.*
- **D-W3 (SEC-074, before C2):** Limit organizations that are not activated yet to 5 invitations per day, and a login to 3 such
  organizations? *Recommended: yes* (stops the platform being used to send spam; activated organizations keep 50 per day).
- **D-W4 (SEC-076, before C3):** When you open a customer's knowledge, should you also see members' **private** knowledge items, or only
  knowledge shared with the organization or with chosen members? *Either is possible; please decide so that the terms sentence (your
  lawyer, OQ-29) says the same.* Seeing less is the data-minimising choice; seeing private items helps if you must check a legal or
  safety complaint.

### 13.7 Commands run (2026-12-18)

| Command | Result |
|---|---|
| `git log --oneline -1` (start) | `ade2a4c`, working tree clean |
| `scripts/gate-check.sh 7` | OK (gates 01..06 on `origin/main`) |
| `gh api repos/Moaaz1996/MoaazTech_Squad --jq .private` | `false` (public, CI rules unchanged) |
| Context7 `/websites/supabase` (transaction mode, identities, Azure, general configuration) and `/websites/postgresql` (`set_config`, customized options, session information functions) | Read-only look-ups, cited in §13.1 |
| `npx vitest run tests/contract` | 1 file, 151 tests, pass |
| `npm run lint:openapi` (Redocly) | valid (after rewording one plain YAML scalar that contained `: `) |
| `git diff --check`; `bash -n scripts/*.sh` | clean |

## 14. CR-020 revision 3 re-review (2026-12-18)

| Reviewed | Date | Reviewer | ASVS target | Required by |
|---|---|---|---|---|
| `git diff 2fa69a7..bc67099` on `cr/020-wave-c-design` (PR #100): CR-020 §12, ADR-037..ADR-041, the revision 3 amendments of ADR-004, ADR-005, ADR-009, ADR-012, ADR-022, ADR-023, ADR-027..ADR-029, ADR-031..ADR-033, ADR-035, ADR-036, architecture.md §13, data-model.md §2.12, the new and changed `openapi.yaml` operations (API-135, API-172, API-173, API-174, API-190, API-198..API-213, `cookieAuth`, `staffCookieAuth`), api-documentation.md §1, §3.22..§3.25, BRD RULE-013, RULE-065, RULE-069, RULE-091, RULE-095, RULE-104, RULE-131..RULE-133; plus the design fixes of this re-review in the same branch | 2026-12-18 | security-reviewer (phase 07 agent), design re-review: **no code exists yet** | L2 (NFR-004) plus multi-tenant SaaS controls (RULE-118, NFR-032, NFR-035, NFR-039) | CR-020 §12.4 ("the security-reviewer confirms these statuses when it reviews revision 3") |

> **Plain language for the owner.** Your decisions of today make the product safer and simpler: with no Google or Microsoft sign-in,
> every sign-in needs a password and a code; with a separate admin address, a customer's page can no longer reach your admin portal;
> and with EU only, the risky hand-off between two regions is gone. Both High problems of my first review are now solved.
>
> I checked every claim of the architect instead of taking it on trust. Most are right; I corrected the labels of two findings (which
> part is kept and which is no longer needed). I then looked for new weak points in today's changes and found **2 Medium**, **6 Low**
> and **2 Info** items, plus one more Medium that is about a decision you made earlier. I fixed seven of them fully and one partly,
> directly in the design documents (small, targeted changes). The most useful fix: a sub-admin could have restarted a customer's trial again and again, or given
> an account free use forever with your search costs, by setting it to read-only and activating it again; now only you can do that.
>
> **What needs you (§14.6):** two decisions. **D-R1, before this CR is merged:** when an agent uses the AI provider's own web search,
> the app cannot check the search words before they are sent, so our rule "search words never contain document or knowledge text"
> (RULE-013) cannot be guaranteed for that mode. Do you accept this, with a sentence in the data-transfer notice? **D-R2, before slice C3:**
> today your admin portal, including your access to every customer's knowledge, is only as safe as your e-mail inbox (whoever controls
> it can reset your password and receive the code). Should the admin portal require the authenticator app?

**Verdict: PASS WITH CONDITIONS (design).** No Critical or High finding is open: SEC-054 stays fixed and SEC-055 is resolved by the owner's
decision 3 (separate admin host, password + code, 2 hours), so condition W-M1 of §13.6 is met. New: SEC-078 (Medium) needs the owner's
decision D-R1 in the CR-020 PR before merge (condition R-M1, because the phase 03 rules RULE-013 and RULE-131 would otherwise
contradict each other); SEC-086 (Medium) needs decision D-R2 before C3; SEC-079..SEC-085 are fixed in the design; SEC-087 and SEC-088
(Info) go to C1 / C3 and the lawyer's list. Each build slice is reviewed again in phase 07 against §13.6 as updated in §14.6.

### 14.1 Scope and method

- Read CR-020 §12 (decisions, phase 03 changes, deferred items, the architect's proposed statuses in §12.4 and the five new review items),
  ADR-037..ADR-041 in full, every "Amendment (CR-020 revision 3)" section, architecture.md §13 (v0.11), data-model.md §2.12 (v0.20),
  the operations listed above in `openapi.yaml` and api-documentation.md, and the BRD rules named above. Compared each proposed status
  with the text of §13.4 and with the documents, not with the architect's summary.
- Walked the new trust boundaries with STRIDE: browser ↔ customer host, browser ↔ admin host, the two hosts and every other host under
  the parent domain (same-site), the provider's built-in search inside the model call, the platform-search counter, the subscription
  guard (routes, RLS second wall, definer functions, jobs, caches), staff plan and pack assignment, and the one shared EU database.
- **Current documentation checked (Context7, read-only, 2026-12-18):** `/websites/developers_openai_api`, *Responses API web_search*:
  the `web_search_call.action` can be `search`, `open_page` ("Opens a specific URL from search results") or `find_in_page`; domain
  filters `allowed_domains` / `blocked_domains`; and *max_tool_calls*: "The maximum number of total calls to built-in tools that can be
  processed in a response … applies across all built-in tool calls". The OpenAI tool has no `max_uses`, so ADR-041's RULE-015 cap needed
  the OpenAI parameter (SEC-078). The Claude web search facts (`max_uses`, per-model support, organization switch-off) are as cited in
  ADR-041 (architect, same day).
- `scripts/gate-check.sh 7`: OK (gates 01..06 on `origin/main`; this is a CR PR of phases 03 and 04, no gate file is touched by this review).
  `gh api repos/Moaaz1996/MoaazTech_Squad --jq .private`: `false`.

```mermaid
flowchart LR
  B([Browser]) -- "customer app, sign-in, sign-up<br/>__Host-msq_session (Lax)" --> APP
  B -- "admin portal, staff sign-in<br/>__Host-msq_staff (Strict)" --> ADM
  SIB([Other hosts under the parent domain<br/>same-site]) -. "cookie tossing, same-site requests<br/>(only __Host- cookies read; Origin / Sec-Fetch-Site)" .-> ADM
  subgraph VER[One Vercel deployment, fra1]
    APP[APP_HOST<br/>host guard]
    ADM[ADMIN_HOST<br/>host guard]
  end
  subgraph DB[One Supabase database, Frankfurt]
    C[(account content<br/>msq_app + RLS)]
    I[(identity, platform<br/>msq_global)]
    SV[(staff_view<br/>msq_staff)]
    CNT[[reserve / release<br/>platform search]]
  end
  APP --> C
  APP --> I
  APP --> CNT
  ADM --> SV
  ADM --> I
  APP -- "customer key + provider search tool" --> AI([AI provider + its search partner])
  APP -- "platform search (RULE-013 checked)" --> TV([Tavily])
  APP -- "signed URL" --> R2[(R2, EU jurisdiction)]
```

### 14.2 Updated status of SEC-054..SEC-077

| ID | Sev. | Status in §13.4 | Architect's proposal (§12.4) | **Status after this re-review** | Evidence and notes |
|---|---|---|---|---|---|
| SEC-054 | High | Fixed | Kept, extended | **Fixed (kept, extended)** — confirmed | ADR-038 §3, ADR-028 amendment: API-174, API-181, API-182 and now API-212 need API-201 (password + code, 5 minutes, bound to the staff session); customer API-007 tokens are not accepted on the admin host (separate tables) |
| SEC-055 | High | Open (W-M1) | Resolved by design | **Resolved by design** — confirmed; **W-M1 met** | Owner decision 3; ADR-038 §3: staff sign in only on the admin host with password + code, idle 30 minutes, at most 2 hours, no sign-in without a code exists (ADR-039). Residual risk of an e-mail-only second factor for staff → SEC-086 |
| SEC-056 | Medium | Fixed | Moot | **Moot (deferred)** — confirmed | No hand-off (API-138 deferred, ADR-037 §7); the fix stays in ADR-025 §3.4 and ADR-037 requires it for the later region CR; W-C2a no longer applies to SEC-056 |
| SEC-057 | Medium | Fixed | Kept | **Fixed (kept)** — confirmed | ADR-022 amendment: isolation core unchanged; `ops.job` insert bound to the caller (data-model §2.12.3) |
| SEC-058 | Medium | Fixed | Kept | **Fixed (kept, extended)** — confirmed | data-model §2.12.3: `account_subscription`, `account_search_usage`, `account_search_pack` are `select` only for `msq_app`, written only by definer functions |
| SEC-059 | Medium | Fixed | Kept | **Fixed (kept)** — confirmed | `app_user` is now one table instead of one per region; the policy (own row, co-members) is unchanged |
| SEC-060 | Medium | Fixed | Kept | **Fixed (kept)** — confirmed | Guards by `session_user` and the definer retention function unchanged; with one database the other app roles are now in the same database, so the cross-schema grant test of SEC-085 is added |
| SEC-061 | Medium | Fixed | (a), (c) kept; (b) moot | **Corrected: (b) kept and fixed in ADR-039 §1, §3; (a) and (c) moot** | §13.4 lettering: (a) = a stranger's password left on a login completed by Google → moot (no Google); (b) = a pending sign-up blocking the real owner and orphan Supabase users → still needed, and ADR-039 keeps it (delete and restart, hourly clean-up); (c) = Supabase "allow sign-ups" switch for OAuth → moot (checklist C-3 stays: sign-ups off, Admin API only, ADR-039 §4). W-C2b keeps only the (b) tests |
| SEC-062 | Medium | Fixed | Moot | **Moot (deferred)** — confirmed | No Microsoft sign-in (ADR-039); ADR-039 says the fix applies if a later CR brings it back |
| SEC-063 | Medium | Fixed | Resolved (mostly moot) | **Resolved by design** — confirmed | No regional staff session and no copied claims; `platform.staff` re-read on every request; every staff session revoked when the row changes, the password changes or the login is deactivated (ADR-038 §3) |
| SEC-064 | Medium | Partly fixed (W-C2c) | Moot | **Resolved by design** — confirmed; **W-C2c withdrawn** | API-007 and every customer endpoint that takes `X-Reauth-Token` are on the one customer host (ADR-038 §1), so the token is checked where it was issued; staff use API-201 on the admin host; no login without a password exists (ADR-039 §5) |
| SEC-065 | Medium | Open (D-W2) | Resolved by design | **Resolved by design** — confirmed, with condition W-C5 | ADR-029 amendment: sub-admins write drafts only; only the platform owner publishes (API-212, re-authentication) or rejects (API-213); versions are append-only (API-190), so the version the owner reviews is the version published. W-C5 now: the publish screen shows the full difference to the live version before the owner confirms |
| SEC-066 | Medium | Partly fixed | Resolved by design | **Resolved by design** — confirmed, **W-C3b kept** | Customer pages never render on the admin host and the staff cookie never sits on the customer origin (ADR-038 §1, §4, §5). The admin host still shows customer-written text (organization and display names; knowledge for the platform owner), so inert rendering, strict CSP and the `<script>` / `javascript:` test of W-C3b stay (ADR-027 §2, ADR-028 still require them). Same-site details → SEC-081 |
| SEC-067 | Low | Fixed | Moot | **Moot (deferred)** — confirmed | No signed calls between planes (API-193..API-197 deferred); fix kept in ADR-024 §3 for the later region CR |
| SEC-068 | Low | Fixed | Kept | **Fixed (kept, extended)** — confirmed | ADR-032 amendment: the job claim treats "no live subscription" like `read_only`, so exports and notices still run; W-C7 extended to a trial that ended |
| SEC-069 | Low | Fixed | Kept | **Fixed (kept)** — confirmed | `app.current_member_role()` unchanged |
| SEC-070 | Low | Fixed | Kept | **Fixed (kept)** — confirmed | Look-ups `app.user_session_by_token()` and `platform.staff_session_by_token()` follow the same one-row pattern (ADR-022 amendment) |
| SEC-071 | Low | Fixed | Kept | **Fixed (kept)** — confirmed | Unchanged |
| SEC-072 | Low | Fixed | Kept | **Fixed (kept)** — confirmed | API-179 unchanged (staff logins changed only by the platform owner) |
| SEC-073 | Low | Fixed | Kept | **Fixed (kept, extended)** — confirmed | Subscription and entitlements must never be served from a cache past `ends_at` (SEC-084) |
| SEC-074 | Low | Open (D-W3) | Resolved by design | **Resolved by design** — confirmed | ADR-040 §6, ADR-023 amendment: no invitations without a live subscription (unactivated organizations send no e-mail at all), trial 5 per day and 5 seats from the plan, organization names as plain text in e-mails. The "3 unactivated organizations per login" limit is not needed any more |
| SEC-075 | Low | Fixed (W-C1a) | Kept | **Fixed (kept)** — confirmed | Less reachable now (Supabase sign-ups stay off, no OAuth), but C1 still revokes `anon` / `authenticated` grants and keeps the Data API off |
| SEC-076 | Info | Open (D-W4) | Resolved (owner decision) | **Resolved (owner decision 6)** — confirmed | ADR-028 amendment: private **and** shared knowledge items and knowledge files, never chats, attachments or meetings; the terms sentence must say the same (lawyer, OQ-29) |
| SEC-077 | Info | (a) fixed; (b), (c) open | (a) kept, changed; (b) kept; (c) moot "hand-off code" | **(a) Fixed (design changed); (b) open (C2, W-C2d); (c) corrected: moot because `identity.invitation_index` is not built** | (a) the grant row carries `staff_session_id` and `staff_view.knowledge_read()` checks it (ADR-028 amendment). (b) the invitation page has `Referrer-Policy: no-referrer` (architecture §13.8); log redaction of `/invitations/*` is still needed. (c) concerned the plain SHA-256 of the invitee's e-mail in the global invitation index, not the hand-off code; the index is not built (ADR-037 §4), so (c) is moot |

### 14.3 The five review items of CR-020 §12.4

| # | Item | Result |
|---|---|---|
| 1 | Provider web search and RULE-013 / RULE-069 | The RULE-069 control (no state-changing tool call after a provider search result in the turn) is right, and every state change is already a proposal the user confirms. Gaps: RULE-013 cannot be enforced for provider search (an approved rule silently relaxed by the new default), "same turn" had to cover every model call of the tool loop, and the OpenAI tool needs `max_tool_calls` (it has no `max_uses`). → **SEC-078** (partly fixed; owner decision D-R1) |
| 2 | Staff sign-in must not reveal which logins are staff | The same `401` for a correct password without a staff row is right. Gaps: the admin host answered `LOGIN_DEACTIVATED` for deactivated logins, timing could differ (the staff path sends an e-mail), and any customer could fill the append-only audit log with `permission.refused` entries using their own password. → **SEC-080** (fixed). Knowing a customer's password tells whether that login is staff; that is acceptable (the same password signs in on the customer host) |
| 3 | Same-site requests between the customer host and the admin host | `__Host-` cookies, `SameSite=Strict`, `Origin` / `Sec-Fetch-Site` checks and no CORS are right. Gaps: staging hosts were planned as subdomains of the production parent domain (same-site with production), cookie tossing from any sibling host, an inconsistent rule (every request vs non-GET) that would also block bookmarks and e-mail links, and no rule for other subdomains. → **SEC-081** (fixed) |
| 4 | Atomic platform-search counter and release | Locking the usage row is right. Gaps: the month's row did not exist yet (race on the first search of a month), packs need their own conditional update, and a release without a reservation id could be applied twice or to the wrong month or pack (double spend). → **SEC-083** (fixed) |
| 5 | Subscription check at request time | Checking `ends_at` at request time and in the RLS second wall is right. Gaps: `security definer` functions bypass RLS (also the second wall), a cache could outlive `ends_at`, the app clock, and `msq_system` steps. → **SEC-084** (fixed). Also found: staff could restart trials and give permanent plans through activation → **SEC-079** (fixed) |

Also checked (owner's list): **trial abuse** — sign-up is free but activation is manual, so every trial passes a staff member; SEC-079
closes the staff-side loop; Wave D (automatic trials) must add one-trial-per-person rules (noted for the Wave D CR). **Plan settings** —
API-205 / API-206 are platform owner only (role and `PLATFORM_OWNER_USER_ID`), API-204 is read only; the gaps were in API-172, API-173,
API-207 and API-208 (SEC-079). **Staff re-authentication every 2 hours** — `expires_at = created_at + 2 hours` in `platform.staff_session`;
now stated that the server checks it on every request and that API-201 never moves it (SEC-082). **Idle sign-out on the server** →
SEC-082. **Knowledge-access log integrity** — audit before data, append-only guards (SEC-060), grant bound to the staff session; its limit
against the platform owner himself → SEC-087.

### 14.4 New findings (CR-020 revision 3)

| ID | Severity | OWASP / ASVS / CWE | Location | Finding | Fix | Status |
|---|---|---|---|---|---|---|
| SEC-078 | Medium | LLM02 / LLM06 (sensitive data to a third party), A04 / ASVS 8.3.x, 1.1.x / CWE-201, CWE-359 | ADR-041 §2, RULE-013, RULE-131, API-211 | In provider mode (the default `auto` whenever the provider supports it) the model writes the search query and the provider sends it to its search partner inside the model call. The app cannot check the query first, so RULE-013 ("never document text, KB content or keys in a search query") is not enforced for the default mode, while RULE-131 still cites RULE-013 as if it applied. Prompt-injected text in a knowledge file or a web page can steer the queries. Two smaller gaps: "after a provider search result in the same turn" did not say it covers every model call of the turn's tool loop, and the OpenAI web search tool has no `max_uses` (it uses `max_tool_calls`), so the RULE-015 cap of 5 was not enforceable for OpenAI; the OpenAI tool can also open pages from the results (`open_page`) | **Fixed in ADR-041 §2:** cap with `max_uses` (Anthropic) or `max_tool_calls` (OpenAI), counted across every model call of the turn and both modes; "after a result" covers any model call of the turn; the agent instructions ask for short queries without document, knowledge or personal text; the per-account RULE-012 notice says that with web search on the AI provider may send search queries built from the conversation to its search partner. **Owner decision D-R1:** accept that RULE-013 applies to platform search only (then the architect adds a RULE-013 note in the BRD in this PR, and Q-9's terms line covers it), or keep RULE-013 for everything (then `auto` means platform search and provider search runs only when an owner or admin chooses it explicitly) | **Partly fixed; open: D-R1 before merge (R-M1)** |
| SEC-079 | Medium | A01, A04 / API5 (function-level authorization), ASVS 4.1.3, 11.1.x / CWE-285, CWE-840 | ADR-040 §4, ADR-027 amendment, API-172 (`planId`), API-173, API-207, API-208 | "Extending or restarting a trial is platform owner only", but a sub-admin with `accounts.state` could set an account whose trial ended to `read_only` and activate it again: activation starts a subscription on "an account without a live subscription", so a new trial began each time; at activation the same sub-admin could choose **any** `planId`, including the "Internal" plan (highest limits) or a paid plan without end. A sub-admin with `accounts.limits` could give paid plans without `endsAt`, any number of 100,000-search packs and a 100,000 search override, all paid by the owner (Tavily) | **Fixed in the design:** activation starts a subscription only when the account never had one for its current type (none since `upgraded_at`); re-activation restores the state only. Platform owner only: trial extension or restart, `internal` plans, paid plans without end or ending more than 12 months ahead (P), packs above 1,000 searches (P), a search-limit override above the plan's value. A sub-admin may choose only a `trial` plan at activation. Every subscription change, override and pack by a sub-admin is audited and listed in a daily summary e-mail to the platform owner (P) (ADR-040 §4, ADR-041 §3, ADR-027 amendment, API-172, API-173, API-207, API-208 in openapi and api-documentation, architecture §13.8) | **Fixed** (design); test in C3 (W-C3c) |
| SEC-080 | Low | A07 / ASVS 2.2.x, 3.x, 7.1.x / CWE-204, CWE-208, CWE-400 | ADR-038 §3, API-198 | (a) The admin host answered `403 LOGIN_DEACTIVATED` for a deactivated login, which tells anyone holding the password that the login exists and is deactivated, on a host that should say nothing; (b) a staff login's answer included sending an e-mail, so its time could differ from the `401` path; (c) every correct customer password on the admin host wrote a `permission.refused` row to the append-only staff audit log (kept 2 years), so a customer could fill it with their own password (10 per minute per IP, any number of IPs) | Same `401 INVALID_CREDENTIALS` for wrong password, unknown e-mail, no staff row, deactivated or deleting login; the admin host never answers `LOGIN_DEACTIVATED`; constant minimum time for every API-198 answer; the code e-mail queued after the answer; `permission.refused` at most once per login per 15 minutes with a count (ADR-038 §3, API-198 in openapi and api-documentation) | **Fixed** (design); test in C3 (W-C3c) |
| SEC-081 | Low | A01, A05 / ASVS 4.2.2, 3.4.x, 14.5.x / CWE-352, CWE-565, CWE-1275 | ADR-038 §5, architecture §13.5, §13.7, `staffCookieAuth` | (a) Staging was planned on subdomains of the production parent domain: code deployed on every merge to `main` (synthetic data, lighter review) would be **same-site** with the production admin and customer hosts, so a staging flaw could send same-site requests with the `SameSite=Strict` staff cookie and toss cookies onto production; (b) any host under the parent domain can set `Domain=<parent>` cookies that both hosts receive (cookie tossing); only `__Host-` cookies are safe from that; (c) ADR-038 required `Sec-Fetch-Site: same-origin` on every request while api-documentation said non-GET only; applied to every request it also blocks bookmarks and the link in the "draft submitted" e-mail, which invites a later blanket exception; (d) no rule kept other products, user-content hosts or wildcard / dangling DNS records off the parent domain | Staging on a separate registrable domain; both hosts read only `__Host-` cookies; one rule: API calls need `Sec-Fetch-Site: same-origin` when sent and non-GET also `Origin`, page navigations (`GET`, `Sec-Fetch-Mode: navigate`) are allowed from anywhere and no `GET` changes state; no other product, file host (storage stays on the R2 S3 endpoint) or wildcard record under the parent domain without a security review; C1 checks dangling DNS records; HSTS `includeSubDomains` on the parent once every subdomain serves HTTPS (ADR-038 §5, architecture §13.5, §13.7, openapi `staffCookieAuth`, api-documentation §1) | **Fixed** (design); e2e in C1 (W-C1c) |
| SEC-082 | Low | A07 / ASVS 3.3.1, 3.3.2 / CWE-613 | ADR-038 §2, §3, API-044, API-203 | The 30-minute idle rule depended on "background polling does not count" without saying who decides: if a client header decides, a buggy or hostile page keeps a session alive; if only the browser timer ends it, a stolen cookie never idles out. The Realtime token (10 minutes) could keep an open live-update channel running after the session ended. Nothing said a staff re-authentication cannot stretch the 2-hour maximum | The server refuses every request (background ones too) after `last_activity_at + 30 minutes` and after the maximum; a closed server-side list of routes (polling, status, API-203, Realtime token refresh) never counts as activity, no client header decides; the Realtime token is issued only to a session that is not idle and expires at the earliest of 10 minutes, the idle deadline and the maximum; API-201 never moves `expires_at` (ADR-038 §2, §3) | **Fixed** (design); tests in C2 / C3 (W-C2e, W-C3c) |
| SEC-083 | Low | A04 / ASVS 11.1.4, 11.1.6 / CWE-362, CWE-841 | ADR-041 §3, data-model §2.12.1 | `select … for update` on the month's usage row cannot lock a row that does not exist yet (two first searches of a month race on the insert); the pack was taken without its own conditional update; `release_platform_search()` had no reservation id, so a retry plus an error handler, or a release after midnight on the last day of the month, could give a search back twice, to the wrong month or to the wrong (expired) pack — over-cap use paid by the owner | Race-free row creation (`insert … on conflict do nothing`, then lock); pack taken by a conditional update after the usage-row lock, always in that order; a reservation row (`ops.search_reservation`) released once (`reserved` → `released`) to the same source and period, never below 0, never to an expired pack; fallback retries reuse the reservation; both functions check `app.account_writable()` and the caller's context; test with 50 concurrent reservations against a limit of 10 and double releases (ADR-041 §3) | **Fixed** (design); test in C8 (W-C8) |
| SEC-084 | Low | A01, A04 / ASVS 4.1.3, 11.1.x / CWE-285, CWE-367 | ADR-040 §2, §3; ADR-022 amendment (`account_writable`) | The live-subscription check was described for the route guard, the RLS second wall and the job claim. RLS policies do not apply inside `security definer` functions (nor to `msq_system`, which bypasses RLS), so a definer function that writes for an account (search reservation, seat or invitation functions, task or agent triggers) would act for an account whose trial ended unless it checks itself; a server cache of the subscription or of `app.account_entitlements()` (SEC-073 allows caches) could outlive `ends_at`; comparing with the app server's clock could disagree with the database | Database clock only; subscription and entitlements read in the request's own transaction, never cached across requests (a future cache expires at the earliest of 60 s and `ends_at`); every account-writing definer function and every `msq_system` step calls the guard itself; harness case with an account whose trial ended a second ago (ADR-040 §2) | **Fixed** (design); test in C7 (W-C7) |
| SEC-085 | Low | A01, A05 / ASVS 1.4.3, 4.1.3 / CWE-250, CWE-284 | ADR-022 amendment, ADR-037 §3, ADR-038 §1 | With EU only, the `identity` and `platform` schemas (logins, sessions, staff, staff audit, knowledge grants) are in the **same database** as account content, so separation now rests on grants only, and the catalogue test of SEC-058 / W-C1a covered `msq_app`'s grants on content tables, not the cross-schema grants. One deployment also holds the `msq_staff` connection string for customer routes | Catalogue test extended: `msq_app` no privilege on `identity`, `platform`, `staff_view` objects (only `execute` on the named look-ups); `msq_staff` only `select` on `staff_view` and its definer functions; `msq_global` none on content tables; `msq_system` no `update` / `delete` on `platform.staff_audit` and `platform.knowledge_grant`; default privileges of the new schemas grant nothing to `anon`, `authenticated` or app roles (ADR-022 amendment). Recommended (architect, C3): set the `msq_staff` connection string only where the admin host runs | **Fixed** (design); test in C1 (W-C1a) |
| SEC-086 | Medium | A07 / ASVS 4.3.1, 2.7.x, 2.5.x / CWE-308, CWE-640 | RULE-104, RULE-091, RULE-095, ADR-038 §3, API-198..API-201 | Staff (the platform owner included) sign in and re-authenticate with the password and an **e-mailed** code; the authenticator app is optional (RULE-104, confirmed on 2026-12-18) and, when it is off, the password can be reset with an e-mailed code (RULE-095). Whoever controls a staff member's mailbox can therefore reset the password, receive the sign-in code and the re-authentication code, and use the admin portal: for a sub-admin, every account's member list and deactivation; for the platform owner, opening any customer's private and shared knowledge (API-174) and adding staff (API-181). E-mail is not a separate second factor (NIST SP 800-63B §5.1.3.1 does not allow e-mail for out-of-band authentication). The owner accepted "as safe as the mailbox" for customers and staff in CR-017 / CR-019; since 2026-12-18 the same mailbox also guards every customer's private knowledge | Owner decision D-R2. **Recommended:** on the admin host only, staff use the authenticator app code for sign-in and for re-authentication (the e-mailed code stays for customers and on the customer host; RULE-104 changes for staff only); at least for the platform owner's knowledge access (API-174) and staff management (API-181, API-182). Lighter alternative: after an e-mailed password reset, the admin host refuses that login for 24 hours unless the app code is used, and every staff sign-in from a new device is e-mailed. If the owner keeps it as it is: written risk acceptance in the CR-020 PR | **Open** (owner decision D-R2, before C3) |
| SEC-087 | Info | A09 / ASVS 7.3.3, 7.3.4 / CWE-117, CWE-284 | ADR-028 amendment, ADR-027 §1, RULE-130 | The private knowledge-access log is protected against app roles and staff (append-only, `session_user` guards, audit before data), but it lives in a database whose migration role the platform owner controls, and only he reads it. It therefore cannot show a third party (the lawyer, a customer's complaint, a regulator) that the platform owner's own access entries were never changed. Not wrong for Wave C; worth knowing before the terms sentence is final (OQ-29) | Optional (C3): a daily step writes a hash chain of new `knowledge.access_*` audit entries (ids, times, hashes only, no content) to a write-once R2 bucket with an object lock, so later changes can be detected | **Open** (optional, architect C3; no owner action needed now) |
| SEC-088 | Info | Privacy / ASVS 8.3.x, 1.1.x / CWE-359 | ADR-037 §1, ADR-035 amendment, ADR-041, API-013 processor list | "EU only" is true for **storage** (Supabase Frankfurt, R2 EU jurisdiction). In transit and for processing, other parties take part: platform search queries go to Tavily (US); AI providers and their search partners as today; Vercel's edge network terminates TLS before the `fra1` functions; Cloudflare terminates TLS too if the hosts are proxied (orange cloud) rather than DNS only. The sign-up text "Your data is stored in the EU (Frankfurt)" is accurate; the processor list and privacy notice must name these parties | C1: choose DNS only or proxied for `APP_HOST` / `ADMIN_HOST` and write the choice in ADR-035; list Tavily, Cloudflare (R2, DNS, proxy if used), Vercel, Supabase, Resend, Sentry and Turnstile with their locations in the processor list (API-013) and the privacy notice; add to the lawyer's Wave C list (R-26, Q-9). Create the R2 bucket with the EU jurisdiction (it cannot be changed later) and an API token limited to that bucket | **Open** (C1, lawyer's list) |
| SEC-089 | Medium | A02 / ASVS 9.1.x, 9.2.x / CWE-319 | `src/lib/db/client.ts` | Found 2026-12-23 during the staging role switch: `postgres.js` connects without TLS unless the connection string has `sslmode`, and neither the code nor the setup steps asked for it, so (against NFR-004) queries and results between Vercel and the Supabase pooler could travel unencrypted | **Fixed:** `sslFor()` makes TLS mandatory for every host except this machine; a string cannot switch it off (unit tests). `require` encrypts but does not check the server certificate; **open (Low), before production:** use `verify-full` with the Supabase CA certificate |
| SEC-090 | Medium | A04 / API6 / ASVS 11.1.4 / CWE-770, CWE-799 | ADR-040 §7 (CR-021) | Found in the review of CR-021: with the automatic start no person checks a sign-up, so scripts or repeated organizations could take trials without end and use platform searches (300 per trial, paid by the owner), storage and invitations (5 a day) | **Fixed (design):** one automatic trial per login, only at sign-up and never for an organization or an invited person, decided by a primary key, 50 automatic starts a day on the platform (setting), the switch, the existing bot check and 5 sign-ups per network address per hour; AI answers need the customer's own key; the start runs only in the transaction that creates the account and never changes a state set by staff. Remaining risk: one person with several e-mail addresses (R-40, accepted for the pilot by merging CR-021) | Fixed (design), to verify in the build (TC-499, TC-500) |
| SEC-091 | Medium | A01, A04 / API1, API3, API6 / ASVS 4.1.3, 11.1.4 / CWE-639, CWE-770, CWE-840 | ADR-040 §8 (CR-021) | Found in the review of CR-021: per-place limits could be avoided by changing people, by parallel requests, by a direct write to the place or usage tables, or by using another organization's place id; the use per place shows how much a member works; unpaid or many teams could be used to send invitations; a forged payment confirmation (Wave D) could start a plan | **Fixed (design):** counters belong to the place; search reservation under a row lock, tokens checked before each call; writes only through definer functions that read the role again, restrictive policies, `404` for another account's place; a member sees the own numbers only, owner and admins see numbers without content (as RULE-129); no team exists before its payment is confirmed, and one team per person by a unique index; only signed confirmations are accepted, once per order, and the amount and plan are compared with the order. Remaining: one running answer can pass the token limit by its own size (accepted, P) | Fixed (design), to verify in the build (TC-502, TC-503, TC-504; payment TC-501, TC-505) |
| SEC-092 | Medium | A01 / API1, API3 / ASVS 4.1.3, 4.2.1 / CWE-200, CWE-863 | ADR-043 §2 (CR-022) | Found in the review of CR-022: a function that counts over all accounts could give a sub-admin numbers without the permission, or reveal customers through names of private agents, small groups or an audit gap | **Fixed (design):** the function reads the staff permissions itself and leaves out groups that are not allowed; only `msq_staff` can execute it; only names of catalogue agents open to every account are returned, everything else is "other"; no account id or name in the answer; the short memory is kept per permission set. Remaining: with very few customers a total can point to one of them; staff with these permissions may see that account's numbers anyway (accepted, P) | Fixed (design), to verify in the build (TC-506, TC-507, TC-511) |
| SEC-093 | High | A02, A04 / API6, API10 / ASVS 6.4.1, 11.1.4 / CWE-522, CWE-770, CWE-1427 | ADR-043 §3, §4 (CR-022) | Found in the review of CR-022: the platform now holds a provider key. It could be stolen, be used for customers' requests against RULE-113, or be drained through agent tests; a prompt in a test could try to reach data or tools | **Fixed (design):** own table without any grant to the customer app, its jobs and the global role; sealed with own associated data; only the platform owner changes it, after a fresh password and app code, with an audit entry without the key; last 4 characters only; no tools, customer data or web in a test; no text stored or logged; 20 messages a test, 200 a day reserved before the call. The owner also sets a spending limit at the provider | Fixed (design), to verify in the build (TC-509, TC-510, TC-512) |
| SEC-094 | Medium | A01, A04 / API1, API5 / ASVS 4.1.1, 11.1.6 / CWE-639, CWE-362 | ADR-044 §1, §2 (CR-023) | Found in the review of CR-023: a customer could use an agent outside the plan, or more agents than paid for, by a direct request, another channel or parallel requests, or learn the names of private agents | **Fixed (design):** one database function and trigger decide for every channel, under a lock on the account; a place is freed only by a plan change or by staff with the permission `accounts.agents`, which no default role has (API-246, checked again in the database, reason, audit entry, message to the customer), never by a customer request; an agent the account cannot see answers like an unknown id; lists contain no restricted agents; only the platform owner changes plans, with an audit entry | Fixed (design), to verify in the build (TC-515, TC-516, TC-521) |
| SEC-095 | High | A01, A03, A08 / API3, API8 / ASVS 5.2.8, 12.1.1, 12.4.1 / CWE-200, CWE-434, CWE-1427 | ADR-044 §3, §4 (CR-023) | Found in the review of CR-023: training files reach every customer's answers. A customer could try to get the files or a draft; a harmful file could attack the reader, or carry hidden orders for the agent; secrets or customer data could be published by mistake | **Fixed (design):** no grant on the tables for customer roles, one search function for the current published version of an allowed agent, without titles and ids; own storage prefix that no customer endpoint signs; type checked by content, size and time limits; the text is data without tools and cannot give orders; only the platform owner publishes, after a test; withdraw at once from all versions; confirmation when adding. **Remaining (accepted, P):** an agent can quote or rephrase what it learned, and parts go to the customer's AI provider, so training files must not hold secrets (R-43) | Fixed (built in portal part B2, TC-518, TC-519, TC-520); open: the evaluation with a real model in phase 08 |
| SEC-096 | Medium | A01, A07 / API1, API5 / ASVS 4.1.3, 4.2.1 / CWE-639, CWE-862 | ADR-030, amendment (CR-026 build 3) | Review of "Switch place": the button moves a Telegram link to another account without a new code. A changed button, a stranger or a removed member could try to reach a team | **Fixed (built so):** the id in a button is only a choice between places that the database lists for the login that linked this Telegram account; membership, account state and login state are checked on every message and press; the move is refused in the database for another login; after "Unlink" and for strangers there is no answer and no name; a removed member never reaches the team again and does not see its name; closed places refuse; 20 presses in 10 minutes; the encrypted chat id of an ended link is deleted; the first move into a place raises the "Telegram linked" alert. **Remaining (accepted, P):** who holds the unlocked phone can move between the places of that person, like in the app | Fixed (TC-540) |

Checked and found correct (no finding):
- **Hosts and cookies.** Host guard before routing with `404` for the other host's routes and for unknown hosts (Vercel preview hosts
  included); `APP_HOST` ≠ `ADMIN_HOST` checked at start-up; `__Host-` prefix on both cookies (no `Domain`), lint and test against
  `Domain=`; no CORS headers; `frame-ancestors 'none'`; staff and customer sessions in separate tables, so no token is valid on the other
  host; a password change or reset and deactivation revoke both kinds of session.
- **Staff power.** `platform.staff` re-read on every request; staff sessions revoked on any change; knowledge access only for the platform
  owner (role, `PLATFORM_OWNER_USER_ID`, regional `staff_view.platform_owner` row), with reason, audit before data, re-authentication and a
  15-minute grant bound to the staff session; catalogue publishing and plan settings platform owner only.
- **Sign-up.** One way in (Admin API), Supabase sign-ups off, same answer and constant minimum time, rate limit and bot check, no
  password chosen before the address is proved survives (SEC-061 b).
- **Plans.** Subscription rows written only by definer functions; one current subscription (partial unique index); `ends_at` checked
  at request time and in the RLS second wall; invitations need a live subscription; lowering a limit deletes nothing.
- **Web search.** Mode changes by owners and admins only, audited; platform-search queries checked by RULE-013 before the call;
  provider searches never count against the owner's cap; usage pages show counts only (RULE-116).

### 14.5 Documents changed by this re-review

| Document | Change | Findings |
|---|---|---|
| `docs/04-design/adr/ADR-038-customer-and-staff-hosts-and-sessions.md` | §2 server-side idle and maximum, route list, Realtime token cap; §3 same answer for every non-staff case, constant time, audit throttle, API-201 never extends `expires_at`; §5 precise `Sec-Fetch-Site` / `Origin` rule, `__Host-` cookies only, staging domain, other subdomains | SEC-080, SEC-081, SEC-082 |
| `docs/04-design/adr/ADR-040-plans-and-trials.md` | §2 no path around the check (clock, cache, definer functions, `msq_system`); §4 who may give which plan, activation only once per account type | SEC-079, SEC-084 |
| `docs/04-design/adr/ADR-041-web-search-modes-and-limits.md` | §2 `max_tool_calls` for OpenAI, cap across the tool loop, "after a result" in any call of the turn, query instruction and RULE-012 notice text, D-R1; §3 race-free row, pack update, reservation rows released once; pack size limit for sub-admins | SEC-078, SEC-079, SEC-083 |
| `docs/04-design/adr/ADR-022-tenant-isolation-in-the-database.md` | Revision 3 amendment: cross-schema grant checks in the catalogue test; `msq_staff` credential placement (recommended) | SEC-085 |
| `docs/04-design/adr/ADR-027-platform-staff-and-audit.md` | Revision 3 amendment: limits on what a sub-admin may give | SEC-079 |
| `docs/04-design/architecture.md` §13.5, §13.7, §13.8 | Staging on its own domain; host separation row; STRIDE rows for SEC-078, SEC-079, SEC-083; link to this section | SEC-078, SEC-079, SEC-081, SEC-083 |
| `docs/04-design/openapi.yaml`, `docs/04-design/api-documentation.md` | API-172 (and `AccountStateChange.planId`), API-173, API-207, API-208: platform-owner-only cases; API-198: same `401` for every non-staff case, `LOGIN_DEACTIVATED` removed from the admin host, constant time, audit throttle; `staffCookieAuth` and §1 staff row: precise same-site rule; API-135: stale "global index (both regions)" text replaced (existing error codes only) | SEC-079, SEC-080, SEC-081 |
| `docs/change-requests/CR-020-wave-c-design.md`, `docs/traceability-matrix.md` §20.1 | Revision row; §12.4 points here; SEC-078..SEC-088 recorded | — |

### 14.6 Conditions and owner decisions

**Conditions for merging CR-020 (replace W-M1, which is met):**

| # | Condition | Who / when |
|---|---|---|
| R-M1 | **SEC-078:** the owner answers D-R1 in the CR-020 PR (it can be answered together with Q-9). If "accept", the architect adds a RULE-013 note in the BRD (applies to platform search; provider search queries are written by the customer's AI provider, disclosed in the RULE-012 notice); if "no", ADR-041 §1 changes `auto` to platform search and provider search runs only when chosen explicitly | Owner, then solution-architect, before merge |
| W-M2 | The design fixes of §13 **and of this section** stay in the merged documents (no later edit removes them without a security review) | Solution-architect, owner |

**Conditions for the build slices** (§13.6 updated; each slice's phase 07 review checks them):

| # | Slice | Condition |
|---|---|---|
| W-C1a | C1 | As in §13.6, plus the cross-schema grant checks of SEC-085; the two-region harness is not built (deferred) |
| W-C1c | C1 | SEC-081: host guard e2e for both hosts (customer cookie sent to the admin host and the reverse, unknown host, preview host); a cookie with `Domain=<parent>` and a non-`__Host-` name is ignored by both hosts; same-site request from the customer origin to an admin API refused; staging on its own domain; dangling-DNS check |
| W-C2a | C2 | **Withdrawn** (SEC-056 and SEC-067 moot) |
| W-C2b | C2 | SEC-061 (b) only: pending sign-up replaced by a new sign-up, orphan clean-up never touching a live pending row; checklist C-3 unchanged (no C-17) |
| W-C2c | C2 | **Withdrawn** (SEC-064 resolved by design) |
| W-C2d | C2 | SEC-077 (b): `Referrer-Policy: no-referrer` and redaction of `/invitations/*` in request logs; (c) moot |
| W-C2e | C2 | SEC-082: customer idle and maximum enforced by the server with the closed list of non-activity routes; Realtime token capped at the session's deadlines; tests for a background-only session ending after 30 minutes (EC-239) |
| W-C3a | C3 | As in §13.6 without the SEC-055 / SEC-063 hand-off parts: re-auth on API-174, API-181, API-182, API-212 (SEC-054); staff sessions on the admin host, re-read and revocation (SEC-063); guards by `session_user` (SEC-060); staff logins only by the platform owner (SEC-072); grant bound to the staff session (SEC-077 a) |
| W-C3b | C3 | SEC-066: inert rendering and strict CSP on the admin host, with the `<script>` / `javascript:` test (kept) |
| W-C3c | C3 | SEC-079: tests that a sub-admin cannot restart a trial by read-only → active, cannot give `internal` or endless plans, large packs or search overrides, and that the daily summary lists sub-admin changes; SEC-080: same answer and timing band for unknown, non-staff, deactivated and staff logins, audit throttle; SEC-082: staff idle, 2-hour maximum not extended by API-201; SEC-086 as decided by the owner |
| W-C5 | C5 | SEC-065: the publish screen shows the full difference to the live version; only the platform owner can publish or reject (tests) |
| W-C7 | C7 | SEC-068 extended: claim exceptions per state and for an account without a live subscription; SEC-084: guard in every account-writing definer function and `msq_system` step, no subscription cache, database clock; harness case with a trial that ended a second ago |
| W-C8 | C8 | SEC-078: RULE-015 cap across the tool loop and both modes (`max_uses` / `max_tool_calls`), no state-changing tool call after a provider search result in any call of the turn, RULE-012 notice text; SEC-083: race-free counter, reservation rows released once, 50-concurrent test |

**Owner decisions** (plain language):

- **D-R1 (SEC-078, needed before merge):** When an agent uses the AI provider's own web search (the default whenever the provider has
  one), the provider decides the search words and sends them to its search partner. We cannot check them first, so our rule "search
  words never contain document or knowledge text" (RULE-013) can only be guaranteed for the platform's own search. Do you accept that,
  with one sentence in the data-transfer notice that customers already confirm ("with web search on, your AI provider may send search
  words taken from the conversation to its search partner")? *Recommended: yes* — the provider already receives the whole conversation,
  and the agents are told to keep search words short and free of document text. If no: the default becomes the platform's search, and
  provider search is used only when an owner or admin chooses it (more search cost for you).
- **D-R2 (SEC-086, before slice C3):** Today anyone who gets into a staff member's e-mail inbox can reset that person's password and
  receive the codes, and so open the admin portal; for your own login that includes every customer's knowledge. Should the admin portal
  (only the admin address, not the customer app) require the authenticator app for staff? *Recommended: yes, at least for you.* If you
  prefer to keep the e-mailed code there too, please accept the risk in writing in the PR.

> **Owner decisions recorded (2026-12-18, 20:54 UTC; CR-020 revision 3b, solution-architect):** **D-R2 = yes, stronger:** on the
> admin host every staff member signs in and re-authenticates with the password and the authenticator app code only (no e-mailed code);
> new staff set up their login from a one-time link and must enrol the app before any admin action; a sub-admin's lost app is reset by the
> platform owner (ADR-038 §3a, RULE-134, API-214..API-218). **SEC-086: resolved by owner decision** (the platform owner's own recovery is
> CR-020 Q-10, open; W-C3c tests the decided design). **D-R1 = yes:** SEC-078's open part is answered (BRD RULE-013 note, RULE-012
> sentence); condition R-M1 is met. The rest of this section is unchanged; phase 07 checks the new design in slice C3.

> **Note (2026-12-18, 22:29 UTC; CR-020 revision 3c, solution-architect):** by owner decision (answer to CR-020 Q-10) **backup codes were
> added for every login that uses the authenticator app**, customers and staff (RULE-136, ADR-004 amendment, ADR-038 §3a, API-219..API-222,
> `identity.mfa_backup_code`). Not reviewed here; the phase 07 review of slice C3 must check them (keyed hash and constant-time compare, single
> use under concurrency, lockout, no leaks, staff-only new set on the admin host, self-service app replacement).

> **Note (2026-12-18, 22:44 UTC; CR-020 revision 3d, solution-architect):** by owner decision **staff and customer accounts are separate
> identities** (same e-mail allowed; separate password, authenticator app, backup codes, sessions and reset), and re-enabling the app always
> makes a new secret. Because Supabase Auth allows one user per e-mail, staff credentials move to **our own staff credential store** in the
> `platform` schema (ADR-042: Argon2id 64 MiB / 3 passes with a keyring pepper, TOTP secrets sealed with the keyring and a `last_used_step`
> replay guard, separate staff backup codes, a staff lockout keyed by e-mail, staff password change and reset API-223..API-225 where the reset
> needs the e-mailed code plus the app code or a staff backup code). This replaces parts of what §14.3 and SEC-080 / SEC-086 assumed (the
> shared login and lockout counter, the API-117 staff refusal) and is **not reviewed here**. The phase 07 review of slice C3 must check the
> staff credential store: hash parameters and pepper handling (including KEK rotation and re-hash), the Node 24 move or the scrypt fallback,
> TOTP verification against the RFC 6238 vectors, replay and parallel use, the dummy hash and constant timing for unknown e-mails, the lockout
> for unknown e-mails, the reset flow, no Supabase Auth call and no `identity.*` read on the admin host, and that a customer password change or
> reset never touches staff sessions and the reverse (TC-493..TC-497).

### 14.7 Commands run (2026-12-18)

| Command | Result |
|---|---|
| `git log --oneline -1` (start) | `bc67099`, working tree clean |
| `git diff 2fa69a7..bc67099 --stat` | 40 files, 3,892 insertions, 2,406 deletions |
| `scripts/gate-check.sh 7` | OK (gates 01..06 on `origin/main`) |
| `gh api repos/Moaaz1996/MoaazTech_Squad --jq .private` | `false` (public, CI rules unchanged) |
| Context7 `/websites/developers_openai_api` (web search actions, `max_tool_calls`) | Read-only look-ups, cited in §14.1 |

## 15. Wave C build review: accounts, teams, admin portal and workspace (2026-12-26)

> **Plain language for the owner.** I checked the finished build of the accounts, the teams, the admin portal and your workspace.
> The main question was: can one customer ever see something of another customer? I found **no way**. The app checks it, and the
> database checks it again by itself.
>
> I found **one small gap (Low)** and fixed it: a few helper functions of the database could be run by every database user. No page
> and no request of the app could use this. It was only a second lock that was not closed.
>
> Two things you approved are **not built yet** (they are no security hole): backup codes for customers who use the authenticator
> app, and the switch that lets team members use their own AI key (code review report §7, DEF-043 and DEF-044).
>
> **Update of 2026-12-26:** the backup codes for customers are built (DEF-043, progress.md §3bq). Checked with tests: only keyed hashes are
> stored, a code works once also when two requests come at the same time, wrong codes count towards the lockout, no code is in a log, an
> e-mail or the activity, and a customer code never opens the portal.

**Verdict: PASS.** No Critical, High or Medium finding is open for the built parts. This section does not change gate 07.
Before production the conditions of §15.4 apply.

### 15.1 Scope and method

- **Database:** every migration from `20261219000000` to `20270114000000`, applied in order on PostgreSQL 16. Checked by query: row
  security on all tables, rights of `msq_app`, `msq_system`, `msq_global`, `msq_staff`, `anon` and `authenticated`, `search_path` and
  execute rights of every function. The definer functions for subscriptions, places, limits, searches, add-ons, prices, discounts,
  agents, knowledge sharing, invitations, ownership, deletion and the workspace were read.
- **Server code:** the guards (`src/app/_server`), the host guard, the staff sign-in store, and the modules staff, members, accounts,
  catalogue, platform AI, agents, channels and jobs. Every route under `/api/v1` was listed with its guard: each one has a session
  guard, a permission or a signature check. All pages of the portal ask for a staff session.
- **Tests as evidence:** `tenancy-c1.test.ts` reads every table as another account, and `tenancy-c1-routes.test.ts` calls every
  route with the ids of another account.
- **Not in scope:** online payment (not built), and a test by an outside company (recommended before many customers use the product).
- Staging and production were not touched.

### 15.2 Conditions of §14.6

| Condition | Result | Evidence |
|---|---|---|
| W-C2d invitation links | Met | `Referrer-Policy: no-referrer` in `next.config.ts` and the API; `members.test.ts` (token in no log line) |
| W-C2e idle time by the server | Met | `accounts.test.ts` (TC-476), `session-activity.test.ts` |
| W-C3a password and code again, staff sessions, grants | Met | `staff-accounts.test.ts`, `staff-team.test.ts`, `staff-limits-knowledge.test.ts` (TC-459, TC-460, RULE-130), `staff-auth.test.ts` (TC-438, SEC-055) |
| W-C3b text of customers in the portal | Met | Same nonce policy as the app (`src/proxy.ts`), no `dangerouslySetInnerHTML`, `33-admin.spec.ts` (SEC-066) |
| W-C3c limits of sub-admins, equal answers | Met | SEC-079 and SEC-080 tests in `staff-limits-knowledge.test.ts`, `staff-auth.test.ts`, `add-ons.test.ts`; daily summary in `daily-summary.test.ts` |
| W-C5 difference before publishing | Met | `version-changes.tsx`, `catalogue.test.ts`, `33-admin.spec.ts` (SEC-065) |
| W-C7 no plan, no writing | Met | `staff-accounts.test.ts` (TC-470), `background-jobs.test.ts` (EC-232), `automatic-trial.test.ts` |
| W-C8 web searches | Met | `search-limits.test.ts` (SEC-083, 50 at once), `agent-web-search.test.ts` (RULE-015, TC-485); the model only gets tools that read. Not yet tried with a real Claude or OpenAI key |

**Staff sign-in store (notes of 2026-12-18 in §14.6):**

| Asked | Result |
|---|---|
| Password hash | Argon2id, 64 MiB, 3 passes, 16-byte salt, secret derived from the keyring; RFC 9106 test vector; a stored hash cannot ask for unlimited work; an old hash or key version is replaced after a good sign-in |
| Codes of the app | RFC 6238 test vectors, one step either side, a used step never works again, one of two parallel requests wins (`staff-auth.test.ts`, SEC-086) |
| Backup codes of staff | 50 random bits, keyed hash, single use, counted by the lock, an alert to the owner of the code (TC-487 to TC-489) |
| Unknown address | One answer in the same time, a dummy hash, the lock counts unknown addresses too (SEC-080, RULE-066) |
| Reset | Needs the e-mailed code **and** the app or a backup code (EC-251) |
| Separate from customers | Own cookie, own tables, no Supabase Auth call; the sessions do not open each other (TC-474) |

### 15.3 Findings

| ID | Severity | OWASP / ASVS / CWE | Where | Finding | Status |
|---|---|---|---|---|---|
| SEC-097 | Low | A01, A05 / ASVS 4.1.3, 14.1.x / CWE-732 | Schema `app`, functions made after `20261219000000` | PostgreSQL gives every new function to every role. The default set for the schema could only add rights, so 14 functions stayed open to all database roles. For three of them (`can_open_account`, `default_account_for`, `open_account_role`) the migration had taken the right from `msq_app` on purpose, without effect: somebody who could already run SQL as `msq_app` could ask for the role of a person in an account by its id. No request of the app reaches this | **Fixed:** `20270114000000_wave_c_function_rights.sql` takes the right from everybody; the roles that need a function have an own grant. `tenancy-c1.test.ts` fails when a new function is open to all |

**Seen and accepted, no change:** somebody who knows a staff address can lock its sign-in for 15 minutes and can end a password
reset that is running; they get in nowhere, and this is the price of the lock (RULE-066). After a reset of the app the sign-in says
that an app is needed, but only after the right password.

### 15.4 Before production

| No. | What | Who |
|---|---|---|
| P-1 | Lawyer: text about opening customers' knowledge (OQ-29), OQ-31, OQ-37, OQ-38, and the list of processors (SEC-088) | Owner |
| P-2 | Repeat the isolation check of W-C1b on the production database, with the three restricted database users | DevOps, with the owner |
| P-3 | Verify the certificate of the database (`verify-full` with the CA of Supabase) | DevOps |
| P-4 | One question with web search on a real Claude key and a real OpenAI key | QA, with the owner's keys |
| P-5 | `docs/07-security/production-settings-checklist.md` | Owner, with help |
| P-6 | Optional: SEC-087 (a daily chain of the knowledge-access log) | Owner decides |

### 15.5 Commands run (2026-12-26)

| Command | Result |
|---|---|
| `npm audit`, `npm audit --omit=dev` | 0 vulnerabilities |
| All migrations on PostgreSQL 16, then a query for functions open to every role in the six schemas | None after `20270114000000` |
| Tests, types and lint | See the code review report §7.4 |

## 16. Skills and memory of the agents (CR-032), 2026-12-30

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-098 | High | Can a memory of one person reach another person, another agent or the staff? | **Closed.** Row rules bind every row to person and account, also for the owner of a team; both the list and the answer name the agent; no function of `staff_view` reads the table; the export of a team owner leaves out what members have. Tested with two accounts and a team (`agent-skills-memory.test.ts`, `tenancy-c1-routes.test.ts`) |
| SEC-099 | Medium | Can the method of a skill leak, or can text from a file become a memory and steer later answers? | **Closed.** The method is in no answer of the API to a customer, and the answer check of RULE-085 covers it. Only the person's own message is read, never a file, a web page or an answer; most words must stand in the message; memories go to the model as untrusted data after the knowledge |

**Never kept, checked in code and not only by the model:** passwords, one-time codes, API keys, card numbers, IBAN, long numbers, in Latin and Arabic
digits (`learn.test.ts`). **Remaining risk (R-51):** facts about health, religion or private life are left out by the instruction to the light model
only; code cannot recognise them. The person sees every entry and can delete it. The privacy text must name the memory before the first real
customer (OQ-31).

## 17. Public price page, demo, free and lifetime plans (CR-033), 2026-12-30

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-100 | Medium | Does the public page give away internal facts: customers, codes, archived or internal plans, the discount of one customer? | **Closed.** `app.public_plans()` returns a fixed list of columns without ids and codes, asks for the price without an account, and may be called by `msq_global` only. Agents that are for chosen customers are not named (TC-560) |

Also checked: only the platform owner can give a plan free or for life, by the app and by the database (EC-342, TC-562). The demo has no field, sends no
request and sets no cookie (TC-561). **Remaining risk (R-52):** a plan is public the moment it is saved; the page "New plan" says so.

## 18. Microsoft Teams (CR-036), 2026-12-30

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-105 | High | Can somebody else call the webhook, or make us send an answer with our key to a foreign address? | **Closed.** Size, signature (RS256 only), issuer, our app, time and the signed address are checked before anything is stored; the same address must be in the message and on our fixed list, which is checked again before each call. Redirects are refused (TC-573) |
| SEC-106 | Medium | Can a colleague or an administrator of the company read what is not meant for them? | **Reduced, rest accepted.** The app answers in the private chat only; a group gets one fixed sentence (TC-574). The administrator of the company can keep and read chats in Teams: the settings page and the first message say so |

Also checked: text of a person or an agent cannot become a tag or a mention in Teams; the person is stored as a keyed hash and the chat address encrypted (TC-572);
the app package holds no secret; only the platform owner can open Teams, checked by the app and by the database. **Not proved:** a real Microsoft account (R-55).

## 19. Connected calendars (CR-035 step 1a), 2026-12-30

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-101 | High | Can a text in a calendar make an agent change something or send data out? | **Closed for changes, reduced for the rest.** No tool of an agent can change a calendar; the code knows a fixed list of operations of Google (TC-570) and none shares a calendar or answers an invitation. A tool only makes a card, and the person sees every guest and every old and new value before Confirm. Events are given to the model as untrusted text. An answer that read the calendar cannot use the web, so nothing can leave in a search (both kinds of search; EC-350) |
| SEC-102 | High | Can an access key leak (database, log, browser)? | **Closed.** The long-lived key is encrypted in `secure.secret`; short-lived keys live in memory for one request. Neither is in an answer, an export or a log |
| SEC-103 | High | Can somebody connect a calendar to a stranger's account, or steal the key on the way back? | **Closed.** Fresh confirmation of the own login, PKCE, one-time state for this account and session (10 minutes), one fixed return address, a notice with the connected address. |
| SEC-104 | High | Can what is sent differ from what the person saw, or be sent twice? | **Closed.** Confirm names the version; the row changes from `open` to `sending` in one statement and is read again; the event is compared with its state at the provider; no second try after an unclear answer |

Also checked: row rules give a connection and a card to the person alone, also against the owner of the team (`app-links.test.ts`, TC-444); disconnecting, leaving a team and deleting the
account or the login delete the key at once; closing the app, the plan and the team's switch are checked at every use by the database. DEF-045 (deletion in a team failed) is fixed.
**Rest:** a connection that ends by itself is not withdrawn at Google; the key is gone here. **Not proved:** real accounts at Microsoft and Google (R-54).

### 19.1 Files (CR-035 step 1b), 2026-12-30

- **SEC-102, keys:** Microsoft answers a download with another address; that address never gets our key (`apps.test.ts`).
- **SEC-103, the way back from Google's window:** the state is used once and only in the session that started it; ids of files are checked before use, and the page to return to is
  ours, never one from the request.
- **What can be read:** Google gives us only the chosen files (`drive.file`). Microsoft has no such right: `Files.Read` covers the person's OneDrive; our code lists a folder only when the
  person opens it and reads only the files that person picked. The notice says so. No agent has a tool for files. The list of Google's operations now has seven (TC-570).
- **Content:** a copy goes through the checks of an upload. Reading stops at the size limit, whatever the provider said about the size.
- **Deletion:** copies from Google Drive go with the connection, by a trigger in the database, so on every way a connection ends (EC-348).

### 19.2 Outlook mail (CR-035 step 2), 2026-12-30

- **SEC-101, orders in a mail (EC-296):** the code has three calls for mail: search, read, send (TC-570). The tools of an agent only read or make a card; sending happens only after the
  person presses Send. Mails are given to the model as untrusted text. An answer that looked at mail cannot use the web and the other way round (TC-532). **Rest:** a model can still be led to
  write a wrong text or address on a card. That is why every address is shown in full and an unknown one is marked "New recipient" (EC-304).
- **SEC-104, what is sent:** Confirm names the version of the card; only the row is sent; a line break in the subject is taken out; at most 10 recipients and 20 mails in 24 hours, counted
  under a lock. A mail without a clear answer is never sent again (EC-298).
- **What is stored:** no mail. A source under an answer keeps the subject and the link; a card keeps the text to be sent and is emptied after 30 days; recipients are keyed hashes for each person;
  the activity log names the provider only.
- **Where it is closed:** Telegram, Teams, scheduled tasks and the daily report get no mail tool; the plan, the portal's switch, the team's switch and the connection are checked at each use.
- **Accepted:** Microsoft gives one key for all parts of a connection. When only the mail part ends (plan, EC-302), our code stops using it, but Microsoft's permission stays until the person
  disconnects or removes it there. **Not proved:** a real mailbox (R-54).

## 20. Second look at everything built since 2026-12-29, 2026-12-31

Read again: connected calendars, files and mail (`src/modules/apps`, `src/apps`), Microsoft Teams (`src/channels/teams`, `src/modules/channels`), skills and memory, the public price page, and
the migrations 20270118000000 to 20270124000000. **No new security finding.** Two mistakes in how things work were found and fixed: DEF-048 and DEF-049 (`docs/06-code-review/code-review-report.md`).

- **Closed again by reading:** no agent tool can change or send anything; a card is sent once and only in the version the person saw; keys of apps never leave the server or our fixed list of
  addresses; the Teams webhook checks signature, app, time and address before it stores anything; every new table gives a row to its person alone; only the platform owner can open an app or
  Teams or give a plan for life.
- **Libraries:** `npm audit` reports 0 known problems in what we deliver.
- **Supabase's own check of staging:** 23 notes "row rules without a policy" are meant that way (closed tables of the platform, read only through functions). Two warnings are known: `pg_net` is
  in the schema `public`, and Supabase's check of leaked passwords is off, because our own check (CR-018) does it.
- **To check with a real Microsoft account:** whether Teams sends `<`, `>` and `&` in a person's text as they are or as `&lt;` (R-55); it changes only how the text reads.

## 21. Recording online meetings (CR-037), 2026-12-31

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-107 | High | Can somebody else see or hear a recording, or can a page record without the person? | **Closed.** The browser asks the person at each start and shows that it shares; only our own pages may ask. Row rules give a meeting to its person alone, also against the owner of the team. The addresses for playing live one hour and are made only for the own meeting. The video goes to no AI provider; only the sound does, as before |
| SEC-108 | High | Can words spoken in a meeting give an agent orders, or leave through a search? | **Closed for sending, reduced for the rest.** The Coordinator only reads; transcripts and minutes are given to the model as untrusted text. An answer that read a meeting cannot use the web, nor the other way round. Only the own meetings outside the Trash are read, and only for answers in the web app |

Also checked: the size of a video is read from the storage, not taken from the browser; a full storage never costs the sound; the export has the video without storage keys; "Delete everything",
the Trash and the nightly step delete the video with the sound; `app.note_storage_use()` works for the account of the request only and gives the people to tell, no numbers.
**Accepted (R-56):** a person can share the whole screen with private things on it; the rules on the page advise the tab of the meeting. The person confirms that everybody agreed (RULE-033); the
lawyer still checks that text with the others before production. **Not proved:** a real meeting and the real file storage.

## 22. "Delete for good" and the pictures of a meeting (CR-038, CR-039), 2026-12-31

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-109 | Medium | Can a picture of the screen leak, or can text on it give the AI orders? | **Closed for storing, reduced for the rest.** The picture goes from the page to the connected AI provider and nowhere else: not to the storage, the database or the log. The model gets no tools and no other data, and of its answer only a list of short names is taken; everything else is dropped. The display name for "You" is put in by the app, not sent with the picture; like every participant it is part of the minutes the Coordinator can read. A name in the minutes is untrusted text for the Coordinator like the rest of the minutes (SEC-108). Pictures are taken only while the browser shows that the screen is shared, only for the own meeting, at most 40 |

Also checked: "Delete for good" works only for an item that is in the Trash and that the person can restore; the row rules of the database decide this too, so another customer and a colleague get "not
found" (tested for every route). The question names the item, and the wrong time (restored meanwhile) deletes nothing. There is no way to delete several at once.
**Accepted (R-56):** a picture can show more than names (slides, faces, a chat). The rules on the page say before the start that pictures are sent; the lawyer reads this text with the others before
production. **Not proved:** a real model and a real meeting.

**Review of 2027-01-01** (all code since CR-037): no new finding of the kind SEC. Two privacy defects were found and fixed: DEF-059 (files that stayed after a deletion) and DEF-060 (a recording that went on
without its page), see the code review report.

## 23. My day, cards of the Coordinator, calendar both ways (CR-043), 2027-01-01

| ID | Severity if it happened | Question | Result |
|---|---|---|---|
| SEC-110 | Medium | Can a text from outside (event, task, file, message) save, change or delete an entry? Can somebody else press the button? | **Closed.** The model can only read and prepare; no tool saves. A card is stored with the person's own rights and changes one entry only after that person's Confirm. A press in Telegram or Teams counts only for the account that is linked, in the place it is linked to, and once (tested with a stranger, a second press and a press in two places). An entry that changed after the card was made is not overwritten (EC-384). The reading tool gives only the person's own entries, and events only of calendars that the person opened for the Coordinator (RULE-151) |

Also checked: `calendar_link` has the row rules of the person alone, also in a team, and holds no content. What comes back from a calendar changes only the linked entry, and only its time and title; it is stored as text and never
run. The cards and the new routes answer "not found" for another customer and for a colleague (tested for every route). In the portal the new addresses are on the closed list of the workspace; the calendar ones are not.
**Accepted:** the Coordinator sends the titles and details of the entries it reads to the connected AI provider, as it does with the calendar and the minutes; the data notice says so.
**Not proved:** the real Outlook and Google.

## 24. Export and Trash of the daily reports, pages in lists (CR-044, CR-045), 2027-01-02

No finding. Checked: API-282 and API-283 read and change only reports of the signed-in person; for another customer and for a colleague they answer "not found" (`tenancy-c1-routes.test.ts`, `reports-trash.test.ts`). The PDF is
made on request, limited to 31 reports and 20 requests a minute, sent with `no-store` and not kept; its file name holds only the day. "Delete for good" removes the text at once; the row that stays has the day and the period and no
content. Numbers of rows and pages from the address are checked (at most 100 rows). The cookie `msq_rows` holds names of lists and numbers and is read only for the length of a page. The closed list of the portal's workspace got the
three addresses of the Trash that its new tab needs (`host-guard.test.ts`). The list of a customer's knowledge in numbered pages (migration `20270130000000`) uses the same function with the same checks: entry in the audit log of the last
minute, open grant of this staff session, platform owner; each page that is opened is one more entry in the audit log.
