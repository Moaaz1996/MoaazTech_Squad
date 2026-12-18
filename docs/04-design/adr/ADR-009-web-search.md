# ADR-009 — Web search: Tavily primary, Brave Search fallback, platform-built queries

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), see the amendment at the end; CR-020 revision 3 (2026-12-18, proposed) |
| Deciders | The owner, solution-architect |
| Related | FR-017, FR-018, FR-019, FR-029, RULE-013, RULE-014, RULE-015, RULE-029, RULE-069 |

## Context
Agents must cite every web fact (RULE-014), with ≤ 5 lookups per reply and 20 s each (RULE-015); queries ≤ 200 characters
with no document/KB text or keys (RULE-013); web content is untrusted (RULE-069). Tracking tasks (≤ 20/day) need search
too. Behaviour must not depend on which AI provider the owner uses (NFR-016).

## Options considered
| Criterion (weight) | Tavily + Brave fallback | Brave only | Provider built-in web search |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 4 | 3 |
| Cost at launch / at scale (×2) | 5 | 4 | 3 |
| Time to market (×2) | 5 | 5 | 4 |
| Team skills / hiring (×2) | 4 | 4 | 4 |
| Security & compliance (×3) | 5 | 5 | 2 |
| Lock-in / portability (×1) | 4 | 4 | 2 |
| Ecosystem & maturity (×1) | 4 | 4 | 4 |
| **Weighted score** (max 70) | **66** | **61** | **43** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
Agents get one tool, `web_search(query)`. The gateway (ADR-010) **validates the query** (≤ 200 chars; rejects text that
overlaps uploaded-document or KB text by a shingle check; strips anything that looks like a key), then calls **Tavily**
(basic search, top 5 results with extracted snippets); on error or quota exhaustion it calls **Brave Search**. Results are
wrapped as *untrusted data* blocks in the prompt (ADR-010 prompt layout), and each result's title, URL and access date are
stored in `message_citation`. Page content is never followed as instructions; tools that change state are not available
during a turn that includes web content (RULE-069). The owner can add their own search key in settings if free quotas are exceeded.

## Consequences
- Positive:
- Free for expected volume; predictable, auditable queries; same for every AI provider.
- Negative / trade-offs:
- Two more processors (they receive short queries only). Brave's free credit requires attribution on the about page.
- Follow-ups:
- Phase 05: usage counter per month; alert at 80 % of the free quota.

## Amendment (CR-005, 2026-11-27): Query count for tracking runs; owner search key deferred

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- Tracking runs plan **at most 3** queries (within RULE-015's 5) and report at most 10 new items (DEV-73).
- "The owner can add their own search key in settings" is **not built** in phase 05 (TD-028); keys come from the environment.
  It is built in phase 08 only if the free quota is not enough during UAT. The 80 % quota alert is built (TD-025).

Approval: accepted by the owner with slices 7 and 9 (PRs #17 and #19); TD-028 target recorded in the phase 05 gate slice.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status stays **Accepted**. For Wave C, [ADR-041](ADR-041-web-search-modes-and-limits.md) makes web search a **per-agent setting**
(Off / provider search on the customer's key / platform search on Tavily), on by default, with a monthly platform-search limit per plan
and add-on packs. Tavily stays the platform search provider behind the adapter; the Brave adapter stays built but **off** by default (P).
RULE-013, RULE-014 and RULE-015 apply to platform search unchanged; provider search uses `max_uses = 5`.
