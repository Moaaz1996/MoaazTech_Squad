# ADR-042 — Staff identities separate from customer logins; a staff credential store in the `platform` schema

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3d, 2026-12-18); accepted when CR-020 is merged. Amends [ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md) §3, §3a, §4, [ADR-004](ADR-004-auth.md) (CR-020 revision 3c amendment), [ADR-027](ADR-027-platform-staff-and-audit.md) §1 and [ADR-039](ADR-039-sign-up-email-and-password-only.md) where they say a staff member signs in with their customer login |
| Date | 2026-12-18 |
| Deciders | The owner (decisions of 2026-12-18 22:44 UTC in chat: separate staff and customer identities; re-enabling the app always makes a new secret), solution-architect |
| Related | RULE-100, RULE-133, RULE-134, RULE-136, RULE-137 (new), RULE-066, RULE-090, RULE-094, RULE-097, RULE-098; FR-147, FR-148, FR-150, FR-151 (new); US-128, US-130, US-131, US-133..US-135; EC-236, EC-242, EC-248..EC-251; API-117, API-181..API-183, API-198..API-203, API-214..API-218, API-221..API-225; SEC-055, SEC-080, SEC-086; ADR-004, ADR-014, ADR-027, ADR-028, ADR-038 |

## Context

Owner decisions of 2026-12-18, 22:44 UTC (final):

1. **Staff and customer accounts are fully separate identities.** The same e-mail may exist as a customer login and as a staff login,
   but they are different accounts: separate password, separate authenticator app (TOTP secret), separate backup codes, separate
   sessions, separate password reset. Changing or resetting one never affects the other. This reverses the revision 3b design (the staff
   login was the customer login, one login per e-mail; the staff set-up replaced the customer password; API-117 refused a staff login's
   switch-off on the customer host).
2. **Re-enabling the authenticator app always creates a new secret**, for customers and staff: switching it off deletes the secret and the
   backup codes; switching it on again shows a new QR code and a new backup-code set; the old authenticator entry no longer works.

Constraint: **Supabase Auth keeps one user per e-mail per project.** `POST /admin/users` with an e-mail that already exists answers
`email_exists` ("A user with this email address has already been registered"; Context7 `/supabase/auth` `internal/api/admin.go`,
2026-12-18). The customer logins already live in our one Supabase project (ADR-004), so a staff credential for the same e-mail cannot be a
second Supabase user there.

Facts checked (Context7, 2026-12-18): every Supabase project is a dedicated server; a paid organization's US$10 monthly compute credit
covers **one** project on the default compute; each further project starts at about **US$10 a month** (Micro, billed hourly)
(`/websites/supabase` billing FAQ, compute); paid-plan projects are never paused, free-plan projects are paused after inactivity
(`free-project-pausing`). Node's built-in `crypto.argon2()` (Argon2id) exists only from **Node 24.7** (`/websites/nodejs_api`); the
project runs Node 22 (`package.json` `engines`, `.nvmrc`), which has the built-in `crypto.scrypt`.

## Options considered

| Criterion (weight) | A. Second Supabase project only for staff auth | B. **Staff credential store in our `platform` schema** | C. Staff as extra users in the same Supabase project with a synthetic e-mail | D. Hosted identity provider for staff |
|---|---|---|---|---|
| Owner decision 1: fully separate (×3) | 5 | 5 | 3: separate users, same `auth.users` table and the same GoTrue endpoints | 5 |
| Security (×3) | 4: GoTrue bcrypt and TOTP; but a second service-role key, JWT secret and settings checklist to keep right | 4: memory-hard hash with a keyring pepper, encrypted TOTP secret, replay guard; our own code must be reviewed (small, Node built-ins only, RFC test vectors) | 2: a customer-host bug or a direct GoTrue call could authenticate a staff user; Supabase's own e-mails go to a fake address | 4 |
| Monthly cost (×2) | 2: about US$10 production (one more Micro project); staging either another ~US$10 or a free project that pauses after a week | 5: US$0 | 5: US$0 | 1: per-user fees, another processor (DPA) |
| Operations (×2) | 2: second project to configure, back up, monitor and migrate; ids across projects without foreign keys | 4: a few tables and one module in the existing database, backed up with it | 3 | 2 |
| Build effort (×1) | 3: a second auth client and the minted-session TOTP calls twice | 3: password hash, TOTP (RFC 6238) and lockout in one module, reusing the keyring, e-mail code, rate-limit and password-policy helpers | 4 | 2 |
| **Weighted score** | 3.5 | **4.4** | 3.2 | 3.2 |

