# ADR-005 — Hosting: Vercel Hobby (fra1) + Supabase Free (Frankfurt); Azure Saudi Arabia East as the v2/residency path

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-008 (2026-12-03), see the amendment at the end; CR-020 (2026-12-17, proposed); CR-020 revision 3 (2026-12-18, proposed) |
| Deciders | The owner, solution-architect |
| Related | NFR-001, NFR-003, NFR-007, NFR-011, BR-018, ADR-003, ADR-006, ADR-007 |

## Context
The owner asked to compare Vercel and Azure. Target ≤ US$10/month (NFR-011), 99 % availability (NFR-003), PDPL awareness
(cross-border transfer). AI providers process prompts outside KSA regardless of where we host, so v1 cannot avoid a
cross-border transfer; it can only minimise and disclose it (RULE-012). Supabase lists no Middle East region; Microsoft
announced Azure Saudi Arabia East for November 2026 (general availability not confirmed today).

## Options considered
| Criterion (weight) | Vercel Hobby + Supabase Free (EU) | Azure (Saudi Arabia East) | One VM (Docker Compose) |
|---|---|---|---|
| Fit to NFRs (×3) | 4 | 5 | 3 |
| Cost at launch / at scale (×2) | 5 | 1 | 4 |
| Time to market (×2) | 5 | 3 | 3 |
| Team skills / hiring (×2) | 5 | 3 | 3 |
| Security & compliance (×3) | 3 | 5 | 4 |
| Lock-in / portability (×1) | 3 | 3 | 5 |
| Ecosystem & maturity (×1) | 5 | 5 | 4 |
| **Weighted score** (max 70) | **59** | **52** | **50** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will host the Next.js app on **Vercel Hobby** with functions pinned to **`fra1` (Frankfurt)**, next to the **Supabase Free**
project in **`eu-central-1`**, and R2 objects in an **EU jurisdiction** bucket. Environments: local dev (Supabase CLI
stack), **staging** (Vercel preview deployments + a second Supabase free project + staging R2 bucket + a staging Telegram bot),
**production** (Vercel production + production Supabase project). Production deploys follow the factory rule (owner-only,
workflow refuses without gates 01–08). Vercel Hobby is for personal, non-commercial use: acceptable for v1 (no revenue),
**v2 must move to Vercel Pro and Supabase Pro** (~US$45/month) **or** to Azure Saudi Arabia East if KSA residency is required.

## Consequences
- Positive:
- US$0 platform cost, no servers to patch, automatic TLS and CDN.
- Portable: standard Postgres, S3 API, Node.js. The domain code avoids Vercel-only APIs except `after()`/`waitUntil`, which are wrapped.
- Negative / trade-offs:
- Data stored in the EU, not KSA (documented in the processor list, NFR-007, and the transfer notice).
- Free-tier limits: 300 s functions, daily-only Vercel cron (we use Supabase cron), Supabase pausing and quotas.
- Two vendors for core hosting (Vercel + Supabase), plus Cloudflare for files.
- Follow-ups:
- **Owner decision (2026-11-21):** EU region for v1; Azure Saudi Arabia East is the v2 path, or earlier if KSA residency becomes required. Platform cost cap US$10/month, excluding the owner's own AI and speech-to-text usage (NFR-011).
- Re-evaluate at v2 kick-off: Azure Saudi Arabia East (if GA) vs Vercel Pro + Supabase Pro.
- Phase 09: domain, DNS, Vercel project settings, environment secrets.

## Amendment (CR-008, 2026-12-03): One Vercel project per environment

Status stays **Accepted**. The decision text above said staging runs on "Vercel preview deployments". On staging (phase 08)
every preview deployment got a new random address and sat behind a Vercel login, so the Telegram webhook, the Resend bounce
webhook, the Supabase job tick and the OpenRouter callback could not reach the app. **Owner decision 2026-11-28 ("two
projects"), PR #26:** staging and production are **separate Vercel projects**, each deployed as that project's production
deployment to its own fixed address, with its own environment variables and its own Supabase project.

| Environment | Vercel project | GitHub Actions secret | Deployed |
|---|---|---|---|
| Staging | `moaaztech-squad-staging` (address `moaaztech-squad-staging.vercel.app`) | `VERCEL_PROJECT_ID` | Automatically on every merge to `main`, and by hand (Actions → Deploy, environment `staging`) |
| Production | `moaaztech-squad`, **created in phase 09** | `VERCEL_PROJECT_ID_PRODUCTION`, **added in phase 09** | Only when the owner runs the workflow by hand; refuses unless gates 01–08 are on `main` (CLAUDE.md §2.8) |

- Both projects use team `VERCEL_ORG_ID`, the token `VERCEL_TOKEN` and region `fra1`; neither has a Git connection (deploys go
  only through `.github/workflows/deploy.yml`, `DEPLOY_TARGET=vercel`).
- **Safety check:** the production deploy refuses to run if `VERCEL_PROJECT_ID_PRODUCTION` equals `VERCEL_PROJECT_ID`, so
  staging and production can never be mixed up.
- The smoke test after a staging deploy calls `SMOKE_URL_STAGING` (`/api/v1/health`).
- A changed Vercel environment variable takes effect only after a new deployment (run the workflow by hand).
- Staging data stays synthetic (architecture.md §4). Security checklist C-7 in the phase 07 report ("production and preview
  use different values") now reads "the staging and production **projects** use different values".

Cost: unchanged (two Hobby projects, US$0). Approval: owner decision 2026-11-28, PR #26 merged by the owner.

## Amendment (CR-020, 2026-12-17, proposed): commercial plans and two regions

Status: **partly superseded** by [ADR-035](ADR-035-hosting-step-1.md) for Wave C (the two-region part of this amendment was superseded by [ADR-037](ADR-037-eu-region-only-at-launch.md), see the revision 3 amendment below). Vercel
Hobby and Supabase Free are personal / free tiers and cannot serve customers: the EU cell and the global plane move to **Vercel Pro**
and **Supabase Pro** (Frankfurt), and a **Saudi cell** is added on Saudi hosting chosen by a spike (Azure Saudi Arabia East is still
"coming soon" in Microsoft's region list, checked 2026-12-17). The NFR-011 cost cap of US$10/month no longer fits (CR-020 Q-3). The
v1 decision text above is kept for the record.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

The CR-020 amendment above is narrowed: Wave C runs **in the EU only** (Vercel Pro + Supabase Pro, Frankfurt; files on Cloudflare
R2; DNS and TLS at Cloudflare). The Saudi cell is deferred to a later CR ([ADR-037](ADR-037-eu-region-only-at-launch.md),
[ADR-035](ADR-035-hosting-step-1.md) amendment).
