# ADR-043 — Full admin portal: platform totals, the platform's own AI connections, agent test

| Field | Value |
|---|---|
| Status | **Proposed** (CR-022, 2026-12-24); accepted when CR-022 is merged. Amends [ADR-027](ADR-027-platform-staff-and-audit.md) (what staff see), [ADR-029](ADR-029-agent-catalogue.md) (test before publishing) and [ADR-031](ADR-031-ai-key-resolution.md) ("no platform AI keys exist") |
| Date | 2026-12-24 |
| Deciders | The owner (decisions of 2026-12-24, 16:14 and 16:18 UTC), solution-architect |
| Related | RULE-141..RULE-144, RULE-113..RULE-117; FR-155..FR-159; EC-264..EC-272; US-138..US-141; API-233..API-239; SEC-092, SEC-093; ADR-010, ADR-014, ADR-022, ADR-027, ADR-029, ADR-031, ADR-038, ADR-042 |

## Context

The approved portal (CR-019, CR-020) is a set of staff pages without a start page. The owner wants it to look and work like the user app,
with numbers of the whole platform, Agents, AI connections and the features a user has. ADR-031 kept RULE-113 safe by having no
platform AI key at all. Testing an agent in the portal needs one, so the guarantee must hold in another way.

## Options considered: where the platform's AI key is kept

| Criterion (weight) | A. **Own table in the `platform` schema, readable only by the staff database role** | B. The owner's customer account (account 1) and its key | C. A provider key in an environment variable |
|---|---|---|---|
| RULE-113: impossible to use for customers (×3) | 5: `msq_app` and `msq_system` have no grant | 2: staff code would read a customer account's secret | 1: every process has it |
| Staff and customers stay separate, ADR-042 (×2) | 5 | 1 | 4 |
| The owner changes it alone, in the portal (×2) | 5 | 4 | 1: needs a deployment |
| Effort (×1) | 3 | 4 | 5 |
| **Weighted score** | **4.8** | 2.5 | 2.3 |

## Decision

We will use **Option A**.

### 1. Portal shell

The portal uses the components and design tokens of the user app (side menu, top bar, drawer on a phone, light and dark, both languages).
Its menu is a separate list with a permission per item. The server decides again on every page and endpoint; a hidden item is not a
protection. An item is added in the slice that builds its page, so there are no dead links.

### 2. Platform totals

- One `security definer` function `staff_view.platform_totals(p_staff uuid, p_time_zone text) returns jsonb`, executable only by `msq_staff`.
  It reads the staff member's role and permissions itself first and adds **only the groups the permissions allow**: `accounts.view` → users,
  accounts, trials, new users per day; `usage.view` → answers and most used agents; `errors.view` → failed answers. `msq_staff` still has
  no grant on content tables; the function returns counts and catalogue agent names only.
- Agents with `visibility = 'restricted'`, deleted agents and agents outside the catalogue are added up as "other".
- The time zone must be one the database knows (`pg_timezone_names`), otherwise UTC. A partial index on `message (created_at) where
  author_type = 'agent'` serves the answer counts; the function has a statement timeout of 3 seconds (P).
- Each group is read on its own, so one failure gives `null` for that group (EC-265). The answer is kept in the server's memory for 60
  seconds (P) per permission set and time zone, and is sent with `Cache-Control: no-store`.
- Opening the dashboard shows no single account, so it is not written to the audit log (P). Opening an entry of "Needs your attention" is
  logged by its page, as today.

### 3. The platform's own AI connections

- Table `platform.ai_connection`: one row per `role` (`primary`, `backup`), purpose chat only (P); provider, label, `key_last4`, status,
  `tested_at`, optional base address, and the key sealed with the envelope encryption of ADR-014 (`ciphertext`, `iv`, `wrapped_dek`,
  `kek_version`; associated data `platform_ai:<id>`, so a sealed customer key cannot be put in its place, and the other way round).
- **No grant for `msq_app`, `msq_system` and `msq_global`.** `msq_staff` reads and writes it only through definer functions that check the
  staff member again: the platform owner for changes, `catalogue.manage` or the platform owner for a call.
- Code: `src/modules/platform-ai` is used only by the admin host. A lint rule forbids importing it from the user app, its jobs and
  Telegram. `resolveConnection()` of ADR-031 does not change and never sees this table. Point 3 of ADR-031 now reads: no provider key in
  the environment, and the platform's own key is **unreachable for customer code by database grants**.
- Changes need a fresh re-authentication (API-201), the platform-owner check of ADR-027 and an audit entry (`platform_ai.change`,
  provider and role only). A key is stored only after a passing test (RULE-051). Base addresses follow the address checks of ADR-010.
- Customers' connections: `staff_view.ai_connection_totals(p_staff)` returns counts per provider and state, and accounts without a connection.
  It returns no account id and no last 4 characters.

### 4. Agent test

- API-239 takes the whole short conversation from the browser (at most 20 messages), builds the prompt from the chosen catalogue version
  and its expertise knowledge, calls the platform's connection (backup after the error classes of RULE-052) and returns the answer.
- **No tools are offered to the model**, no web search, no customer data, no memory. The text is not written to a table, a log or an
  error report.
- `platform.agent_test_usage` keeps staff id, agent, version, model, tokens and cost. A row is reserved **before** the call under a lock
  on the day's counter, so parallel requests cannot pass the 200 a day (P). A call ends after 60 seconds (P).
- The version number is fixed by the request, so a change or a publish during a test does not matter (EC-270).

### 5. Workspace (last part of the portal)

FR-159 is approved as a wish. Its design is **not** part of this ADR: the user app's tables belong to customer accounts and logins, and a
staff identity is neither (ADR-042). An own change request compares the ways after OQ-32 is answered. Nothing built before may
depend on it.

## Consequences

- Positive: the owner sees the platform at a glance; agents are tested before customers get them; RULE-113 is enforced by the database.
- Negative / trade-offs: the platform has a provider key to protect and to pay for (R-42); the totals read large tables, so they must be
  measured with real volumes before production.
- Follow-ups: Agents needs the catalogue migration of CR-020 (slice C5, M6), which is therefore built now and not later. From that moment
  customers use the catalogue agents and cannot create or change own agents (RULE-114, owner decision Q-4).

## Amendment (CR-023, 2026-12-24, proposed)

§4: the test reads the expertise knowledge that belongs to the chosen version ([ADR-044](ADR-044-agents-per-plan-and-expertise.md) §3, §4). Part B of the portal also has the Plans page.

## Amendment (CR-028, 2026-12-26, proposed)

§5: the design of the workspace is in [ADR-045](ADR-045-platform-workspace.md).
