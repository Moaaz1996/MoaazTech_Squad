# ADR-011 — Email notifications: Resend, from an owner-controlled domain

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-017 (2026-12-15, proposed), see the amendments at the end |
| Deciders | The owner, solution-architect |
| Related | FR-042, FR-047, RULE-044, RULE-046, RULE-066, EC-055; CR-017: RULE-089, RULE-090, RULE-091, RULE-092, RULE-094, RULE-095, FR-114, FR-115, FR-116, NFR-025, EC-110, EC-116, EC-152, API-120..API-125, API-123 |

## Context
Email is used for notifications (reminders, reports, alerts), lockout alerts (RULE-066) and as a fallback channel
(RULE-044). Volume ≤ ~10 emails/day. Bounces must raise an in-app alert (RULE-046).

## Options considered
| Criterion (weight) | Resend | Brevo | Amazon SES |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 5 | 5 |
| Cost at launch / at scale (×2) | 5 | 5 | 5 |
| Time to market (×2) | 5 | 4 | 3 |
| Team skills / hiring (×2) | 5 | 4 | 3 |
| Security & compliance (×3) | 4 | 4 | 5 |
| Lock-in / portability (×1) | 4 | 4 | 3 |
| Ecosystem & maturity (×1) | 4 | 4 | 5 |
| **Weighted score** (max 70) | **65** | **61** | **60** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will use **Resend** (free: 100 emails/day). Emails go only to the owner's verified address (RULE-046). Bodies contain
a short text and a link to the app; **no document, KB or chat content** beyond the notification itself (daily report emails
contain the report, which the owner chose to receive by email). Bounce/complaint webhooks (Svix-signed) arrive at `API-101` and
create an in-app system alert. The `EmailAdapter` implements the channel interface (ADR-015), so swapping providers is a config change.

## Consequences
- Positive:
- Simple API, signed webhooks, generous free daily quota for one user.
- Negative / trade-offs:
- A custom domain is needed for good deliverability (SPF/DKIM/DMARC); ~US$10–15/year (TQ-4).
- Follow-ups:
- Phase 09: DNS records; verify EU sending region availability.

## Amendment (CR-005, 2026-11-27): E-mail content as built

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- Every e-mail, **including the daily report**, carries the title, a link into the app and a footer; the report itself is
  in the app (and on Telegram). This replaces "daily report emails contain the report" (DEV-51, DEV-68; **owner decision
  OQ-11 c, 2026-11-26**).
- `email.complained` is treated like a bounce (DEV-52). A delivery to an unverified address is shown as failed with
  `EMAIL_NOT_VERIFIED` (RULE-046, DEV-49). Resend is called through its REST API with the delivery id as Idempotency-Key.

Approval: owner decision OQ-11 (c) on 2026-11-26; DEV-49 and DEV-52 accepted with slice 5 (PR #15).

## Amendment (CR-017, 2026-12-15, proposed): sign-in and reset codes, security alerts and the Supabase Send Email Hook

Status stays **Accepted**. The provider and the adapter do not change. Additions (ADR-004 amendment CR-017; owner decisions of
2026-12-15):

1. **Security codes are sent at once, not queued.** The e-mailed codes of RULE-090 (sign-in, re-authentication, change password,
   password reset) are sent synchronously by the request that creates them (API-002, API-120, API-121, API-122, API-125) through
   the existing `EmailAdapter`, with a **10-second timeout**, **no automatic retry** (the owner presses "Send a new code") and the
   code row id as `Idempotency-Key`. If Resend refuses or times out, the request answers `503 EMAIL_CODE_NOT_SENT`, the code is not
   usable and the password alone never signs in (EC-110); for a reset the answer stays the same `202` and the failure is only logged
   (EC-152). These e-mails ignore the owner's notification choices (they are not notifications), hold the code, its purpose and its
   expiry, and never hold a link. **Codes never leak (RULE-094):** the e-mail to the account's verified address is the only place a
   code travels; the adapter never logs or reports the message body, and the delivery row stores the provider id only. Normal
   notifications keep the queued path with retries.
2. **Security alerts.** "Password changed" (RULE-092) and "Your password was reset" (RULE-095) are sent always, whatever the
   notification choices, through the queued path with retries. **Switching the authenticator app on or off sends no e-mail** (owner
   decision, RULE-091; activity entry only). The lockout alert keeps its e-mail and now links to Settings → Security (Q-20).
3. **Volume.** At most 5 codes per account per hour (RULE-090) plus the security alerts stay well inside the free daily quota recorded
   above (100 e-mails/day; not re-checked on 2026-12-15). "Forgot password" sends only to the account's own address, never to a typed
   unknown address, so it cannot be used to send mail to strangers. On staging Resend still sends from `onboarding@resend.dev` to the
   account owner's address only; production needs the owner's domain (phase 09, TQ-4) before the first production sign-in, because
   sign-in now depends on e-mail.
4. **Supabase Auth e-mails go through the app (C-15, C-16).** Supabase's Send Email Hook points to API-123
   (`/api/v1/webhooks/auth-email`, Standard Webhooks signature, secret in the environment). The app **refuses** every e-mail that
   would let someone in (magic link, sign-up, invite, recovery, e-mail change, re-authentication), so Supabase sends nothing; for
   Supabase's notification types (password changed, factor enrolled or removed) the app sends its own security alert through
   Resend. The app's own "Forgot password" never uses Supabase's recovery e-mail. Whether the hosted free plan offers the hook is not
   verified; the fallback is in ADR-004 (CR-017 amendment §7).

Bounce handling (API-101) is unchanged; a bounce of a code e-mail also raises the in-app alert, and EC-116 covers a mailbox that
keeps bouncing.

Approval: pending (owner, by merging CR-017; phase 07 re-review before the build is merged).
