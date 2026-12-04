# Change Request CR-008 — Record the phase 08 changes (including Supabase Storage)

| Field | Value |
|---|---|
| Raised by | Phase 08 (QA & UAT on staging): staging defects DEF-017..DEF-025, enhancement ENH-002 and the owner's deploy and storage decisions; written up by solution-architect |
| Raised in phase | 08 |
| Date | 2026-12-03 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium (the code for items 1–8 and 10 is already on `main`; the approved documents must describe it before the QA agent tests against them. Item 9 is needed before files can be stored on staging) |
| Status | Proposed (each change below was approved by the owner on the date shown; takes effect when this PR is merged) |

> **Plain language summary for the owner**
>
> Since phase 07 we fixed several problems found on staging, and you made a few decisions. The code is already merged.
> This change request **writes those changes into the approved requirements and design**, so the documents match the app
> before the QA agent starts testing. **It changes documents only, no code.**
>
> What it records:
> 1. **AI provider errors are named correctly.** A "too many requests" limit from Groq is now shown as **"rate limited"**
>    (try again in a minute), not "your credit is used up", and it never switches your connection off. A request that is too
>    big for the provider says **"request too large"**. If a connection was wrongly marked "out of credit", it **recovers by
>    itself** on the next successful call.
> 2. **The default model is a sensible chat model** that can search the web, not simply the first model in the provider's list.
>    Model pickers only show chat models.
> 3. **Each request is kept small enough for free tiers** (Groq: about 4,000 tokens; never more than the 8,000 we agreed).
> 4. **The verification code is sent by itself after the 6th digit**, everywhere a code is asked for. Recovery codes still
>    need the button. The code field never shows your saved password.
> 5. **Browsers may only auto-fill the sign-in and verification fields**, never an API key or a label (new requirement NFR-021).
> 6. **Reminders understand "in 3 minutes", "3 mins from now", «بعد ربع ساعة»** and similar phrases in Arabic and English.
> 7. **Staging and production are two separate Vercel projects**, each with a fixed address.
> 8. **Database changes on staging are applied by hand (with your approval) until phase 09** adds them to the deploy pipeline.
> 9. **Files can be stored in Supabase Storage instead of Cloudflare R2** (your decision on 2026-12-03, because R2 needs a payment
>    card). The code for this is PR #36 (`feat/supabase-storage`). **Update 2026-12-04:** you enabled Cloudflare R2 after all, so
>    **staging uses R2** as originally designed (uploads and the data export verified). Supabase Storage stays as a fallback
>    option that is switched on only by a setting.
> 10. **The database connection and background-job time limits** that fixed the hanging pages (DEF-017).
>
> **What this means for section 7:** the Supabase Storage limits (50 MB per file, 1 GB in total, shared keys) apply only if an
> environment is ever switched to Supabase Storage. Since staging runs on R2, nothing needs deciding now: D-1, D-2 and D-4 are
> decided if and when Supabase Storage is switched on, and D-3 (backups) and D-5 (production storage) are decided in phase 09. The two optional AI features of open question OQ-15 stay **not built**; they are written down in section 6 for later.

## 1. What is wrong or missing

The approved phase 03 and 04 documents (gate 03 revision 4, gate 04 revision 5) no longer match `main` after the phase 08 PRs
#25, #26, #28, #30, #31 and #33, and they do not yet allow the owner's storage decision of 2026-12-03. Under gate rule 7 the
approved documents change only through a CR. The developer listed these items in `docs/05-development/progress.md` §3k–§3o and
§4 (DEV-98..DEV-101) and in `docs/08-qa-uat/staging-status.md` §6.

