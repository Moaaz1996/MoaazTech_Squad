# ADR-003 — Database: Supabase Postgres; KB search = full-text + trigram, optional pgvector

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-020..FR-024, FR-021, NFR-012, NFR-013, NFR-014, RULE-017, RULE-020, RULE-070, ADR-016, ADR-018 |

## Context
We need relational integrity for many business rules (unique aliases, at most 20 enabled agents, one daily report per day,
first decision wins), Arabic + English text search, optional semantic search for up to 10,000 KB items (NFR-013), a
scheduler and a queue, at US$0. Anthropic offers no embeddings API, and sending every KB item to an embedding provider is
an extra cross-border transfer, so vector search cannot be the only option.

## Options considered
| Criterion (weight) | Supabase Postgres (Free) | Neon Postgres (Free) | Azure Database for PostgreSQL |
|---|---|---|---|
| Fit to NFRs (×3) | 4 | 3 | 5 |
| Cost at launch / at scale (×2) | 5 | 5 | 2 |
| Time to market (×2) | 5 | 3 | 3 |
| Team skills / hiring (×2) | 4 | 4 | 3 |
| Security & compliance (×3) | 4 | 4 | 5 |
| Lock-in / portability (×1) | 4 | 4 | 4 |
| Ecosystem & maturity (×1) | 5 | 4 | 5 |
| **Weighted score** (max 70) | **61** | **53** | **55** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will use **Supabase Postgres (Free plan, region eu-central-1 Frankfurt)** with the extensions `pg_trgm`, `vector`
(pgvector), `pg_cron`, `pg_net`, `pgcrypto`, and `unaccent`. KB retrieval is **hybrid**:
1. Always: Postgres full-text search with two `tsvector` columns (`simple` + `arabic` configuration, and `english` for English text) and
   trigram similarity for names/typos, ranked and filtered by scope (RULE-017) **in SQL**.
2. Optional: when the owner adds an embeddings-capable connection, items get an embedding (`vector(1536)` or provider
   dimension recorded per row) and results are merged by reciprocal-rank fusion.
At most `KB_TOP_K = 6` items (and ≤ 2,000 tokens of KB text) are put in a prompt to respect NFR-012. Duplicate detection
(RULE-020) uses a normalised content hash (exact) + trigram similarity ≥ 0.8 (possible duplicate); conflict detection
asks the light model only for near-matches (RULE-053).

## Consequences
- Positive:
- One managed database gives auth, realtime, cron, queues and search; no extra vendor.
- KB search works with any AI provider and without sending KB text anywhere by default (privacy).
- Negative / trade-offs:
- Free plan: 500 MB database quota, no managed backups (ADR-018), project pauses after 7 days of inactivity (mitigated by
  daily use and the uptime check, ADR-013). Large text (document text, transcripts) is stored in R2, not in the database.
- No Middle East region (see ADR-005).
- Follow-ups:
- Phase 05: migrations with the Supabase CLI; RLS policies tested; storage-size dashboard alert at 400 MB.
- Phase 08: measure retrieval quality on the owner's real KB with and without embeddings.
