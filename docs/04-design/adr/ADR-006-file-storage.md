# ADR-006 — File storage: Cloudflare R2 (EU jurisdiction), direct browser upload via signed URLs

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-007 (2026-11-28), see the amendments at the end |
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

## Amendment (CR-005, 2026-11-27): Presigned GETs for exports, listing by prefix, chunk upload type

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **Exports** (DEV-94): the download link (API-103) is a presigned GET valid until the export expires (7 days after it was
  ready), not 5 minutes; the file goes from R2 to the browser. Expired export files are deleted by the nightly job.
- **Delete everything** (DEV-96): the storage port also **lists keys by prefix** (S3 ListObjectsV2) to delete every object of
  the account. The R2 API token therefore needs **read, write and list** permission on the bucket (follow-up TD-021, phase 09).
- **Meeting chunks** (DEV-56) are signed as `application/octet-stream`; the container type is read from the bytes.
- Uploaded meeting files are deleted once they are split into chunks (DEV-55).

Approval: accepted by the owner with slices 6 and 9 (PRs #16 and #19).

## Amendment (CR-007, 2026-11-28): Export download links valid 15 minutes

Status stays **Accepted**. Owner decision D-3 of the phase 07 security review (SEC-011, 2026-11-28): a presigned export link
(API-103) is valid **15 minutes**, or until the export expires if that is sooner, instead of until the export expires. A leaked
link (browser history, a forwarded URL) is then useless after 15 minutes. The export file itself is kept 7 days after it was
ready and deleted by the nightly job, as before; every API-103 call while it is ready signs a new link. The CR-005 point
"Exports (DEV-94)" above is replaced by this. Code: TD-060, phase 08.
