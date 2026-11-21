# ADR-005 — Hosting: Vercel Hobby (fra1) + Supabase Free (Frankfurt); Azure Saudi Arabia East as the v2/residency path

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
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
