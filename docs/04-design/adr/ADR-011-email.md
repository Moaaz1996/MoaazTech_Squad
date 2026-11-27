# ADR-011 — Email notifications: Resend, from an owner-controlled domain

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), see the amendment at the end |
| Deciders | The owner, solution-architect |
| Related | FR-042, FR-047, RULE-044, RULE-046, RULE-066, EC-055 |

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
