# ADR-035 — Hosting step 1: commercial plans for the EU cell and global plane; Saudi cell on Saudi hosting chosen by a spike

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged. The Saudi provider is chosen in a hosting spike (§4) and recorded as an amendment |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-11; NFR-027..NFR-031, NFR-033, NFR-011, NFR-003, NFR-014; R-26, R-32; ADR-005 (amended), ADR-006, ADR-018, ADR-024 |

## Context

ADR-005 runs v1 on **Vercel Hobby (personal, non-commercial use only)** and **Supabase Free** in Frankfurt; it named Vercel Pro +
Supabase Pro or Azure Saudi Arabia East as the path for v2. Wave C serves customers (a closed pilot first, payments in Wave D), so the
non-commercial plans no longer fit, and ADR-024 needs a **Saudi cell** where both data and processing stay in Saudi Arabia. Planning
targets for step 1 (NFR-027..NFR-030): 10,000 registered users, ~1,000 online, ~200 requests/s peak, ~100 sign-ins/min, ~1,500 AI
replies/min, ~400 concurrent streams, 2.5 TB files, 0.5 TB/year database growth.

Checked (Context7, 2026-12-17):

- **Vercel** Pro: US$20/month platform fee with 1 deploying seat and US$20 usage credit; more seats US$20 each; Pro allows up to 5
  function regions; **no Middle East region** (`/websites/vercel`).
- **Supabase** Pro: US$25/month per organization with US$10 compute credits; each project is a dedicated server: Micro ~US$10,
  Small ~US$15, Medium ~US$60, Large ~US$110 per month; pooler clients 200 / 400 / 600 / 800 and database connections 60 / 90 / 120 /
  160 for Micro / Small / Medium / Large. **Realtime:** Pro quota 500 peak connections and 5 million messages, then US$10 per 1,000
  peak connections and US$2.50 per million messages; with the spend cap on, Pro is limited to **500 concurrent connections and 500
  messages/s**; without the cap 10,000 and 2,500. **No Middle East region** (`/websites/supabase`).
- **Azure** lists Saudi Arabia East as **coming soon / preview**; services and prices there were **not** checked.

Not checked in this CR (to confirm before buying): prices of Cloudflare R2 or Supabase Storage at 2.5 TB, database disk above the
included size, Resend paid plans, Sentry plans, Cloudflare Turnstile, any Saudi provider.

## Options considered (EU cell and global plane)

| Criterion (weight) | A. **Vercel Pro + Supabase Pro (keep the stack)** | B. Move everything to Azure (EU and Saudi) | C. Own servers (VMs) |
|---|---|---|---|
| Fit to step-1 targets (×3) | 4: Small/Medium compute, Realtime without spend cap | 4 | 3 |
| Cost at step 1 (×2) | 4 | 3 | 4 |
| Time to market (×2) | 5: no code change | 2: Realtime, Auth, storage adapters to rewrite | 2 |
| Team skills (×2) | 5 | 3 | 2 |
| Lock-in (×1) | 3 | 3 | 5 |
| **Weighted score** (max 55) | **43** | 31 | 30 |

## Decision

1. **EU cell + global plane (production):** **Vercel Pro** (one team; production and staging projects; region `fra1`) and **Supabase
   Pro** (one organization; production project in `eu-central-1` on **Small** compute at the start, P, Medium when the Wave E load test
   or monitoring says so; **spend cap off** for Realtime above 500 connections, with a usage alert instead). Object storage EU: R2 (EU
   jurisdiction) or Supabase Storage as chosen per environment today (ADR-006).
2. **Realtime volume:** batch deltas every **300 ms** (was ~150 ms) from Wave C (P), so 400 concurrent streams stay near 1,300
   messages/s (below the 2,500/s limit) and the monthly message count stays lower; NFR-001 "first text within 2 s" is unaffected.
3. **Staging:** both staging projects move into the same Vercel Pro team (no extra seat); staging databases: the existing staging
   project (global + `eu`) and one more small project for the staging `sa` cell in the EU (synthetic data only, ADR-024 §5). Free
   Supabase projects may be kept for staging if the owner prefers (P: Pro Micro, so staging behaves like production).
