# ADR-039 — Sign-up with e-mail and password only; Google and Microsoft sign-in deferred

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3, 2026-12-18); accepted when CR-020 is merged. CR-020 revision 3d: staff identities are separate (amendment at the end). **Supersedes [ADR-026](ADR-026-sign-up-and-social-sign-in.md)** for Wave C: its e-mail sign-up (§1) is kept here without the region field; its Google / Microsoft part (§2) is **deferred, not in Wave C** (owner decision 1 of 2026-12-18, reversing CR-019 Q-7 and Q-13) |
| Date | 2026-12-18 |
| Deciders | The owner (decisions 1, 5 and 7 of 2026-12-18), solution-architect |
| Related | RULE-101, RULE-103 (deferred), RULE-089, RULE-090, RULE-095, RULE-097, RULE-104, RULE-120; FR-119, FR-120 (deferred part), FR-144; NFR-028, NFR-037; EC-170..EC-174, EC-177..EC-181 (deferred); SEC-054, SEC-055, SEC-061, SEC-062, SEC-064; ADR-004, ADR-011, ADR-037, ADR-038, ADR-040 |

## Context

The owner dropped Google and Microsoft sign-in at launch: every login has an e-mail and a password, and every sign-in needs a code
(CR-017). There is no region choice (ADR-037). A new account can do nothing until the platform owner activates it and it gets a trial
plan (ADR-040). The rest of ADR-026 §1 (e-mailed code before anything usable exists, same answer for existing e-mails, rate limit, bot
check, clean-up, no squatting) stays.

## Options considered

| Criterion (weight) | A. **Our own sign-up endpoints over the Supabase Admin API; Supabase public sign-up stays off** | B. Supabase's public e-mail sign-up | C. Keep ADR-026 with Google / Microsoft switched off by a flag |
|---|---|---|---|
| Fit to the owner's decisions (×3) | 5 | 3 | 3: dead code paths and a Supabase "allow sign-ups" switch that must be on |
| Fits ADR-004 as built (×3) | 5: today's owner set-up already creates users with the Admin API while sign-ups are off (checklist C-3) | 2: Supabase e-mails and sessions | 3 |
| Attack surface (×2) | 5: one way in | 3 | 2: OAuth callback, auto-linking, `xms_edov` (SEC-061, SEC-062) |
| **Weighted score** | **5.0** | 2.6 | 2.8 |

## Decision

We will use **Option A**. All endpoints are on the customer host (ADR-038 §1).

1. **API-130 `POST /auth/sign-up`** (public): e-mail, password (RULE-097 policy, RULE-098 live list), confirmation, account type,
   organization name (2..80, organizations only), language, accepted terms version, bot-check token. **No region** (always `eu`). Checks in
   order: rate limit **5 per IP hash per hour** (P) → `429`; bot check (P: Cloudflare Turnstile, verified server-side) →
   `422 BOT_CHECK_FAILED`; validation. Then, whatever the address:
   - **new address:** the Supabase user is created with the Admin API (`email_confirm: false`; the password is set at Supabase and never
     stored by the app); no `identity.login` yet; `identity.signup_pending` stores type, name, language, terms version, the Supabase user
     id, `expires_at = now() + 24 h`, IP hash; a 6-digit `sign_up` code is sent (RULE-090 rules);
   - **address with a login** (EC-170): nothing is created; the "Someone tried to sign up with your address" e-mail (at most once per hour
     per address, P);
   - **address with a Supabase user but no login** (an earlier unfinished sign-up, SEC-061): that user and its pending row are deleted
     first and the sign-up starts again, so a pending row never blocks the real owner of the address and no password chosen before the
     address was proved survives;
   - the answer is the same `202` with a `signupToken` (a decoy for an existing address) after a constant minimum time.
