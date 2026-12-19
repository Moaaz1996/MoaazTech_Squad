# ADR-033 — Error log and the Logs page: content-free events per region, aggregated in the global plane

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | ENH-038; RULE-125, RULE-116, RULE-094; FR-135, FR-136; NFR-034; EC-219..EC-221; UC-040, US-118; ADR-013 (amended), ADR-024, ADR-027 |

## Context

The owner wants a **Logs page** in the admin portal: errors with time (viewer's time zone), account and user when known, region, page
or action, error code, a reference id the user also sees, and a count of repeats; filters (dates, account, user, page or action, code,
region), search by reference id or account, newest first, 50 per page; visible to the platform owner and sub-admins with
`errors.view`; kept 90 days; **never** content, secrets, codes or passwords; an entry appears within 1 minute and a search by reference
over 90 days answers within 3 seconds (NFR-034); an optional spike alert later (FR-136, Could). Sentry (ADR-013) stays for stack traces
of the developers; it is not the Logs page.

## Options considered

| Criterion (weight) | A. **Regional error events (outbox) shipped to one global table** | B. Read Sentry through its API | C. One log table per region, the portal queries both |
|---|---|---|---|
| No content possible (×3) | 5: closed columns, no free text | 2: Sentry events can carry messages and breadcrumbs | 5 |
| One page for both regions, fast search (×2) | 5 | 3 | 3 |
| Residency (×2) | 5: ids and codes only leave the region | 3 | 5 |
| **Weighted score** | **5.0** | 2.6 | 4.4 |

## Decision

We will use **Option A**.

1. **Reference id:** every request and job run gets `requestId`; the user-facing reference is its first 8 characters in Crockford
   base-32, shown as `XXXX-XXXX` (for example `7F3K-92QD`), in every problem+json (`requestId` and `reference`) and on every error
   screen and agent error reply.
2. **Write path:** the route layer's error handler and the job runner call `recordError()` for every `5xx`, every error code on the
   "track" list (provider failures, time-outs, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`, delivery failures, job `dead`), and selected
   `4xx` codes that signal a bug (P: `TENANT_CONTEXT_MISSING`, `CONFLICT` from invariants). It inserts a row into the regional
   `ops.error_event` **in its own short transaction** (so it is kept even when the request's transaction rolls back) with **closed
   columns only**: `occurred_at`, `region`, `account_id` (nullable), `user_id` (nullable), `action` (an id from a fixed catalogue: the
   API id, page id or job kind, for example `API-037`, `page:knowledge`, `job:document.extract`), `error_code` (from the error catalogue),
   `http_status`, `request_id`, `reference`. There is **no message, detail, stack, URL, query string, file name or e-mail column**
   (EC-219, EC-221: before sign-in the account and user are null). Values are validated against the catalogues; anything else is
   replaced by `UNKNOWN`.
3. **Ship:** `error.ship` (system step, every 15 s) sends new events to the global plane (API-195, batch ≤ 500, ids and codes only) and
   marks them shipped; regional events are deleted after 7 days.
4. **Global store (`platform.error_log`):** one row per **group** = (`region`, `account_id`, `user_id`, `action`, `error_code`,
   5-minute bucket) with `count`, `first_at`, `last_at`, and `platform.error_reference` (reference → group) so a search by reference
   finds its group (EC-220: thousands of the same error are one row with a count). Indexes: `(last_at desc)`, `(account_id, last_at
   desc)`, `(error_code, last_at desc)`, `(region, last_at desc)`, unique `reference` (NFR-034: within 3 s over 90 days). Retention:
   `maintenance.nightly` deletes groups and references older than 90 days (P).
5. **Read:** API-185 (`errors.view`) with the filters of RULE-125; account names are shown only when the directory holds them (CR-020
   Q-1), otherwise the account id; times converted in the browser to the viewer's zone. Opening the Logs page is not audited per view
   (it holds no account data beyond ids) (P); a filtered view of one account is audited as `errors.view` with the account id (P).
6. **Spike alert (FR-136, later):** `platform.error_alert_setting` (on/off, threshold, window; default 50 in 5 minutes) and a check in
   `error.ship`; one e-mail per threshold crossing to the platform owner.
7. **Proof (NFR-034):** a marker test seeds content with marker strings, triggers failures on every route class and job kind, and asserts
   no marker reaches `ops.error_event`, `platform.error_log`, the shipped batch or Sentry; a timing test checks "within 1 minute".

## Consequences

- Positive: the owner sees errors of both regions in one place; content cannot get in because there is no column for it; the user's
  reference finds the entry.
- Negative / trade-offs: the action and code catalogues must be kept complete (a test fails on an unknown value in development).
- Follow-ups: C3 builds it; ADR-013's structured logs and Sentry keep their own redaction rules.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): one EU database

With EU only (ADR-037) the events and the groups live in the same database. Step 3 "Ship" becomes **`error.group`** (system step,
every 15 s): it reads ungrouped `ops.error_event` rows (batch ≤ 500), upserts the `platform.error_log` groups and
`platform.error_reference`, and marks the events grouped (`shipped_at` keeps its name; events deleted after 7 days). There is no
API-195 call and no `region` value other than `eu`. The Logs page (API-185) and the alert (API-186) are served on the admin host
(ADR-038). Everything else in this ADR stays.
