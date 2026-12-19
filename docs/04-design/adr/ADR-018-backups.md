# ADR-018 — Backups: nightly encrypted pg_dump to R2 via GitHub Actions, 30-day retention

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-020 (2026-12-17, proposed), see the amendment at the end |
| Deciders | The owner, solution-architect |
| Related | NFR-014, RULE-062, RULE-063, ADR-003, ADR-006 |

## Context
RPO ≤ 24 h, RTO ≤ 24 h, encrypted backups that follow the deletion rule (NFR-014, RULE-062: purged within 30 days). Supabase
Free has no managed daily backups (to be confirmed at setup).

## Options considered
| Criterion (weight) | Nightly pg_dump via GitHub Actions → R2 | Supabase Pro managed backups | No backups |
|---|---|---|---|
| Fit to NFRs (×3) | 4 | 5 | 1 |
| Cost at launch / at scale (×2) | 5 | 1 | 5 |
| Time to market (×2) | 4 | 5 | 5 |
| Team skills / hiring (×2) | 4 | 5 | 5 |
| Security & compliance (×3) | 5 | 5 | 1 |
| Lock-in / portability (×1) | 5 | 3 | 5 |
| Ecosystem & maturity (×1) | 4 | 5 | 1 |
| **Weighted score** (max 70) | **62** | **60** | **42** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
A scheduled GitHub Actions workflow (added in phase 09, not now) runs `pg_dump` nightly at 02:17 Asia/Riyadh, encrypts the dump with `age` to the
owner's public key (private key kept offline by the owner), uploads to a separate R2 bucket `msq-backups` with a 30-day
lifecycle rule. R2 objects (documents, audio) are not duplicated; they are protected by R2 durability, and the database holds their checksums.
"Delete everything" relies on the 30-day expiry for backups (RULE-062 allows up to 30 days); the deletion record stores the purge-by date.
A restore drill is part of phase 09 (RTO measured).

## Consequences
- Positive:
- Meets NFR-014 at US$0; backups are unreadable without the owner's offline key.
- Negative / trade-offs:
- Self-managed; a failed backup must alert (workflow failure email from GitHub).
- Follow-ups:
- Phase 09: add `backup.yml` workflow and restore runbook; this phase changes no workflows.

## Note (CR-008, 2026-12-03): Backup destination when R2 is not used

Status stays **Accepted** for deployments that use R2. CR-008 adds Supabase Storage as an alternative file store
(ADR-006 amendment) because R2 needs a payment card. This ADR's destination (a separate R2 bucket with a 30-day lifecycle
rule) is then not available, and Supabase Storage has no lifecycle rules and a 1 GB Free-plan quota. The backup destination for
an environment without R2 is **open**: it is decided by the owner before the backup job is built in phase 09 (CR-008 §7).
Nightly backups are not running yet (phase 09), so nothing changes today.

## Amendment (CR-020, 2026-12-17, proposed): backups stay in their region

Status stays **Accepted**. Each regional cell is backed up to an encrypted destination **in the same region** (RULE-102, NFR-033); the
global plane's backup stays in the EU. A deleted account's data rolls off the backups within 30 days (RULE-121).
