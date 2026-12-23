# Staging smoke test: how to run it

A short, **read-only** check of the deployed staging site, signed in as **your own staging account** (RULE-065: only one account exists). It is run **by hand only**, never on a schedule and never on a pull request.

**Status: built but NOT yet run against staging** (it was written in an environment that cannot reach staging). The first run is the real test of the test.

## Mode (owner decision 2026-12-11): health-only is the default
The workflow has a tick box **health_only**, ticked by default. In this mode it only calls `/api/v1/health` on staging and needs **no secrets**. Signed-in pages are checked **by hand by the owner in UAT**. The signed-in mode below stays available: untick `health_only` once the three secrets exist.

## What it does (signed-in mode; health-only runs step 1 only)
1. Calls `/api/v1/health` (must be `200`, database `ok`). If this fails, it stops before signing in.
2. Signs in **once** with your e-mail, password and the 6-digit code. If anything fails, it stops at once and does not try again, because 5 failed sign-ins in 15 minutes lock the account for 15 minutes (FR-063).
3. Opens 13 pages (home, agents, chat, coordinator, knowledge, notifications, meetings, daily report, tracking, usage, trash, settings, AI connections) in the Arabic UI and checks for each: the page loads, you are still signed in, the page is right-to-left, its main heading is shown, there is no error banner, and there are no browser console errors.
4. It never creates, edits, deletes or sends anything. After sign-in, any request that is not a read is blocked and fails the run. It does not sign out (the session ends by itself).

The code generator waits for the next 30-second step when fewer than 8 seconds are left, so a code is never rejected for expiring in flight. Signing in itself creates a normal session on staging; that is the only change.

## Secrets for signed-in mode only (once; not needed for health-only)
GitHub repository -> **Settings -> Secrets and variables -> Actions -> Secrets -> New repository secret**:

| Secret name | Value |
|---|---|
| `STAGING_SMOKE_EMAIL` | The e-mail you sign in with on staging |
| `STAGING_SMOKE_PASSWORD` | Your staging password |
| `STAGING_SMOKE_TOTP_SECRET` | The authenticator **seed** (the long text, also called the setup key) behind your 6-digit codes |

The existing repository **variable** `SMOKE_URL_STAGING` is reused for the address (either the bare site address or the health URL works). If it is empty, `https://moaaztech-squad-staging.vercel.app` is used.

Enter the values only in the GitHub form. **Never paste them in chat.** They are not in the repository, are masked in the log, and are only read by this workflow. No trace, video, screenshot or report is produced or uploaded, so no artifact exists that could hold them or your data.

### The authenticator seed
The seed is shown **only once**, when the authenticator is first set up (as text next to the QR code). Please check whether your password manager or your notes kept it (for example in the entry for the account, as an "authenticator key" or "one-time password" field). **Do not send it to me.**
- If it was kept: store it as `STAGING_SMOKE_TOTP_SECRET`.
- If not, it cannot be read back from the app. The options are (a) skip the sign-in part and keep only the health check (tell me and I will change it), or (b) decide with me how to re-enrol the authenticator on staging, which is a change to your account and needs your explicit approval. Do not use a recovery code for this: it is single-use and would be spent.

## How to run it
GitHub -> **Actions -> Staging smoke -> Run workflow** (branch `main`). It takes a few minutes. Green means every check passed. Red means read the failed step: the message names the page and the check. Do not run it repeatedly after a sign-in failure; first fix the cause (wrong secret, missing seed).

Locally (needs the three variables in your shell, never in a file in the repo): `npx playwright test -c playwright.staging.config.ts`.

## Where the code is
- `tests/staging-smoke/staging-smoke.spec.ts` (test IDs: US-001 / TC-001 sign-in, API-001 / US-031 health)
- `playwright.staging.config.ts` (no retries, stop at the first failure, no trace, video or screenshot)
- `.github/workflows/staging-smoke.yml` (`workflow_dispatch` only, `contents: read`, 10-minute limit, one run at a time)
- The one-time-code generator is the existing `tests/support/totp.ts` (Node `crypto`, no new dependency).

## Account isolation check of the database pooler (W-C1b)
Tick **pooler_isolation** in the same Run workflow form: only this check runs (`scripts/check-pooler-isolation.ts`). It opens interleaved
transactions through the staging pooler as `msq_app` (the real account, random strangers, and no context) and fails if any of them sees
another context or its rows. It writes nothing and prints counts only.

| Secret name | Value |
|---|---|
| `STAGING_APP_DATABASE_URL` | The same string as `DATABASE_URL` in Vercel staging (`msq_app` only, **never** the `msq_system` one) |
| `STAGING_ISOLATION_ACCOUNT` | `<user id>:<account id>` of an active member with at least one conversation |

Both can be deleted from GitHub after the run. Repeat the check when the pooler or the role setup changes, and before production.