A free-plan Supabase project for staff is not an option for production: it pauses after a week without activity, and staff sign-in must
always work. A paid second project adds about US$10 a month and a second set of auth settings, secrets and backups for a handful of
staff. Option C was rejected because staff and customer users would share one auth table and one set of GoTrue endpoints, which is
exactly what the owner asked to separate. Option D adds cost, lock-in and a new data processor.

## Decision

We will use **Option B**: a staff identity is a row of `platform.staff` with its **own id** (`staff_id`), its own e-mail and its own
credentials in the `platform` schema of the one EU database. It has **no link** to `identity.login`, `auth.users` or Supabase Auth.
Customer logins are unchanged (Supabase Auth, ADR-004). Only the admin host's auth module (`src/modules/staff-auth`, role `msq_global`)
reads or writes the credential tables; no grant to `msq_app`, `msq_staff` or the Data API.

### 1. Identity

- `platform.staff`: `id uuid` PK (new; replaces the `user_id` key of revision 3), `email_norm` unique among staff (the same address may
  also exist in `identity.login`; the two are never compared or joined), `role`, `permissions`, `app_enrolled_at`, `state`
  (`active`, `removed`), `created_at`.
- Every Wave C staff reference uses `staff_id`: `staff_session.staff_id`, `staff_invitation.staff_id`, `staff_audit.actor_staff_id` /
  `target_staff_id`, `knowledge_grant.staff_id`, `catalogue_agent_version.author_staff_id` / `decided_by`. The environment variable
  `PLATFORM_OWNER_USER_ID` becomes **`PLATFORM_OWNER_STAFF_ID`** (the platform owner's staff id; same checks as before, ADR-027 §1,
  ADR-028). Admin paths take `{staffId}` (API-182, API-183, API-218).
- The platform owner is two identities: his customer login (account 1, RULE-128) and his staff identity. Neither can act as the other.

### 2. Password (staff only)

- **Argon2id** with Node's built-in `crypto.argon2` (no npm dependency): memory **64 MiB** (`memory: 65536` KiB), **3 passes**,
  parallelism **1**, 16-byte random salt, 32-byte tag (above the OWASP minimum of 19 MiB / 2 passes; RFC 9106's second recommended
  setting uses 64 MiB, 3 passes). Measured in C3 on Vercel: if one hash takes longer than 500 ms the passes drop to 2 (P).
- **Pepper:** the Argon2 `secret` input is a 32-byte key derived from the existing keyring with HKDF-SHA-256 (purpose label
  `staff_password`, the KEK version stored as `pepper_version`); no new secret. A copy of the database without the keyring cannot be
  tested offline. A sign-in whose hash uses an old KEK version or older parameters is re-hashed with the current ones after it succeeds.
- **Runtime:** C3 moves the functions to **Node 24 LTS** (`engines`, `.nvmrc`, Vercel project setting, CI). Node 22 is in maintenance
  until April 2027 anyway. If the move must wait, the same module uses the built-in **scrypt** with N = 2^17, r = 8, p = 1 (128 MiB,
  OWASP) and the same pepper; the stored string names its algorithm and parameters (`$argon2id$v=19$m=65536,t=3,p=1$…` or
  `$scrypt$ln=17,r=8,p=1$…`), so the next sign-in after the move re-hashes to Argon2id.
- Password rules: the same RULE-097 / RULE-098 checks as customers (`src/lib/password-policy.ts` and the leaked-password check of
  `src/modules/auth`, SEC-039), `same_as_current` compared against the staff hash only. Passwords are compared only through the hash
  function; nothing is logged (RULE-094).

