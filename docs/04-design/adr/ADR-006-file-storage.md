# ADR-006 — File storage: Cloudflare R2 (EU jurisdiction), direct browser upload via signed URLs

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-014, FR-035, FR-038, FR-039, FR-064, NFR-013, RULE-011, RULE-034, RULE-036, RULE-062, ADR-008 |

## Context
Documents up to 25 MB each, 10 per message (RULE-011), meeting audio up to 3 h (RULE-034), exports (RULE-063), 5 GB total
(NFR-013). Serverless functions accept small request bodies, so uploads must go straight to storage. Supabase Free storage
is 1 GB with a 50 MB per-file cap.

## Options considered
| Criterion (weight) | Cloudflare R2 | Supabase Storage (Free) | Vercel Blob |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 2 | 3 |
| Cost at launch / at scale (×2) | 5 | 3 | 3 |
| Time to market (×2) | 4 | 5 | 5 |
| Team skills / hiring (×2) | 4 | 5 | 5 |
| Security & compliance (×3) | 4 | 4 | 4 |
| Lock-in / portability (×1) | 5 | 3 | 3 |
| Ecosystem & maturity (×1) | 4 | 4 | 4 |
| **Weighted score** (max 70) | **62** | **51** | **54** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will use **Cloudflare R2** with separate private buckets per environment (`msq-prod`, `msq-staging`) and key prefixes
`documents/`, `doc-text/`, `meetings/`, `exports/`, `backups/` (backups in a separate bucket with its own key). Uploads use **presigned PUT URLs valid
10 minutes**, scoped to one object key and content length; downloads use presigned GET URLs valid 5 minutes. Objects are
encrypted at rest by R2; backups are additionally encrypted with `age` before upload (ADR-018). SHA-256 is computed in the
browser before upload so duplicates are reused without uploading twice (RULE-011, EC-023), and re-checked by the server
after upload. Lifecycle rules delete `exports/` after 7 days (RULE-063) and `backups/` after 30 days (RULE-062).

## Consequences
- Positive:
- 10 GB free and zero egress fees; S3 API is portable.
- Negative / trade-offs:
- One more vendor account and processor (listed in settings, NFR-007).
- Malware scanning is not provided; files are never executed or served inline (download with `Content-Disposition: attachment`).
- Follow-ups:
- Phase 05: CORS rules for the app origin only; R2 API token limited to the buckets.
