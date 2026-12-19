# ADR-028 — The platform owner's knowledge access: owner-only by construction, reason first, logged before shown

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged. CR-020 revision 3d: the platform owner's staff identity has its own staff id ([ADR-042](ADR-042-separate-staff-identities.md)). **Legal dependency:** OQ-29 / R-39 (the lawyer confirms the wording and the access itself) |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect (security-reviewer reviews it in the CR-020 PR and in phase 07 of Wave C) |
| Related | RULE-130, RULE-115, RULE-116, RULE-117, RULE-126; FR-143, FR-144, FR-132; NFR-039; EC-226..EC-229; UC-043, US-123, US-124, P-24; Q-16; ADR-022, ADR-024, ADR-025, ADR-027 |

## Context

Owner decision Q-16 (2026-12-16) is the **only exception** to "staff never see content": **only the platform owner** may open a
customer's **knowledge items** (the knowledge page: knowledge files and items), **never** chats, files attached to chats, meetings or any
other content; he must enter a **reason**; **every access** goes to the staff audit log (who, when, account, items, reason), visible
**only to him**; customers get no per-access notice; one general sentence in the terms and privacy policy discloses it. The permission
**must be technically impossible to grant to any other role** (NFR-039: checked by a test on every build).

Knowledge content lives in the account's region (ADR-024), so it must be served from that region, and the global plane must know about
every access before it happens.

## Options considered

| Criterion (weight) | A. **Role-derived, single-use, item-scoped grant issued by the global plane, verified by a definer function in the region** | B. A normal permission `knowledge.read` given only to the owner | C. Temporary membership of the customer account |
|---|---|---|---|
| Impossible to give to anyone else (×3) | 5: no permission value exists; three independent locks (§2) | 1: a permission can be granted by mistake or by a bug | 0 |
| Knowledge only, never chats/attachments/meetings (×3) | 5: the regional function reads only `kb_item` and knowledge files | 3 | 0: a member sees chats he started… and every shared item |
| Logged before shown (×3) | 5 | 3 | 1 |
| Content stays in its region (×2) | 5: shown by the regional host | 4 | 4 |
| **Weighted score** | **5.0** | 2.6 | 1.0 |

## Decision

We will use **Option A**.

### 1. Flow (UC-043, P-24; sequence in api-sequence-diagrams.md)

1. In the admin portal the platform owner opens an account and presses "Open knowledge"; the portal asks for a **reason** (1..500
   characters after trimming; empty or blank → `422 REASON_REQUIRED`, EC-229).
2. **API-174 `POST /admin/knowledge-access`** (global): needs a **fresh re-authentication** (password + code, API-007,
   `X-Reauth-Token`; SEC-054), so a stolen session or a Google / Microsoft sign-in alone cannot open customers' knowledge; checks
   `platform.staff.role = 'platform_owner'` for the signed-in login
   **and** that this login's user id equals the configured `PLATFORM_OWNER_STAFF_ID`; anyone else → `403 FORBIDDEN`, entry
   `permission.refused` (EC-227). Then, in one global transaction: audit entry `knowledge.access_start` (account, region, reason,
   `outcome = done`) and a **grant** row `platform.knowledge_grant`: `id` (= the audit entry id), `user_id`, `account_id`, `region`,
   `expires_at = now() + 15 minutes (P)`, `revoked_at`. The grant is pushed to the account's region by a signed command
   (API-197 `staff.knowledge_grant`, ADR-024 §3), where it is stored in `staff_view.knowledge_grant` (written only by the command
   handler). The answer is a staff hand-off (ADR-025 §6) to `<region>.<domain>/staff/knowledge` for that grant.
3. On the regional host every knowledge request goes through **one definer function**
   `staff_view.knowledge_read(p_grant uuid, p_user uuid, p_account uuid, p_kind text, p_item uuid)` called by `msq_staff`, which:
   - finds the grant row in `staff_view.knowledge_grant` (not expired, not revoked, same account) and checks that `p_user` equals the
     grant's user **and** the single row of `staff_view.platform_owner` (the configured platform owner's user id, written only by a
     guarded migration step from `PLATFORM_OWNER_STAFF_ID`); the staff endpoint passes `p_user` from the regional staff session, never
     from the request, and refuses a `grantId` other than the grant whose hand-off opened that session (SEC-077);
   - accepts only `p_kind` in (`list`, `item`, `file`): `list` returns titles of `kb_item` and names of documents with
     `purpose = 'knowledge'` of that account; `item` returns one `kb_item`; `file` returns the metadata of one knowledge file and a
     5-minute signed download URL; **any other table is unreachable** (there is no code path; `msq_staff` has no grant on content
     tables, ADR-027). A chat attachment (`purpose = 'context'`), a message, a meeting or any other id → refused `content.refused`
     (EC-228);
   - is called by the staff endpoint **only after** the endpoint wrote the audit entry for this exact access to the global plane
     (`knowledge.list` / `knowledge.item_open` / `knowledge.file_open`, with `item_ids`, the grant id and the reason) through API-196
     (synchronous, 3 s); no entry, no content (fail closed).
