# ADR-006 — File storage: Cloudflare R2 (EU jurisdiction), direct browser upload via signed URLs

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-007 (2026-11-28), CR-008 (2026-12-03), see the amendments at the end |
| Deciders | The owner, solution-architect |
| Related | FR-014, FR-035, FR-038, FR-039, FR-064, NFR-007, NFR-013, RULE-011, RULE-034, RULE-036, RULE-062, RULE-063, RULE-071, ADR-003, ADR-005, ADR-008, ADR-018 |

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

## Amendment (CR-008, 2026-12-03): Supabase Storage as an alternative provider

Status stays **Accepted**. **Owner decision 2026-12-03:** Cloudflare R2 needs a payment card to open, and the owner wants free
tiers without a card, so the app gets **Supabase Storage as an alternative to R2**, chosen per environment by a setting. R2 stays
supported and stays the documented choice where a card is acceptable. The decision text above and the earlier amendments are
kept; for a deployment that uses Supabase Storage, this amendment wins where they differ.

**Provider switch.** `STORAGE_PROVIDER` = `r2` | `supabase`. Both providers sit behind the same storage port
(`src/lib/storage`): presigned PUT for uploads, presigned GET for downloads and exports, list by prefix (delete everything,
DEV-96), delete, and the `modifiedBefore` filter of the deletion sweep (TD-047). Nothing above the port changes: object keys and
prefixes (`documents/`, `doc-text/`, `meetings/`, `exports/`), checksums, the 10-minute upload and 15-minute export link
lifetimes, the server-side size and file-signature check after upload, and `Content-Disposition: attachment` on downloads.
The exact variable names, the default value and the operations each provider supports are those of **PR
`feat/supabase-storage`** (not yet merged when this CR was written); generically they are the Supabase Storage S3 access key id
and secret, the S3 endpoint and region, and the bucket names. Phase 04's environment variable list
(`project-structure.md` §7) is completed from that PR.

**Supabase Storage settings.**
- Reached through its **S3-compatible API** (`https://<project-ref>.storage.supabase.co/storage/v1/s3`, AWS Signature
  Version 4, presigned URLs supported; ListObjectsV2, PutObject, GetObject, DeleteObject(s) and multipart upload are
  implemented) **or its own signed URLs**, per PR `feat/supabase-storage`.
- **Private buckets only** (no public bucket), one set per environment in that environment's own Supabase project
  (staging: `moaaztech-squad-staging`), so staging and production files never share a project.
- **Region: EU, `eu-central-1` (Frankfurt)**, the same project and region as the database (ADR-003, ADR-005). Files therefore
  stay in the EU, and no new processor is added: Supabase is already a processor.
- **Free plan: 1 GB of stored files** in total and a **global file size limit of 50 MB per file** that cannot be raised on the
  Free plan; egress counts towards the organisation's 10 GB free bandwidth together with database traffic (Supabase docs,
  "Storage limits" and "Bandwidth & Storage Egress", checked 2026-12-03). See "Limits" below.
- **No lifecycle rules** in the S3 API: expired exports are already deleted by the nightly job (CR-005), so RULE-063 does not
  depend on a bucket rule. Backups (ADR-018) rely on an R2 lifecycle rule and are a separate decision (below).
- **CSP:** `connect-src` must allow the storage origin the browser talks to (the S3 endpoint host
  `https://<project-ref>.storage.supabase.co`, or the project URL when Supabase signed URLs are used), and only it, in place of
  the R2 endpoint (keeps the SEC-008 narrowing). Upload CORS follows Supabase's settings for the project.

**Known risk (accepted with this alternative, owner to confirm in the CR):** Supabase S3 access keys are **project-wide**:
they give full access to every bucket of the project and **bypass row-level security**; there is no bucket-scoped key like the
R2 token of checklist C-6. Mitigations: the keys are server-only secrets (Vercel environment variables, never sent to the
browser, never logged), each environment has its own project and keys, the browser only ever receives a presigned URL bound to
one object key and a short lifetime, and the keys can be rotated in the Supabase dashboard. The Supabase service key
(`SUPABASE_SECRET_KEY`) already has the same reach, so the blast radius of the app's server secrets does not grow.

**Limits that differ from this ADR's sizing (decisions needed, see CR-008 §7).** Supabase Free cannot store a single file over
50 MB or more than 1 GB in total. That is below RULE-071 (uploaded meeting audio up to 300 MB), NFR-013 (5 GB of stored
documents and audio) and the 512 MB export cap (TD-046). Documents (25 MB, RULE-011) and recorded meeting chunks (about
1.2 MB each) fit. How an over-limit upload or export is refused on Supabase Storage is set by PR `feat/supabase-storage`;
whether the owner accepts the lower limits for staging and for production is listed under the CR's decisions needed.

**What else changes.** The processor list (API-013, NFR-007) and the privacy page must name the file store actually in use
(Supabase, EU) instead of always naming Cloudflare R2; the phase 07 checklist items C-6 (R2 bucket and token) and C-7
(`R2_ACCOUNT_ID` for the CSP) apply only when `STORAGE_PROVIDER=r2`, and the Supabase equivalents are: private buckets in the
environment's own project, S3 access keys kept server-side and different per environment, and the storage origin in the CSP.

Approval: owner decision 2026-12-03, given in the phase 08 session: option (b) of `docs/08-qa-uat/staging-status.md` §4 "File storage" (that file is updated with the storage PR).

## Amendment (CR-009, 2026-12-04): Purge of chat attachments and knowledge files

Status stays **Accepted**. Object keys and providers are unchanged. Chat attachments (and their extracted-text objects) are
deleted from storage when their conversation is purged (30 days in the Trash, retention, or "Delete everything"; RULE-075).
A knowledge file in the Trash is deleted from storage after 30 days; its KB items stay in the database (RULE-064). A thread
attachment shared by two threads before CR-009 is copied to a new key per thread by the backfill job, so an object key is never
shared. See [ADR-019](ADR-019-knowledge-files-and-attachments.md).
