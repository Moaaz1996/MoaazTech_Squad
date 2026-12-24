# ADR-031 — AI key resolution per account and member; the platform owner's keys are unreachable

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-6; RULE-112, RULE-113, RULE-049..RULE-052, RULE-012; FR-126; NFR-029; EC-198..EC-201; Q-3; ADR-010 (amended), ADR-014, ADR-022 |

## Context

Q-3: one AI connection per account; in an organization the admin's organization key serves all members by default; the admin may
allow members' own keys (used only for that member's own requests in that organization; if it fails, the organization key is used;
switched off → own keys stop at once and stay stored until deleted). RULE-113: no user request, job, check, demo or support action
ever uses the platform owner's key or another account's key; with no working key there is **no call** and a clear message.

## Options considered

| Criterion (weight) | A. **Account connection + optional member connection, one resolver under RLS** | B. Every member always brings a key | C. One key per account only |
|---|---|---|---|
| Fit to Q-3 (×3) | 5 | 1 | 2: no member keys |
| RULE-113 guarantee (×3) | 5: the resolver can only read the caller's account and own key | 5 | 5 |
| Effort (×2) | 4 | 4 | 5 |
| **Weighted score** | **4.75** | 3.25 | 3.9 |

## Decision

We will use **Option A**.

1. **Data:** `ai_connection` gains `owner_user_id uuid null` (null = the account's connection; set = a member's own key);
   unique `(account_id, coalesce(owner_user_id, nil), purpose, role)`; `secure.secret` gains `owner_user_id` too. Account settings gain
   `member_keys_allowed boolean not null default false`. Policies (ADR-022): account connections readable by every active member (status
   only; the secret column is never selected outside `src/modules/ai`), writable by owner/admin; a member's own key readable and writable
   only by that member; `secure.secret` readable by `msq_app` only for the current account (and the current user for own keys).
2. **Resolution, one function `resolveConnection(ctx, purpose)`** in `src/modules/ai`, run inside the caller's account context
   (ADR-022), for a request or a job of user U in account A:
   1. if `A.member_keys_allowed` and U has an `active` own connection for the purpose → own key;
   2. else, or when the own key fails with `AI_KEY_INVALID`, `AI_OUT_OF_CREDIT` or a permanent provider error during this call
      (RULE-052 classes; not on rate limits or busy, which are retried on the same key) → A's connection (primary, then backup as today);
   3. none usable → **no AI call**; reply `systemCode = NO_AI_CONNECTION` with the audience text: "This account has no working AI
      connection." + guide link (individual users and admins) or "Ask your organization admin." (members) (EC-200, EC-201).
   Background work for a user uses the same function with that user (RULE-112); account-level jobs use A's connection only.
3. **The platform owner's key is unreachable by construction:** platform AI keys are **not** environment variables (none exist today:
   `src/lib/env.ts` holds no AI provider key) and must never be added (lint rule + test that the env schema has no provider-key names);
   the platform owner's own customer account (account 1) holds its key like any customer (RULE-128); `secure.secret` rows are readable
   only under the owning account's context, so code running for account B cannot even load account 1's ciphertext (ADR-022 §4).
4. **Usage and alerts:** `ai_usage` gains `user_id` and `connection_owner` (`account` | `member`); budget alerts per account as today;
   an invalid or out-of-credit organization key alerts the owner and admins (EC-198).
5. **Switch off (EC-199):** setting `member_keys_allowed = false` takes effect at the next resolution (no cache), own keys stay stored.
6. **Guide (US-111):** the connection screens get an Arabic and English step-by-step guide; data-transfer notices (RULE-012) per account.

## Consequences

- Positive: one function decides every AI call; another account's key cannot be read even by a bug; no platform key exists to misuse.
- Negative / trade-offs: one more lookup per reply (cached for the duration of a turn).
- Follow-ups: C4 builds it; TC-416..TC-420 and the two-account harness cover it.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**). Owner decision 9: AI connections use **customers' own API keys only** (RULE-113 unchanged).
Anthropic does not allow third-party products to use Claude subscription logins, so Claude stays API-key only. OpenAI's "Sign in with
ChatGPT" for third-party apps is a limited partner programme today: a **possible future option**, not designed in Wave C. Provider web
search runs on the same resolved key and is billed to it ([ADR-041](ADR-041-web-search-modes-and-limits.md)).

## Amendment (CR-022, 2026-12-24, proposed)

Point 3 changes: the platform now has own AI connections for agent tests and the platform workspace, in `platform.ai_connection`. Customer code cannot read them: `msq_app`, `msq_system` and `msq_global` have no grant. `resolveConnection()` does not change, and no provider key is ever an environment variable ([ADR-043](ADR-043-full-admin-portal.md) §3).
