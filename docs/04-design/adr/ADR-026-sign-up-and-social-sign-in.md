# ADR-026 — Sign-up, Google and Microsoft sign-in, and sign-up protection

| Field | Value |
|---|---|
| Status | **Superseded by [ADR-039](ADR-039-sign-up-email-and-password-only.md)** (CR-020 revision 3, 2026-12-18): owner decision 1 of 2026-12-18 reverses CR-019 Q-7 and Q-13: Google and Microsoft sign-in is **deferred, not in Wave C**. §1 (e-mail sign-up) continues in ADR-039 without the region field; §2 is kept for a later CR, with the security fixes SEC-061 and SEC-062 already in it. Was: **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-7; RULE-101, RULE-103, RULE-089, RULE-090, RULE-095, RULE-097, RULE-104, RULE-120; FR-119, FR-120, FR-144; NFR-028, NFR-037; EC-170..EC-174, EC-177..EC-181; Q-7, Q-13; ADR-004 (amended), ADR-011, ADR-024, ADR-025 |

## Context

CR-019: anyone may sign up for free with e-mail + password or with Google or Microsoft; the person picks account type (and an
organization name), region and language and accepts the terms; an e-mail sign-up is confirmed with a 6-digit e-mailed code (RULE-090
rules) and **nothing usable exists before that**; an unconfirmed sign-up disappears after 24 hours; the answer is identical whether or
not the address has a login (existing users get a "someone tried to sign up" e-mail); 5 sign-ups per network address per hour and a
bot check; Google/Microsoft only with a **verified** e-mail, linked to an existing password login only after one password + code
sign-in and a confirmation in Settings → Security; tied to the provider's permanent identifier; **no extra code after Google or
Microsoft** (Q-13, risk R-38 accepted). New accounts are read-only until activated (RULE-120).

Facts checked (Context7, `/websites/supabase`, 2026-12-17):

- **Supabase Auth automatically links** a new OAuth identity to an existing user with **the same e-mail**; to prevent pre-account
  takeover it removes other **unconfirmed** identities of that user when it links. Manual linking (`linkIdentity`) is a beta option that
  needs "Enable Manual Linking" and a signed-in user.
- **Microsoft (Azure) provider:** default tenant `common` (any Microsoft account); Supabase recommends adding the optional claims
  `xms_edov` and `email` to the Entra app manifest so it can tell with certainty whether the e-mail is verified.
- ADR-004 (as amended): sign-ups are disabled in Supabase; our server creates users with the Admin API; the "Send Email Hook" refuses
  Supabase's own e-mails (C-15); the app never uses provider tokens for data.

## Options considered

| Criterion (weight) | A. **Our own sign-up and OAuth endpoints over Supabase Auth (server-side PKCE)** | B. Supabase's public sign-up and OAuth flows in the browser | C. A separate identity provider (Auth0, Entra External ID) |
|---|---|---|---|
| Fit to RULE-101 / RULE-103 (×3) | 5: we decide when a login becomes usable, refuse unconfirmed links and need no extra code after the provider | 2: Supabase's automatic linking would sign a Google user into a password login (EC-178 broken); sign-up e-mails are Supabase's | 4 |
| Fits ADR-004 as built (×3) | 5: same pattern (our endpoints, our session, provider session signed out) | 2 | 2: a second identity system |
| Cost (×2) | 5: included | 5 | 2 |
| Effort (×2) | 3 | 4 | 2 |
| **Weighted score** | **4.6** | 3.0 | 2.6 |

## Decision

We will use **Option A**. All endpoints are on the global host `app.<domain>` (ADR-024).

### 1. E-mail sign-up (API-130, API-131)