### 3. Authenticator app (TOTP) and backup codes (staff only)

- **RFC 6238:** HMAC-SHA-1, 6 digits, 30-second step, accepted window ±1 step; a **new 160-bit random secret** for every enrolment
  (`crypto.randomBytes`), shown once as an `otpauth://totp/` URI and QR code (`qrcode` is already a dependency) with the issuer
  "<product> Admin" and the staff e-mail as label, so the authenticator shows a separate entry from the customer one of the same e-mail.
  Implemented with Node's `crypto.createHmac`; unit tests use the RFC 6238 Appendix B vectors.
- **Storage:** `platform.staff_totp_factor` (`id`, `staff_id`, `ciphertext`, `iv`, `wrapped_dek`, `kek_version`, `verified_at`,
  `last_used_step`, `created_at`); the secret is sealed with the existing envelope encryption (ADR-014, `src/lib/crypto/envelope.ts`) with
  associated data `staff_totp:<staff_id>:<factor_id>`, so a ciphertext cannot be moved to another row. At most one verified factor and one
  unverified factor per staff member; an unverified factor is deleted after 10 minutes or at the next start.
- **Replay protection:** a code is accepted only for a time step **greater than `last_used_step`**, recorded by
  `update … set last_used_step = $step where id = $1 and (last_used_step is null or last_used_step < $step)`; of two parallel requests
  with the same code only one wins, and a code that was already used (also within its 90-second window) is refused as
  `401 MFA_CODE_INVALID`. Codes are compared in constant time.
- **Backup codes** follow the shared rules of the ADR-004 revision 3c amendment (10 codes, Crockford base-32, HMAC-SHA-256 with a
  keyring-derived key, single use by a conditional update, a new set replaces the old one in one transaction) in a **separate table**
  `platform.staff_backup_code` (`staff_id`, `set_id`, `code_hash`, `created_at`, `used_at`) with its own purpose label
  `staff_backup_code`, so a customer code can never match a staff hash and the reverse. `identity.mfa_backup_code` stays for customer
  logins only.
- **New secret every time (owner decision 2):** API-216 always creates a new factor with a new secret; nothing confirms an existing app
  without a QR code any more. API-218 (reset) and the last-resort runbook delete every factor row (the ciphertext is gone) and every
  backup code; the next enrolment is a new secret and a new code set. An app replacement (API-216, API-217 with a re-authentication)
  deletes the old factor when the new one is confirmed. A staff member cannot switch the app off (it is required, RULE-134).

### 4. Sign-in, lockout and timing (API-198, API-199, API-201)

- API-198 looks up `platform.staff` by the normalised e-mail and checks the password against `platform.staff_credential`. Nothing on the
  admin host ever reads `identity.login` or calls Supabase Auth. An unknown e-mail, a removed staff member and a wrong password get the
  same `401 INVALID_CREDENTIALS`; for an unknown e-mail the server still runs one Argon2id hash with a fixed dummy salt, and every answer is
  sent after the same constant minimum time (SEC-080). A customer login with the same e-mail and its password mean nothing here.
- **Lockout (RULE-066 numbers, separate counter):** `platform.staff_lockout` keyed by a keyed hash of the normalised e-mail (not by
  staff id), so an unknown e-mail locks exactly like a known one and the `423 AUTH_LOCKED` answer reveals nothing: 5 failed passwords or
  codes in 15 minutes lock that e-mail on the admin host for 15 minutes. The customer lockout (`ops.auth_lockout`) is a different counter:
  failures on one host never lock the other. The lockout e-mail is sent only to an existing staff address. Per-IP rate limits as listed
  per endpoint.
- API-199 and API-201 verify the app code against the staff factor (§3) or a staff backup code. A staff member whose app is not enrolled
  still gets `403 AUTHENTICATOR_APP_REQUIRED` after a correct password (EC-241; accepted in security-review §14.3).

### 5. Set-up, password change and reset

