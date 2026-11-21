# ADR-002 — Backend: Next.js Route Handlers as a modular monolith with a REST `/api/v1` contract

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-005..FR-068, NFR-001, NFR-004, NFR-016, ADR-001, ADR-007, ADR-017 |

## Context
All business rules (mention routing RULE-001..006, first-decision-wins RULE-025, budgets RULE-054, schedules RULE-027)
must be enforced identically for the web app, the Telegram channel and background jobs. The cost target rules out an
always-on server. Long-running work (multi-agent discussions, transcription) must not depend on a single request.

## Options considered
| Criterion (weight) | Next.js Route Handlers (modular monolith) | Separate Fastify/NestJS service | Supabase Edge Functions + PostgREST |
|---|---|---|---|
| Fit to NFRs (×3) | 4 | 5 | 3 |
| Cost at launch / at scale (×2) | 5 | 2 | 5 |
| Time to market (×2) | 5 | 3 | 3 |
| Team skills / hiring (×2) | 5 | 4 | 3 |
| Security & compliance (×3) | 4 | 4 | 3 |
| Lock-in / portability (×1) | 4 | 5 | 2 |
| Ecosystem & maturity (×1) | 5 | 5 | 4 |
| **Weighted score** (max 70) | **63** | **55** | **46** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will implement the API as **Next.js Route Handlers under `/api/v1`**, thin controllers over a **TypeScript domain layer**
(`src/modules/<module>`), shared by HTTP handlers, the job runner (ADR-007) and the Telegram adapter (ADR-012).
Request/response validation uses **Zod**; `docs/04-design/openapi.yaml` is the contract and a CI test checks that
every route exists in the contract. The browser never talks to database tables directly (no client-side Supabase data
access); it uses our API plus a read-only Realtime subscription (ADR-017). Errors use RFC 9457 problem+json with stable
codes. Long work is split into background steps of ≤ 300 s each (Vercel limit).

## Consequences
- Positive:
- One place for every rule; easy unit tests of the domain layer without HTTP.
- Zero extra hosting cost; same code can run as a plain Node server later.
- Negative / trade-offs:
- Each step must finish within 300 s on Vercel Hobby; long flows are designed as resumable steps (ADR-007).
- Cold starts add latency; NFR-001's "platform processing ≤ 1 s p95" is still achievable (measured in phase 08).
- Follow-ups:
- Phase 05: contract test (routes ↔ `openapi.yaml`), Zod schemas generated from or checked against the OpenAPI schemas.
- Add CodeQL language `javascript-typescript` in `.github/workflows/security.yml` (phase 05).