1. **API-130 `POST /auth/sign-up`** (public): e-mail, password (RULE-097 policy, RULE-098 live list), confirm, account type,
   organization name (2..80), region (`eu` | `sa`; `sa` refused with `409 REGION_NOT_AVAILABLE` until opened, ADR-024 §6), language,
   accepted terms version, bot-check token. Checks in order: rate limit **5 per IP hash per hour** (P) → `429`; bot check (P:
   **Cloudflare Turnstile**, verified server-side; provider and CSP origins confirmed with current docs in C2) → `422 BOT_CHECK_FAILED`;
   validation. Then, whatever the address:
   - **new address:** the Supabase user is created with the Admin API (`email_confirm: false`, the password set at Supabase, never
     stored by the app); `identity.login` is **not** created yet; `identity.signup_pending` stores the choices (type, name, region,
     language, terms version), the Supabase user id, `expires_at = now() + 24 h`, IP hash; a 6-digit `sign_up` code is sent
     (`ops.auth_email_code`, purpose `sign_up`, the RULE-090 rules: 10 minutes, newest only, 60 s between codes, 5 per hour);
   - **address with a login** (EC-170): nothing is created; the "Someone tried to sign up with your address" e-mail is sent (at most
     once per hour per address, P);
   - the answer is the same `202` with a `signupToken` (opaque, random, bound to the pending row when one exists; a decoy otherwise),
     and the response time does not depend on the address (constant minimum time, as API-125).
2. **API-131 `POST /auth/sign-up/verify`** (public): `signupToken` + code. Wrong, expired or decoy → `401 MFA_CODE_INVALID` (same
   answer). Success, in order: Supabase `email_confirm: true` (Admin API); global transaction creates `identity.login` (state `active`,
   `password_set = true`), `login_method` `password`, and reserves the account (ADR-024 §4 saga: directory + index rows `creating`);
   `account.create` to the region (account `read_only`, owner membership, `app_user`, default settings, catalogue agents, limits);
   index `ready`; global session created (this sign-up counts as the first sign-in: password + e-mailed code); hand-off to the region.
   The terms version and time are stored on the login (`identity.terms_acceptance`).
3. `maintenance.hourly` deletes pending rows older than 24 hours **and their Supabase users** (Admin API; only users without an
   `identity.login`).
4. **No squatting on an address, no password left behind (SEC-061).** A pending sign-up proves nothing about the address, and with
   Google and Microsoft enabled a Supabase user can also appear without our callback (see §2.5). So: (a) API-130 for an address that has
   a Supabase user but **no** `identity.login` deletes that user and any pending row first and starts again (same answer, rate limits
   still apply); (b) when a Google or Microsoft sign-up completes (API-134) on a Supabase user that came from a pending e-mail sign-up,
   that pending row is deleted and the Supabase password is replaced by a random one that nobody knows (`password_set = false`), so no
   password chosen before the address was proved survives; (c) the hourly clean-up also deletes Supabase users that have neither a login
   nor a live pending row and are older than 24 hours, and never touches a user with a live pending row.

### 2. Google and Microsoft (API-132, API-133, API-134)

1. **API-132 `GET /auth/oauth/{provider}/start`** (`google` | `microsoft`; `intent` = `sign_in` | `sign_up` | `link`): server-side PKCE
   as for OpenRouter (`ops.oauth_pkce_state`, 10 minutes, bound to the browser by a `__Host-` state cookie); redirects to Supabase's
   authorize URL for the provider. For `link` a signed-in global session and a fresh re-authentication (API-007) are required.
2. **API-133 `GET /auth/oauth/{provider}/callback`**: exchanges the code with the verifier (server-side), reads the Supabase user and the
   provider identity, then **signs the provider session out at once** (as for the password today). Decision table:

| Situation | Result |
|---|---|
| Provider error, cancel or time-out (EC-181) | Back to sign-in: "Sign-in with Google is not available right now. Try again or use your e-mail." Nothing created |
| No e-mail, or the e-mail is not verified by the provider (EC-177). **Verified means a positive signal, checked by the app itself (SEC-062):** Google `email_verified = true`; Microsoft only when the identity data says the e-mail is verified **and** the token carried `xms_edov` (with tenant `common` any Entra tenant admin can put any address in `email`); a missing signal counts as **not verified**. C2 records the claims seen for a personal and a work Microsoft account | Refused, nothing kept: the app deletes the Supabase identity it just got (or the user, if it was created by this callback); `PROVIDER_EMAIL_NOT_VERIFIED` |
| `(provider, subject)` is a **confirmed** `login_method` | **Signed in, no code** (Q-13): global session; lockout and e-mailed code do not apply; the login must be `active` (`403 LOGIN_DEACTIVATED` otherwise); `login_activity` `sign_in` with `method: google|microsoft` |
| The e-mail belongs to an existing login and this identity is **not confirmed** (EC-178) | **Not signed in.** Supabase may already have linked the identity (automatic linking); the app records `login_method` with `confirmed_at = null` and shows "This e-mail already has a login. Sign in with your password and code, then confirm Google in Settings → Security." The unconfirmed method is ignored by every sign-in until confirmed; it is removed after 7 days if not confirmed (P) |
| New e-mail, `intent = sign_up` or `sign_in` | `identity.signup_pending` with the Supabase user id and provider identity (30 minutes); the browser goes to the "complete sign-up" page (type, name, region, language, terms) |
| `intent = link` from Settings | The identity becomes a `login_method` with `confirmed_at = now()` only if the Supabase user equals the signed-in login (otherwise `409 CONFLICT`, identity removed) |

3. **API-134 `POST /auth/sign-up/complete`**: `signupToken` from the callback + the choices; creates the login (`password_set = false`),
   the confirmed method and the account as in §1.2; signs in with no code.
4. **Linking confirmation (API-141, API-142, API-143):** Settings → Security lists the methods; a pending (unconfirmed) method shows
   "Confirm"; confirming needs a fresh re-authentication (password + code) and sets `confirmed_at`; removing a method is allowed while
   at least one other method remains (a login with only Google keeps Google; "Forgot password" can add a password, EC-180).
5. The login is tied to `(provider, subject)`, **not** to the provider's e-mail: a later e-mail change at Google or Microsoft changes
   nothing (EC-179). Supabase settings: Google and Azure providers enabled; Azure tenant `common`; optional claims `xms_edov` and `email`
   in the Entra manifest (Supabase docs); redirect URLs only the global host. These join the phase 09 checklist (C-17, new).
   **Sign-up switches (SEC-061):** Supabase's "Allow new users to sign up" refuses **every** new user, OAuth included (Supabase docs,
   general configuration), so today's checklist C-3 ("sign-ups off") would break Google / Microsoft sign-up. C-17 therefore sets: "Allow
   new users to sign up" **on**, e-mail sign-up **off** (`auth.email.enable_signup = false`, so Supabase's public e-mail sign-up stays
   closed and only our Admin API creates e-mail users), "Confirm email" on, anonymous sign-ins off, manual linking off, and the Data API
   off (C-1). C2 verifies with current docs that the Admin API still creates users with e-mail sign-up off.

### 3. What stays from ADR-004

E-mail + password sign-in keeps **password + code every time** (RULE-089); the authenticator app stays optional for everyone
(RULE-104, Q-14); lockout, rate limits, idle timeout and the 12-hour maximum apply to every global session whatever the sign-in
method. A login that signed in with Google has the same session lifetime.

## Consequences

- Positive: one place decides when a login exists and how it signs in; automatic linking by Supabase cannot sign anyone into a password
  login; no extra step after Google or Microsoft as decided; abuse is limited (rate, bot check, read-only accounts).
- Negative / trade-offs: an account reached with Google or Microsoft is only as safe as that account (R-38, accepted by the owner); the
  provider may hold an unconfirmed identity on a user for up to 7 days (ignored by the app); a bot-check provider is a new processor (EU
  data: IP address; disclosed in the processor list).
- Follow-ups: C2 builds it; **verify in C2 with current docs:** the Turnstile server check and CSP origins; that the Admin API
  `createUser` with `email_confirm: false` sends no e-mail with the Send Email Hook set (as `generate_link`, ADR-004 §5); the exact field
  Supabase stores the Microsoft subject in; phase 07 reviews the callback decision table.