- **Set-up (API-214, API-215):** unchanged flow (one-time link, new password + confirm, e-mailed code for the first set-up only,
  enrolment-only session), but API-215 writes **only** `platform.staff_credential`. It never creates a Supabase user, never touches a
  customer login with the same e-mail, never ends a customer session and never sends the customer "password changed" alert. The
  RULE-099 "save result unknown" path of revision 3b is not needed (one database transaction, no identity-provider call): API-215 answers
  `201` or an error, never `202`.
- **Change password (API-223, new, P):** normal staff session, fresh staff re-authentication (`X-Reauth-Token` from API-201), new
  password + confirm (RULE-097 / RULE-098). Every other staff session of that staff member ends; the current one continues; staff audit
  `staff.password_changed`; alert e-mail. The customer login of the same e-mail is not touched.
- **Forgotten password (API-224, API-225, new, P):** the admin host's own reset. API-224 takes an e-mail and always answers the same `202`;
  only for an active staff member with an enrolled app it e-mails a one-time `staff_reset` code (RULE-090 limits, 15 minutes). API-225 takes
  the reset challenge, the e-mailed code, **the authenticator app code or a staff backup code**, and the new password + confirm. So the
  mailbox alone is never enough (D-R2): a reset needs the mailbox **and** the app or a backup code. On success every staff session of that
  staff member ends, staff audit `staff.password_reset`, alert e-mail; no session is started (the person signs in normally). A staff
  member who lost both the app and every backup code asks the platform owner for API-218 (new password and new app through a `reenrol`
  link); the platform owner himself uses the last-resort runbook (ADR-038 §3a).
- The customer password change and reset (API-122..API-128) change only the customer login and end only customer sessions; the staff
  reset changes only the staff credential and ends only staff sessions (EC-249).

### 6. What changes elsewhere

- The customer host never asks whether a login is staff: API-117 no longer refuses a switch-off for "staff logins" (EC-242 changed),
  API-220 no longer refuses them, and a backup code used on the customer host never writes a staff audit entry.
- Deactivating, deleting or changing a customer login (API-104, API-179, account deletion) never touches a staff identity, and removing a
  staff member (API-183) never touches a customer login. The ADR-027 rule "the login of a person with an active staff row can be changed
  only by the platform owner" is no longer needed.
- Staff security events go only to the staff audit log (`staff.sign_in`, `staff.setup_done`, `staff.backup_code_used`, ...), never to
  `identity.login_activity`.
- Sign-up (API-130) checks only `identity.login`: an e-mail that is a staff identity can still sign up as a customer, and the reverse
  (EC-248).

## Cost

**US$0 a month** in production and staging: no new project, service or dependency; a few small tables in the existing database (included
in the Supabase Pro disk). The rejected Option A would have added about US$10 a month in production (one more Micro project) plus either
about US$10 in staging or a staging project that pauses after a week, and a second set of auth settings to maintain.

## Consequences

- Positive: the owner's separation is real: no shared password, secret, code, counter or session, and no Supabase call on the admin
  host, so a customer-side Supabase Auth problem or misconfiguration cannot open the admin portal; no extra cost; the staff module reuses
  the keyring, envelope encryption, HMAC, e-mail code, rate-limit and password-policy helpers that are already reviewed (CR-007, CR-017,
  CR-018).
- Negative / trade-offs: we own a small password-hash and TOTP implementation for staff, which the phase 07 review of slice C3 must
  check (security-review §14.6 note); two TOTP implementations exist (Supabase for customers, ours for staff); a person who is both
  staff and customer keeps two passwords, two authenticator entries and two backup-code sets; the platform owner's identity is created by
  the migration without a password and gets a set-up link (ADR-036 M5).
- Follow-ups: C3 builds `src/modules/staff-auth` (hash, TOTP, lockout, set-up, change, reset, backup codes), moves the runtime to Node 24
  LTS (or uses the scrypt fallback), adds tests with the RFC 6238 and RFC 9106 vectors, a timing test for API-198 and a test that no
  admin-host request reaches Supabase Auth; phase 07 reviews it against ASVS level 2 chapters 2 (authentication) and 3 (sessions).