4. **Saudi cell:** a **hosting spike** (solution-architect, before C2 is merged, read-only research plus a throwaway test deployment
   outside `src/` with the owner's approval) compares, against the **regional cell contract** below:
   - **Azure Saudi Arabia East** (ADR-005's named path), if generally available for the services needed;
   - **self-hosted Supabase** (Docker: Postgres, Storage with S3 API, Realtime, pg_cron, pg_net) on virtual machines in a Saudi data centre;
   - another provider with a Saudi region (managed Postgres + S3-compatible storage + container hosting), checked against current docs.
   **Regional cell contract:** the same build as a Node.js container (Next.js standalone output) with HTTPS on `sa.<domain>`; Postgres
   15+ with RLS and `pg_cron` (or an external 15-second scheduler calling API-108); S3-compatible object storage with presigned URLs
   (the storage port's `r2` adapter works with any S3-compatible endpoint; an Azure Blob adapter would be new work); Realtime optional
   (the polling fallback of ADR-017 works without it); encrypted backups in Saudi Arabia; outbound HTTPS to the customers' AI providers,
   Resend and Telegram; a residency check record (NFR-033).
5. **Saudi region in production opens only after** the spike's choice is deployed, the residency check is recorded and the lawyer's
   answer is in (ADR-024 §6, CR-020 Q-2).

## Monthly cost estimate at step 1 (US$, estimates, not quotes)

| Item | Staging | Production | Basis |
|---|---|---|---|
| Vercel Pro (platform fee incl. 1 seat and US$20 usage) | shared | 20 | verified price |
| Vercel usage above the credit at ~200 req/s peak | small | **20–150 (not verified)** | to be measured in the Wave E load test |
| Supabase Pro organization | shared | 25 | verified |
| Supabase compute: production Small → Medium | — | 15 → 60 (minus 10 credit) | verified |
| Supabase compute: staging global+`eu` and staging `sa` (Micro each, P) | 20 | — | verified (or 0 on Free, P) |
| Realtime above quota (1,000 peak connections; ~30–40 million messages/month at 300 ms batching, estimate) | — | 10 + 60–90 | verified unit prices; volume estimated |
| Database disk growth (0.5 TB/year) | — | rises during the year; **not verified** | Supabase disk pricing to check |
| Object storage (2.5 TB at the end of step 1) | ~0 | **about 40–55 at 2.5 TB (not verified)** | R2 or Supabase Storage price to check |
| E-mail (sign-in codes ~100/min peak; tens of thousands per month) | 0 | **paid Resend plan, price not verified** | Resend |
| Web search for customers' agents (Tavily, Brave) | 0 | **depends on use; CR-020 Q-4** | platform keys today |
| Saudi cell (compute, database, storage, backups) | 0 (staging `sa` runs in the EU) | **about 150–400 (not verified; spike)** | provider not chosen |
| **Total (rough)** | **~20–40** | **EU ~180–450 + Saudi ~150–400** | — |

This is far above NFR-011 (US$10/month, a v1 target for one owner). The new cap is an owner decision (CR-020 Q-3); Wave D prices must
cover it.

## Consequences

- Positive: no code change for the EU side; commercial use allowed; Realtime and connections sized for step 1; the Saudi cell is chosen
  with facts, not assumptions.
- Negative / trade-offs: running cost rises from about US$0 to a few hundred dollars a month before revenue (pilot); several prices still
  to confirm; the Saudi cell may need a storage adapter (Azure Blob) or server operations (self-hosted) work.
- Follow-ups: the owner upgrades the Vercel and Supabase plans when C1 is ready for staging (the owner's action, with his payment card);
  the hosting spike; phase 09 checklist rows for both cells; Wave E load test replaces the estimates.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**). Owner decisions 7 and 8 of 2026-12-18 (answer Q-3's plan question and remove Q-5):

- **EU only:** production = **Vercel Pro** (`fra1`) + **Supabase Pro** (`eu-central-1`, Frankfurt), **one** project each; review the
  hosting choice after about **12 months** of operation (or earlier if the Wave E load test says so). The Saudi cell, the hosting spike
  (§4) and the Saudi cost line are **deferred** to the later region CR ([ADR-037](ADR-037-eu-region-only-at-launch.md)).
- **Files on Cloudflare R2** (EU jurisdiction bucket) in production; Supabase Storage stays possible for local and staging
  (`STORAGE_PROVIDER`, ADR-006). Checked (Context7, `/websites/developers_cloudflare_r2`, 2026-12-18): Standard storage US$0.015 per
  GB-month after 10 GB free, Class A US$4.50 and Class B US$0.36 per million operations, no egress fee → about **US$37/month at 2.5 TB**
  plus operations.
- **Domain, DNS and TLS at Cloudflare:** one parent domain with product subdomains (customer host and admin host, ADR-038); the domain name
  is configuration (`APP_HOST`, `ADMIN_HOST`), never hard-coded.
- **Staging:** one staging Vercel project and one staging Supabase project in the Pro team (no second staging project for a Saudi cell).

Revised monthly estimate at step 1 (US$, estimates):

| Item | Staging | Production |
|---|---|---|
| Vercel Pro (incl. 1 seat, US$20 usage) + usage above the credit | shared | 20 + 20–150 (usage not verified) |
| Supabase Pro + compute (Small → Medium, minus US$10 credit) | shared / Micro ~10 | 25 + 5 → 50 |
| Realtime above quota (estimate) | — | 70–100 |
| Cloudflare R2 (2.5 TB at the end of step 1) | ~0 | ~37 + operations |
| E-mail (paid Resend plan, not verified) | 0 | not verified |
| Platform web search (Tavily, at most 300 per account per month, ADR-041) | 0 (free credits) | up to ~170–240 for 100 pilot accounts at the cap |
| **Total (rough)** | **~10–30** | **~180–400 plus search use** |
