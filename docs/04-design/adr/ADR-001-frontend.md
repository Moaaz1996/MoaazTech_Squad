# ADR-001 — Frontend: Next.js (React) + TypeScript + Tailwind CSS + next-intl

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-057, FR-068, NFR-001, NFR-009, NFR-010, NFR-015, ADR-002 |

## Context
The owner needs one responsive web app (desktop and phones from 360 px, FR-068) in Arabic (RTL) and English (LTR)
with mixed-direction text (RULE-056), WCAG 2.1 AA (NFR-009), screens loading in ≤ 3 s p95 on 4G (NFR-001), voice
recording and file upload in the browser, and live streaming of agent replies. The product is built by AI coding agents
for a solo owner, so popularity and documentation matter. v2 adds sign-up, plans and checkout pages to the same app.

## Options considered
| Criterion (weight) | Next.js + Tailwind + next-intl | SvelteKit | React SPA (Vite) + separate API |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 5 | 4 |
| Cost at launch / at scale (×2) | 5 | 5 | 4 |
| Time to market (×2) | 5 | 4 | 3 |
| Team skills / hiring (×2) | 5 | 3 | 5 |
| Security & compliance (×3) | 4 | 4 | 4 |
| Lock-in / portability (×1) | 3 | 4 | 4 |
| Ecosystem & maturity (×1) | 5 | 4 | 5 |
| **Weighted score** (max 70) | **65** | **59** | **57** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will use **Next.js (App Router, React, TypeScript strict)** with **Tailwind CSS** (logical properties such as `ms-*`,
`pe-*`, `start-*` so layouts mirror automatically), **next-intl** for ICU-format Arabic/English messages and locale
routing (`/ar`, `/en`), and accessible Radix-based UI primitives (shadcn/ui style, copied into the repo, not a runtime
dependency). The `<html dir>` is set per locale; message bubbles use `dir="auto"` per paragraph and `<bdi>` for links,
numbers and code (RULE-056). Western digits in both languages (RULE-057) via `Intl.NumberFormat('ar-SA-u-nu-latn')`.

## Consequences
- Positive:
- One codebase and one deployment with the API (ADR-002); the largest ecosystem for AI-assisted development.
- Server Components keep JavaScript small on phones (NFR-001); streaming UI is first-class.
- Runs on Vercel or on any Node.js host (exit path to Azure/VM, ADR-005).
- Negative / trade-offs:
- Next.js has many concepts (server vs client components, caching). Mitigation: the project-structure rules forbid
  data fetching in client components except through the typed API client, and caching is opt-in.
- Framework upgrades are frequent; pin major versions and upgrade deliberately.
- Follow-ups:
- Phase 05: set up next-intl, RTL visual tests (Playwright screenshots in `ar` and `en`), axe accessibility checks in CI.
- Installable web app (PWA) is v1.x (PRD §10).
