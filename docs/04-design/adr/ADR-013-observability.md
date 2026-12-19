# ADR-013 — Observability: content-free structured logs, Sentry for errors, in-app operations views, uptime check

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-020 (2026-12-17, proposed), see the amendment at the end |
| Deciders | The owner, solution-architect |
| Related | NFR-003, NFR-008, NFR-020, FR-041, FR-067 |

## Context
Failures (errors, failed deliveries, failed runs) must be logged without content and be visible to the owner (NFR-020).
Logs and analytics must never contain message, document or KB content (NFR-008). The owner needs alerts, not dashboards.

## Options considered
| Criterion (weight) | Sentry + own tables + uptime check | Platform logs only | Grafana Cloud / Axiom |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 2 | 4 |
| Cost at launch / at scale (×2) | 5 | 5 | 5 |
| Time to market (×2) | 5 | 5 | 3 |
| Team skills / hiring (×2) | 4 | 5 | 3 |
| Security & compliance (×3) | 4 | 4 | 4 |
| Lock-in / portability (×1) | 4 | 4 | 4 |
| Ecosystem & maturity (×1) | 5 | 3 | 4 |
| **Weighted score** (max 70) | **64** | **55** | **54** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
- **Logs:** JSON lines via a small logger (`pino`), fields: `ts, level, requestId, jobId, module, event, code, durationMs,
  channel` (no bodies, no prompts, no emails; IDs only). A redaction list removes `authorization`, `cookie`, `apiKey`, `content`, `text`.
- **Errors:** Sentry (EU region) with `sendDefaultPii: false`, request bodies dropped in `beforeSend`, breadcrumbs limited to
  route names. Owner receives Sentry email alerts.
- **Owner-facing:** notification centre (delivery failures), scheduled run history, and activity log come from our tables
  (`notification_delivery`, `task_run`, `job`, `activity_log`).
- **Uptime:** a free external monitor calls `GET /api/v1/health` every 5 minutes; the health check touches the database, which
  also prevents the Supabase free project from pausing.

## Consequences
- Positive:
- Owner sees failures where they work (the app); technical errors still alert by email.
- Negative / trade-offs:
- Sentry is one more processor (receives stack traces only).
- Follow-ups:
- Phase 07: verify no content in logs (log scanning test); phase 09: alert routing.

## Amendment (CR-020, 2026-12-17, proposed): Logs page

Status stays **Accepted**. The owner-facing **Logs page** is a separate, content-free error store ([ADR-033](ADR-033-error-log-and-logs-page.md));
Sentry stays for developers' stack traces with its redaction rules. Every problem+json and error screen shows a reference id
(`XXXX-XXXX`) that finds the Logs entry.