4. Viewing never changes the customer's knowledge (read-only; EC-226). The customer gets no notice (owner decision).
5. Titles, texts and file names are customer input: they are rendered inertly and files are downloaded, never shown in the page
   (ADR-027 §2, SEC-066).

### 2. Why no other role can ever get it (three independent locks)

| Lock | Where | What a mistake elsewhere cannot change |
|---|---|---|
| **No permission value exists** | Global DB check constraint on `platform.staff.permissions` (ADR-027): the closed list has no knowledge entry; the platform owner's row must have empty permissions | No API, migration of permissions or admin screen can store "knowledge access" for anyone |
| **Exactly one platform owner, changeable only by a guarded script** | Global DB: unique partial index + trigger requiring `msq.platform_owner_change = on`; API-174 compares the login with `PLATFORM_OWNER_STAFF_ID` (environment) | A bug that writes `role = 'platform_owner'` on a second row fails; a changed role without the environment value still fails |
| **The region trusts only a grant pushed by the global plane for the configured owner** | Regional definer function: a grant row exists (written only by the signed command handler), not expired, same account, and the user equals both the grant's user and the regional `staff_view.platform_owner` row (set from the regional environment by a guarded migration step) | A stolen staff session of a sub-admin has no grant row for its user; a forged grant needs the global → region signing secret; a compromised global database alone cannot change the regional platform-owner row |

Changing who the platform owner is (for example selling the business) therefore needs a migration with the guard setting **and** a
change of `PLATFORM_OWNER_STAFF_ID` in the global and every regional environment: a deliberate operation by the repository owner, never
an app action.

### 3. Tests on every build (NFR-039)

- A sub-admin of each role, a customer admin and a made-up grant id are refused at API-174 and at the regional function; each refusal
  appears in the audit log.
- The permission list in code, in the OpenAPI enum and in the check constraint is compared: none contains a knowledge value.
- The regional function refuses a chat attachment id, a message id, a meeting id, an expired, revoked or other-region grant.
- 100 % of successful reads have a matching audit entry with a non-empty reason (count compare in the test).

### 4. Disclosure

FR-144 / US-124: the sign-up screen links the terms and privacy policy versions (`identity.terms_acceptance`), and those texts carry
the owner's general sentence (final text from the lawyer, OQ-29). The design adds no per-access notice (owner decision).

## Consequences

- Positive: the exception is narrow (knowledge only), deliberate (reason), visible to the owner (audit, logged before shown) and
  impossible to hand to anyone else by configuration, API or a single bug.
- Negative / trade-offs: one more command type and an environment value per cell; changing the platform owner is a manual
  operation; a global outage blocks the access (fail closed).
- Follow-ups: C3 builds it (after C1's roles); phase 07 reviews it; the lawyer's answer (OQ-29) is needed before production.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**). The three locks of §2 and "logged before shown" stay; no hidden or unlogged access is designed.

- **Scope (D-W4, owner decision 6, resolves SEC-076):** the platform owner — **only** the platform owner, never sub-admins or other staff
  — can open a customer's knowledge, **both private and shared items** (every `kb_item` and every knowledge `document` of the account,
  whatever its `share_scope`), and **never** chats, chat attachments, meetings or any other content. The private access log stays visible
  only to him; the terms and privacy policy keep the one general sentence decided in CR-019 (RULE-130).
- **One database, admin host:** API-174 runs on the admin host with the staff session (password + authenticator app code at most 2 hours old, revision 3b) **and** a fresh
  re-authentication (API-201, SEC-054). The grant row is written to `platform.knowledge_grant` in the same transaction as the audit entry
  and is bound to the staff session that created it (`staff_session_id`); there is no command to a region and no hand-off. The definer
  function `staff_view.knowledge_read()` checks the grant (not expired, not revoked, same account, same staff session), the platform-owner
  row and `PLATFORM_OWNER_STAFF_ID`, and is called only after the per-access audit entry was inserted. API-174 returns the `grantId` and
  its expiry; API-175..API-177 are admin-host endpoints that take it (SEC-077 a).
- **Lock 3 in one database:** the separate regional `staff_view.platform_owner` row stays (written only by the guarded migration step from
  the environment value), so a bug in the `platform.staff` table alone still gives no knowledge access.

## Amendment (CR-020 revision 3d, 2026-12-18, proposed): staff id instead of user id

Status unchanged (**Proposed**). Staff are separate identities ([ADR-042](ADR-042-separate-staff-identities.md)). Every check above that
compares "the signed-in login's user id" compares the **staff id** of the staff session (`platform.staff_session.staff_id`) with
`platform.staff.role = 'platform_owner'` and with **`PLATFORM_OWNER_STAFF_ID`** (was `PLATFORM_OWNER_USER_ID`); `knowledge_grant.user_id`
becomes `staff_id`, the function parameter `p_user` becomes `p_staff`, and `staff_view.platform_owner` holds the staff id. The platform
owner's customer login (account 1) gives no knowledge access and is never checked here. The locks, the reason, the audit-first rule and the
15-minute grant are unchanged.