| # | Item | Owner approval | Approved text before this CR |
|---|---|---|---|
| 1 | Phase 08 document edits already made on fix branches | 2026-11-28 ("recorded in the next CR", progress.md §3k); PRs #25, #28 merged | Edits on `main` without a CR (see 3.1) |
| 2 | DEV-98 default model (replaces DEV-30), DEV-99 out-of-credit recovery, DEV-100 error codes and per-provider budgets; TC-014 | 2026-11-30 (fix approved; PR #31 merged) | RULE-052 had only "rate limit or timeout → busy"; EC-015 "no retry" with no recovery; NFR-012 fixed 8,000 only; ADR-010 / API-021 "first model listed" (DEV-30) |
| 3 | OQ-15 exact wait field and per-owner budget setting | **Deferred** (not built; see §6) | — |
| 4 | ENH-002 / DEV-101 automatic verification after 6 digits; one-time-code field (DEF-023) | 2026-12-01 (owner request and approval; PR #33 merged) | US-001 / UC-001: "owner enters the code" (button) |
| 5 | DEF-018 no browser autofill outside credential fields | Owner instruction 2026-11-30 (PR #30 merged) | No requirement |
| 6 | DEF-024 / DEF-025 relative reminder times in Arabic and English | 2026-12-01 (reported by the owner; PR #33 merged) | RULE-032: "Relative times ('tomorrow', 'next Friday')" only |
| 7 | One Vercel project per environment | 2026-11-28 ("two projects"; PR #26 merged) | ADR-005 / architecture §4: staging on "Vercel preview deployments" |
| 8 | Staging migrations applied by hand until phase 09 | 2026-11-28 (each apply approved; `staging-status.md` §2) | Not described |
| 9 | Supabase Storage as an alternative to R2 | 2026-12-03 (R2 needs a payment card) | ADR-006: Cloudflare R2 only |
| 10 | DEF-017 database client settings; job run-time limit | 2026-11-30 (PR #28 merged) | Not described |

## 2. Why it matters (evidence)

- PRs on `main`: #25 (phase 08 fixes, CR-007 built), #26 (one Vercel project per environment), #28 (DEF-017), #30 (DEF-018),
  #31 (DEF-019..DEF-022), #33 (DEF-023..DEF-025, ENH-002). Each was squash-merged by the owner.
- `docs/05-development/progress.md` §3k (owner decisions 2026-11-28), §3l (DEF-017), §3m (DEF-018), §3n (DEF-019..DEF-022 with the
  error classification and context budget tables), §3o (DEF-023..DEF-025, ENH-002), §4 DEV-98..DEV-101, §5a OQ-15.
- `docs/08-qa-uat/staging-status.md` §2 (manual migrations), §4 (file storage options), §6 (items waiting for this CR).
- Code read for this CR: `src/modules/ai/provider-errors.ts`, `context-budget.ts`, `model-catalog.ts`, `provider-test.ts`,
  `gateway.ts`, `src/modules/speech/service.ts`, `src/lib/error-codes.ts`, `src/lib/db/client.ts`, `src/jobs/runner.ts`,
  `vercel.json`, `.github/workflows/deploy.yml`, `src/lib/csp.ts`, `src/components/meeting-failure.ts`.
- Supabase documentation (checked 2026-12-03): "Storage → Limits" (Free plan: global file size limit 50 MB, cannot be raised),
  "Manage Storage size usage" (Free: 1 GB), "Bandwidth & Storage Egress" (Free: 10 GB shared with the database),
  "S3 Compatibility" (presigned URLs with Signature Version 4; ListObjectsV2, Get/Put/DeleteObject(s), multipart supported; no
  bucket lifecycle API), "S3 Authentication" (S3 access keys give full access to all buckets and bypass RLS; server-side only).

## 3. Proposed change

### 3.1 Item 1: phase 08 edits already on `main` (checked, consistent, recorded)

| Document | Edit (PR) | Check |
|---|---|---|
| `project-structure.md` §7 | `SESSION_MAX_HOURS` row: default 12, **a value above 12 stops the app on any Vercel deployment** (owner decision 2026-11-28, option a) (PR #25) | Matches `src/lib/env.ts` (`SESSION_MAX_HOURS_CAP`) and ADR-004; recorded in the ADR-004 CR-008 amendment |
| `project-structure.md` §7 | `DATABASE_URL`: **transaction mode (6543) recommended on Vercel, session mode (5432) allowed**; `max_pipeline: 1`, `prepare: false`; `DATABASE_POOL_MAX` default 3 (PR #28) | Matches `src/lib/db/client.ts`; recorded in the ADR-003 CR-008 amendment |
| `architecture.md` §9 | `__Host-msq_session` "built with the phase 08 fixes" (was "phase 09") (PR #25) | Matches `src/lib/cookies.ts`, ADR-004 |
| `openapi.yaml`, `api-documentation.md` | "Planned in TD-0xx" notes for TD-057..TD-060 removed; api-documentation version row 0.5 (PR #25) | No "planned" note left (searched); no path, schema or error code changed; contract tests unchanged |

### 3.2 Phase 03 (requirements)

| Document | Section | Change | Item |
|---|---|---|---|
| `BRD.md` | RULE-052 | Classification: "out of credit" only for explicit billing errors; **rate limited** (retried within 60 s respecting the provider's wait, no status change, no alert, then "rate limited"); **request too large** (not resent unchanged, backup tried); "busy" for time-outs and server errors; out-of-credit recovery | 2 |
| `BRD.md` | EC-015, EC-016 | Recovery (EC-015); "rate limited" instead of "agent busy", connection unchanged (EC-016) | 2 |
| `BRD.md` | **EC-064** (new) | One AI request larger than the provider allows → not resent, backup tried, "request too large" | 2 |
| `BRD.md` | RULE-032 | Supported relative-delay phrase families in English and Arabic (code: `src/modules/coordinator/parse.ts`), elapsed time for minutes and hours, wall-clock time for days and weeks, light-model fallback | 6 |
| `PRD.md` | FR-004 | Chat models only; default model by capability (DEV-98) | 2 |
| `PRD.md` | FR-033 | Relative delays in English and Arabic | 6 |
| `PRD.md` | FR-055 | Adds "request too large"; rate limit never changes a connection; recovery | 2 |
| `PRD.md` | FR-063 | One-time-code field verifies by itself after six digits; recovery codes with the button | 4 |
| `PRD.md` | NFR-012 | Whole request also capped per provider at or below 8,000 (Groq 4,000; unknown OpenAI-compatible 6,000) | 2 |
| `PRD.md` | **NFR-021** (new) | Browsers and password managers must not fill or offer credentials outside the credential fields; API keys in masked text fields; guarded by automated tests | 5 |
| `use-cases.md` | UC-001 step 3, new 3c, 3d; UC-002 E2 and Related; UC-013 step 2 | Automatic verification, recovery code mode, wrong code; EC-064; relative delays | 2, 4, 6 |
| `user-stories.md` | US-001, US-004, US-010, US-033 | New scenarios: automatic verification, recovery code; out-of-credit recovery, rate limited, request too large; default model; relative delay | 2, 4, 6 |
| `test-cases.md` | TC-001, **TC-014** updated; **TC-206..TC-212** added | TC-014 now expects **"rate limited" (`AI_RATE_LIMITED`)**, connection active, no alert. TC-206 out-of-credit recovery; TC-207 request too large; TC-208 default model; TC-209 per-provider budget; TC-210 no autofill; TC-211 one-time-code field and automatic verification; TC-212 relative reminder times | 2, 4, 5, 6 |
| `process-diagrams.md` | P-07 | Rate limited and request too large as separate outcomes | 2 |

DEF-023 (the code step re-used the password field and showed the saved password) needed **no requirement change**: it is a
defect against the existing US-001. It is noted in ADR-004 and covered by TC-211. DEF-025 (light-model reminder parsing ran
out of output tokens) also needed none; it is noted in the ADR-010 amendment.

### 3.3 Phase 04 (design)

| Document | Section | Change | Item |
|---|---|---|---|
| `adr/ADR-003-database-and-kb-search.md` | New amendment | `max_pipeline: 1`, `prepare: false`, bounded waits, per-transaction `statement_timeout` / `idle_in_transaction_session_timeout`, `503 SERVICE_UNAVAILABLE` on time-out; `DATABASE_URL` mode | 1, 10 |
| `adr/ADR-004-auth.md` | New amendment | CR-007 built (TD-057..TD-060), `SESSION_MAX_HOURS` cap; one-time-code field (DEF-023); automatic verification (ENH-002, DEV-101); no autofill outside credential fields (DEF-018, NFR-021) | 1, 4, 5 |
| `adr/ADR-005-hosting.md` | New amendment | Two Vercel projects (staging `moaaztech-squad-staging`, `VERCEL_PROJECT_ID`; production `moaaztech-squad`, `VERCEL_PROJECT_ID_PRODUCTION`, phase 09); same-id safety check | 7 |
| `adr/ADR-006-file-storage.md` | New amendment | `STORAGE_PROVIDER` = `r2` \| `supabase`; Supabase Storage via its S3-compatible API or signed URLs; private buckets; `eu-central-1`; Free plan 1 GB / 50 MB per file; project-wide S3 keys as a known risk; CSP origin; processor list | 9 |
| `adr/ADR-007-jobs-and-scheduler.md` | New amendment | `RUN_TIMEOUT` at 270 s, `after()` on API-109, `maxDuration` per route; **staging migrations by hand until phase 09** (target: phase 09 deploy pipeline) | 8, 10 |
| `adr/ADR-010-ai-gateway.md` | New amendment | DEV-98 default model; DEV-100 error classes table; DEV-99 recovery; per-provider budget table; DEF-025 note; OQ-15 deferred | 2, 3 |
| `adr/ADR-018-backups.md` | Note | Backup destination without R2 is open until phase 09 | 9 |
| `architecture.md` | Version 0.5; §0; §1 storage row; §3 container label; §4 environments table and note; §5 topology label; §6.1 run-time limit and database client; §9 trust boundary, CSP, encryption; §11 cost; §12 **AR-9** | Items 7–10 | 7–10 |
| `data-model.md` | Version 0.6; intro; ERD key comments; §5 Backups row | Object storage is R2 or Supabase Storage; no table or column change | 9 |
| `project-structure.md` | Version 0.5; §6 deploy workflow; §7 `STORAGE_PROVIDER`, R2 and Supabase Storage rows, Vercel and deploy secrets / variables | Names of the Supabase Storage variables per PR `feat/supabase-storage` | 1, 7, 8, 9 |
| `api-documentation.md` | Version 0.6; §1 base URL; §2 `AI_RATE_LIMITED` row; reply codes `AI_OUT_OF_CREDIT`, **`AI_RATE_LIMITED`**, **`AI_REQUEST_TOO_LARGE`**, `AI_BUSY`; API-021 (DEV-98); API-069 (DEF-024, DEF-025) | Descriptions only | 2, 6, 7 |
| `openapi.yaml` | `info.description` CR-008 note; staging server URL; API-021 and API-069 descriptions; `Message.systemCode`, `Meeting.failureCode` (also `PROCESSING_FAILED`, TD-051), tracking-run `errorCode` descriptions | **Descriptions only.** `AI_REQUEST_TOO_LARGE` is a reply code in free-string fields, not an HTTP error, so no enum or response changes; `429 AI_RATE_LIMITED` already existed. Version stays 0.2.0 | 2, 6, 7 |
| `api-sequence-diagrams.md` | Legend; "AI provider failure, backup" | Rate limited / request too large branches; out-of-credit recovery | 2, 9 |

### 3.4 Records

| Document | Change |
|---|---|
| `docs/traceability-matrix.md` | Intro paragraph; FR-004, FR-033, FR-055, FR-063, NFR-012 rows (TCs, code, CR column); new NFR-021 row; RULE-015, RULE-032, RULE-052, RULE-053, RULE-065, RULE-066, RULE-070, EC-015 rows; new EC-064 row; ADR statuses; new §9 CR-008 map and coverage re-check |
| `gates/03-analysis.approved` | `revision` 4 → **5** (`# CR-003, CR-005, CR-007, CR-008`) |
| `gates/04-design.approved` | `revision` 5 → **6** (`# CR-004, CR-005, CR-006, CR-007, CR-008`) |

### 3.5 Item 9 in detail: Supabase Storage (what changes, and what the storage PR decides)

- **Switch:** `STORAGE_PROVIDER` = `r2` | `supabase`, per environment. The storage port (`src/lib/storage`) keeps its operations
  (presigned PUT / GET, list by prefix, delete, `modifiedBefore` sweep); keys, prefixes, link lifetimes and checks are unchanged.
- **Exact variable names, the default and the operations supported per provider come from PR `feat/supabase-storage`.** That
  branch was not pushed when this CR was written (`git fetch origin feat/supabase-storage`: no such ref), so the documents name
  them generically ("Supabase Storage S3 access key id and secret, S3 endpoint and region, bucket names") and say "per PR
  `feat/supabase-storage`". When that PR is merged it fills `project-structure.md` §7 with the names under this CR's approval
  (descriptive only) or, if it changes behaviour beyond this section, in a follow-up CR.
- **Phase 07 security notes — what changes (the phase 07 report itself is not edited):**
  - **C-6** (R2 bucket in the EU jurisdiction, token scoped to the bucket with read, write and list, CORS limited to the app
    origin): applies only with `STORAGE_PROVIDER=r2`. With Supabase Storage: private buckets in the environment's own project
    (`eu-central-1`), S3 access keys server-only and different per environment; **no bucket-scoped key exists** (known risk,
    decision D-4 below).
  - **C-7** ("production and preview use different values … R2 keys; `R2_ACCOUNT_ID` set for the narrowed CSP"): "preview"
    now reads "the staging and production projects" (item 7); with Supabase Storage the S3 keys replace the R2 keys and the CSP
    allows the Supabase Storage origin instead of the R2 endpoint.
  - **SEC-008** (CSP `connect-src` narrowed to the app's own R2 account): the same narrowing must hold for Supabase Storage:
    only that project's storage origin (`https://<project-ref>.storage.supabase.co` or the project URL), never a wildcard.
  - **C-13** (manual R2 prefix clean-up runbook if a deletion job dies, TD-047): applies to whichever store is in use.
  - The STRIDE row "Browser ↔ R2" and the infrastructure row "R2 EU jurisdiction" read "browser ↔ object storage" and "Supabase
    Storage, `eu-central-1`" for a Supabase deployment.
- **Processor list and privacy text:** API-013 and the privacy page (`messages/*.json`) name "Cloudflare R2" today; they must name
  the store in use (Supabase, EU). Changed by the storage PR; NFR-007 itself does not change (it lists processor types).

### 3.6 Design choices made while writing this CR

These follow from approved decisions and the code; they are listed so the owner can object.

- **New IDs instead of overloading old ones:** EC-064 (request too large), NFR-021 (no autofill), TC-206..TC-212. No ID is removed.
- **TC-014 keeps its ID** and changes its expected result to "rate limited" (owner instruction for this CR).
- **No contract change:** `AI_RATE_LIMITED` (HTTP 429) already existed; `AI_REQUEST_TOO_LARGE` is only a reply code (free-string
  fields), so `openapi.yaml` changes descriptions only and stays at version 0.2.0. The contract tests run unchanged (§5).
- **The staging server URL in `openapi.yaml`** is now the real fixed address (it was a placeholder for phase 09).

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | 2 rules, 2 ECs, 4 FRs, 1 NFR, 3 use cases, 4 stories clarified; **new**: EC-064, NFR-021, TC-206..TC-212; TC-001 and TC-014 updated |
| Design / API / data model | Amendments to ADR-003, 004, 005, 006, 007, 010; note on ADR-018; architecture, data-model and project-structure notes; `openapi.yaml` descriptions only (no path, schema, field or HTTP error code added) |
| Code already written | **None changed in this PR.** Items 1, 2, 4–8 and 10 are on `main` (PRs #25, #26, #28, #30, #31, #33). Item 9 is built in PR `feat/supabase-storage` (separate agent); item 8's pipeline step in phase 09 |
| Code to write later | Item 9 (storage PR); phase 09: migration step in the deploy pipeline, production Vercel project and `VERCEL_PROJECT_ID_PRODUCTION`, backup destination (decision D-3); the QA phase adds the new TC ids to the existing DEF / ENH test names |
| Schedule / cost | None for this PR. Supabase Storage Free: US$0 within 1 GB |

## 5. Affected IDs

- **New:** EC-064, NFR-021, TC-206, TC-207, TC-208, TC-209, TC-210, TC-211, TC-212.
- **Changed:** RULE-032, RULE-052, EC-015, EC-016, FR-004, FR-033, FR-055, FR-063, NFR-012, UC-001, UC-002, UC-013, US-001, US-004,
  US-010, US-033, TC-001, TC-014.
- **Design:** ADR-003, ADR-004, ADR-005, ADR-006, ADR-007, ADR-010, ADR-018; API-021, API-069 (descriptions); `Message.systemCode`,
  `Meeting.failureCode`, tracking-run `errorCode` descriptions; staging server URL.
- **Related:** DEF-017..DEF-025, ENH-002, DEV-30, DEV-98, DEV-99, DEV-100, DEV-101, OQ-15, TD-030, TD-046, TD-047, TD-051, TD-057..TD-060,
  SEC-008, RULE-015, RULE-053, RULE-063, RULE-065, RULE-066, RULE-070, RULE-071, NFR-007, NFR-013, API-013, API-020.

**Validation done for this PR:** Redocly lint of `openapi.yaml`; every Mermaid diagram touched rendered with the Mermaid CLI
(all 39 diagrams in architecture.md, data-model.md, api-sequence-diagrams.md and process-diagrams.md); phase 03 coverage re-check (every v1
FR ↔ US 66/66, US ↔ FR 60/60, v1 US ↔ TC 55/55, v1 RULE ↔ TC 70/70, v1 EC ↔ TC 61/61, no v1 test to a v2 item, no dangling IDs,
212 TCs of which 204 v1); contract tests `tests/contract` 124 / 124 passed (run without the coverage threshold, which only applies to the full suite).

## 6. Open points

### OQ-15 — deferred (not built, not in the contract)

The owner did not ask for these to be built now; they stay out of `openapi.yaml` and out of the requirements.

| # | Proposal | Why it is deferred | What it would change |
|---|---|---|---|
| OQ-15 (a) | Show the exact wait ("try again in 45 seconds") on a rate-limited reply: a new optional, nullable `Message.retryAfterSeconds` (integer, seconds), filled only when `systemCode = AI_RATE_LIMITED` and the provider gave a wait. The gateway already returns it (`GatewayResult.retryAfterSeconds`) | Today's text ("try again in a minute", or later when a daily limit is used up) is enough for UAT; the contract tests refuse fields that are not in the contract, so it needs its own CR | `openapi.yaml` `Message` schema (additive), chat and Telegram texts, one test |
| OQ-15 (b) | An owner setting for the per-request size, e.g. "small (free tiers)" / "normal (up to 8,000 tokens)", stored in owner settings and read by `context-budget.ts` before the per-provider defaults | The automatic per-provider budgets (ADR-010 amendment) handle the Groq free tier; a setting would change API-010 (`OwnerSettings`) | API-010 schema (additive), settings screen, NFR-012 wording |

If the owner wants either, it is raised as a new CR with the proposal above.

### Not changed

- **Per-reminder delivery channels:** checked in phase 08 (progress.md §3o); FR-040, RULE-038 and US-033 ask for channels per
  notification type, which is what the app does. API-070 already accepts `channels`; a per-reminder picker would be a small UI
  addition only if the owner asks.

## 7. Decisions needed (owner)

These are **not** decided by this CR. The documents above mark them as open. **Since 2026-12-04 staging uses Cloudflare R2**
(owner enabled R2; uploads and the export verified), so D-1, D-2 and D-4 apply only to an environment switched to Supabase
Storage and are decided then; D-3 and D-5 are decided in phase 09. The storage PR (#36) already enforces a configurable per-file
limit (`STORAGE_MAX_FILE_MB`, 50 MB by default with Supabase) with a clear refusal, so switching does not break silently.

| # | Decision | Options | Proposed |
|---|---|---|---|
| D-1 | **File size limit on Supabase Storage Free (50 MB per file).** Uploaded meeting audio may be up to 300 MB (RULE-071) and an export up to 512 MB (TD-046); neither fits | (a) Accept a 50 MB limit for uploaded meeting files and exports while an environment uses Supabase Storage Free (a CR to RULE-071 and the export cap); (b) use R2 (card) or Supabase Pro (paid) where large files are needed; (c) keep staging on Supabase Storage for UAT with files under 50 MB and decide production in phase 09 | (c) for staging now; production in phase 09. Recorded meetings are uploaded in about 1.2 MB pieces and documents are at most 25 MB, so they work |
| D-2 | **Total storage 1 GB** (NFR-013 says 5 GB of documents and audio) | (a) Accept 1 GB while on Supabase Storage Free, with the usage alert; (b) R2 or a paid plan | (a) for staging and UAT; production in phase 09 |
| D-3 | **Backup destination without R2** (ADR-018 uses an R2 bucket with a 30-day lifecycle rule; Supabase Storage has no lifecycle rules and counts backups in the 1 GB) | Decide in phase 09 before the backup job is built | Decide in phase 09 |
| D-4 | **Accept the project-wide Supabase S3 access keys** (full access to every bucket, bypass RLS; no bucket-scoped key as with R2) | (a) Accept with the mitigations in the ADR-006 amendment; (b) use Supabase signed URLs with the service key only (same reach) | (a); the storage PR decides the access method |
| D-5 | **Which store production uses** | `STORAGE_PROVIDER=supabase` or `r2` for production | Decide in phase 09, with D-1..D-3 |

## 8. Decision (owner)

Items 1, 2, 4–8 and 10 were approved by the owner on the dates in §1 and are merged. Item 9 is the owner's decision of 2026-12-03;
its code is PR #36 (`feat/supabase-storage`). On 2026-12-04 the owner enabled Cloudflare R2, and staging uses R2 (ADR-006 as
designed); Supabase Storage is kept as a fallback (DEV-102). OQ-15 is deferred (§6). D-1..D-5 (§7) are open as described there. Merging this CR PR records the
approved items in the approved documents. Gate files bumped: `gates/03-analysis.approved` revision 5, `gates/04-design.approved`
revision 6.
