# ADR-003 — Database: Supabase Postgres; KB search = full-text + trigram, optional pgvector

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-008 (2026-12-03), see the amendments at the end |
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

## Amendment (CR-005, 2026-11-27): Schema details as built (no change to the database choice)

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **pgvector is not installed** in v1 (DEV-03). This decision already made semantic search optional; it stays off, so no
  `vector` columns or HNSW indexes exist. Retrieval is full-text (simple, Arabic, English) plus trigram, top 6 items in scope,
  as decided. Adding pgvector later needs a new migration and the owner switching semantic search on.
- **RULE-016 is enforced by a trigger, not security-definer functions** (DEV-35): a `before insert` trigger on `kb_item`
  refuses any insert unless the transaction set `msq.kb_owner_action = on`, which only the `kb` module's owner-action path
  does. Same guarantee with one code path.
- **Mention suggestions** (RULE-005) are ranked in the app over the database-normalised names, not with a trigram index on
  aliases (DEV-31), because trigram similarity alone does not suggest "Legal" for "@Lawyer" (TC-044).
- `pg_cron` and `pg_net` are used from the jobs migration only where they exist; database tests run on PGlite and a Supabase
  CLI CI job covers `pg_cron`, `pg_net`, Vault, Realtime and Auth (CR-004, CR-005).

Approval: accepted by the owner when the slice PRs containing these changes were merged (slices 0, 3, 4, 5; owner decision
2026-11-22 to collect design deviations in one end-of-phase CR).

## Amendment (CR-008, 2026-12-03): Database client settings for the Supabase pooler (DEF-017)

Status stays **Accepted**. On staging (Vercel `fra1`, Supabase `eu-central-1` through Supavisor) signed-in pages hung until
Vercel stopped the function (DEF-017, `docs/05-development/progress.md` §3l). Cause: postgres.js pipelines several queries on
one connection by default, and Supavisor in transaction mode does not answer pipelined queries. The fix (PR #28, merged by the
owner on 2026-11-30) makes these client settings part of the design:

- **No pipelining:** `max_pipeline: 1`, so a connection has at most one query in flight. `prepare: false` stays (required by
  transaction mode).
- **Every wait is bounded** (`DEFAULT_DB_TIMEOUTS` in `src/lib/db/client.ts`): connect 5 s, idle 10 s, connection lifetime
  5 min, waiting for a free connection 10 s, query 20 s, cancel 2 s. Each transaction also sets `statement_timeout` (15 s) and
  `idle_in_transaction_session_timeout` (10 s) with `set_config(..., true)`, because Supavisor does not pass start-up
  parameters to the database. A time-out or a lost connection becomes `503 SERVICE_UNAVAILABLE`, never a hang.
- **Pool size:** `DATABASE_POOL_MAX` (default 3) per Fluid instance.
- **Connection string:** `DATABASE_URL` is the Supabase pooler. **Transaction mode (port 6543) is recommended on Vercel**;
  session mode (port 5432) also works but holds one database connection per client connection (`project-structure.md` §7).
- Tests: `tests/integration/db-pooler.test.ts` (a wire-protocol proxy that counts pipelined queries and can stall like a frozen
  pooler) and `src/lib/db/client.test.ts`, named "DEF-017 …".

No table, column or query changes. Approval: PR #28, merged by the owner on 2026-11-30.

## Amendment (CR-009, 2026-12-04): Knowledge files, chat attachments and their search

Status stays **Accepted**. The database and search choice is unchanged. Retrieval keeps filtering KB items by
`kb_item.scope` / `kb_item_agent` (RULE-017); for items taken from a knowledge file these now mirror the file's access
(`document.access_scope`, `document_agent`, RULE-076). Document chunks searched for a chat are only the chat attachments of
that thread (`document.thread_id`, RULE-074); knowledge files reach agents only through their KB items. Duplicate reuse is per
kind (two partial unique indexes instead of `document_sha256_uk`). Design: `data-model.md` §2.6 and
[ADR-019](ADR-019-knowledge-files-and-attachments.md). To be built after CR-009 is merged.
