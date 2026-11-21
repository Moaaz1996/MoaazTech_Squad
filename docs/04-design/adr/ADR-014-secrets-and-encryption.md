# ADR-014 — Secrets and encryption: application-level envelope encryption for keys and channel credentials

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-054, NFR-004, NFR-005, RULE-050, RULE-062, RULE-063 |

## Context
API keys and channel credentials must be stored separately, encrypted, never logged or returned in full (RULE-050,
NFR-005). All content must be encrypted at rest (NFR-004). Deleting everything must remove keys (RULE-062). Exports exclude secrets (RULE-063).

## Options considered
| Criterion (weight) | App-level AES-256-GCM envelope (KEK in env) | Supabase Vault only | External KMS (cloud KMS) |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 4 | 5 |
| Cost at launch / at scale (×2) | 5 | 5 | 3 |
| Time to market (×2) | 4 | 4 | 3 |
| Team skills / hiring (×2) | 4 | 4 | 3 |
| Security & compliance (×3) | 5 | 4 | 5 |
| Lock-in / portability (×1) | 4 | 3 | 3 |
| Ecosystem & maturity (×1) | 4 | 4 | 5 |
| **Weighted score** (max 70) | **64** | **57** | **56** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
Secrets live in a separate schema `secure` with no API exposure and RLS denying all client roles. Each secret is encrypted
with a fresh random **data key (AES-256-GCM)**; the data key is wrapped with the **key-encryption key** `APP_KEK` (32 random
bytes, base64) held only in Vercel environment secrets, with `kek_version` for rotation. Only the gateway/channel modules
call `secrets.reveal(id)`, in memory, per call. The database only ever sees ciphertext; a stolen database dump alone
does not reveal keys. Responses show `keyLast4` only. Platform-level secrets (Supabase service key, R2 token, Resend key,
Telegram bot token, `JOB_HMAC_SECRET`, Sentry DSN) are environment secrets in Vercel/GitHub, never in the repo. Content at rest is encrypted by the providers
(Supabase disk encryption, R2 SSE); backups are additionally `age`-encrypted (ADR-018). TLS 1.2+ everywhere; HSTS on.

## Consequences
- Positive:
- Defence in depth for the most sensitive data at zero cost; rotation supported.
- Negative / trade-offs:
- Losing `APP_KEK` makes stored keys unrecoverable (owner re-enters keys). It is stored in Vercel plus the owner's password manager.
- Follow-ups:
- Phase 07: verify no secret in logs/exports; rotation runbook in phase 09.