2. **API-131 `POST /auth/sign-up/verify`** (public): `signupToken` + code; wrong, expired or decoy → `401 MFA_CODE_INVALID`. Success, in
   **one database transaction** (ADR-037 §5): Supabase `email_confirm: true` (Admin API, before the transaction; undone by the clean-up if
   the transaction fails); `identity.login` (`active`), `identity.terms_acceptance`; the account (`region = 'eu'`, `state = 'read_only'`,
   **no subscription**, ADR-040), the owner membership, the member profile, default settings and catalogue agent rows. A customer session is
   created on the customer host (this counts as the first sign-in: password + e-mailed code). The account shows "Waiting for activation by
   the platform team".
3. `maintenance.hourly` deletes pending rows older than 24 hours and their Supabase users, and Supabase users older than 24 hours with
   neither a login nor a live pending row (never a user with a live pending row).
4. **Supabase settings stay as today** (checklist C-3): "Allow new users to sign up" **off** (only the Admin API creates users), the Send
   Email Hook refuses Supabase's own e-mails (C-15), anonymous sign-ins off, the Data API off (C-1). The C-17 Google / Microsoft checklist
   row of ADR-026 is **not written** in Wave C.
5. **Login record:** `identity.login` keeps `password_set` (always true in Wave C); `identity.login_method` is **not built** (one method).
   Removing a sign-in method (API-143) and the last-method rule (`LAST_SIGN_IN_METHOD`) are not needed.

### Deferred, not in Wave C (a later CR can bring them back)

ADR-026 §2 (Google and Microsoft through server-side PKCE, the callback decision table, linking confirmation), API-132, API-133, API-134,
API-141, API-142, API-143, `identity.login_method`, the OAuth state rows for providers, redirect reasons `PROVIDER_UNAVAILABLE`,
`PROVIDER_EMAIL_NOT_VERIFIED`, `LINK_CONFIRMATION_REQUIRED`, error code `LAST_SIGN_IN_METHOD`, checklist row C-17, RULE-103, the
Google / Microsoft part of RULE-101 and FR-120, EC-177..EC-181, risks R-27 and R-38. If a later CR re-introduces them, the security fixes
recorded for them (SEC-061 b, SEC-062) and the staff rule of ADR-038 (staff sign in on the admin host with password + authenticator app code only, revision 3b) apply.

## Consequences

- Positive: one sign-in method with a code every time, for customers and staff; SEC-054 and SEC-055 lose their cause (no sign-in without a
  code exists); no OAuth callback, auto-linking or Microsoft claim problems; the Supabase settings stay as built.
- Negative / trade-offs: customers who prefer Google or Microsoft must use a password; no "passwordless" logins (so SEC-064's question
  about re-authentication without a password disappears).
- Follow-ups: C2 builds API-130 and API-131 (with the SEC-061 a / c clean-up tests); verify in C2 with current docs that the Turnstile
  server check and CSP origins are as assumed.

## Amendment (CR-020 revision 3b, 2026-12-18, proposed): staff sign-in

Status unchanged (**Proposed**). Owner decision D-R2 (SEC-086): on the admin host, staff sign in and re-authenticate with the password and
the **authenticator app code only**; the e-mailed code is used there only once, to confirm a staff member's first set-up from the one-time
set-up link ([ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md) §3a, RULE-134). Sign-up and sign-in on the customer host are
unchanged (password, then the e-mailed code or, when the person turned it on, the app code).

## Amendment (CR-020 revision 3d, 2026-12-18, proposed): staff identities are separate from sign-up

Status unchanged (**Proposed**). Owner decision of 2026-12-18 22:44 UTC ([ADR-042](ADR-042-separate-staff-identities.md), RULE-137): staff
and customer accounts are separate identities. Sign-up (API-130, API-131) checks and creates only **customer** logins (`identity.login`,
Supabase Auth); an e-mail that is also a staff identity can sign up as a customer, and the sign-up never reads, creates or changes a staff
identity (EC-248). The staff set-up link (ADR-038 §3a) never creates a customer login or Supabase user. The "one login per e-mail" check
(RULE-100) is among customer logins only. Where the text above says "for customers and staff" about the one sign-in method, staff use the
same method (password, then a code) with their **own** staff password and staff app on the admin host.
