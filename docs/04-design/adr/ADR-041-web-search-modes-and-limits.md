# ADR-041 — Web search per agent: three modes, platform-search limits per plan, add-on packs, usage page

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3, 2026-12-18); accepted when CR-020 is merged. Amends [ADR-009](ADR-009-web-search.md) for Wave C; answers CR-020 Q-4 (owner decision 10 of 2026-12-18) |
| Date | 2026-12-18 |
| Deciders | The owner (decision 10 of 2026-12-18; D-R1, Q-8 and Q-9 answered 2026-12-18, revision 3b), solution-architect |
| Related | RULE-013, RULE-014, RULE-015, RULE-069, RULE-113, RULE-124 (changed by CR-020 rev 3), RULE-131 (new, CR-020 rev 3), RULE-135 (add-ons, rev 3b), RULE-012; FR-017..FR-019, FR-145 (new), FR-149 (rev 3b); SEC-078, SEC-083; NFR-016; ADR-009, ADR-010, ADR-031, ADR-040 |

## Context

Owner decision 10 (2026-12-18): web search is a **per-agent setting** with three modes:

- **Off.**
- **Provider search** — the AI provider's own web search tool, billed to the **customer's** AI key; only when the provider and model
  support it.
- **Platform search** — the platform's search service (**Tavily**), paid by the platform owner; customers pay the owner through their plan.

A **new agent is on by default**: provider search when supported, otherwise platform search. The account owner (individual) or an
organization owner / admin can switch it off per agent. Each plan has a **monthly platform-search limit** set by the owner (pilot cap
**300 per account per month**) plus **add-on search packs**. When the limit is reached the agent **keeps answering without platform
search** and the user sees a clear message. A usage page shows searches used against the limit; the owner sees usage across accounts. UI
text defines: **"One search = one web lookup an agent makes. Answers from knowledge files or from the AI itself don't count."** The search
provider stays behind an adapter (Brave possible later). AI connections use only customers' own API keys (RULE-113; owner decision 9).

Facts checked (Context7, 2026-12-18):

- **Claude API** web search tool (`web_search_20250305`, `max_uses`): US$10 per 1,000 searches plus tokens; a failed search is not billed;
  support per model is reported by the Models API (`capabilities.server_tools.web_search.supported`); an organization admin can turn it
  off (the request then fails with `400`) (`/websites/platform_claude_en`).
- **OpenAI Responses API** hosted `web_search` tool: US$10 per 1,000 calls plus search content tokens for current models (`web_search_preview`
  for older models: US$25 per 1,000); the response carries `web_search_call` items and URL annotations (`/websites/developers_openai_api`).
- **Tavily:** basic search = 1 credit; pay-as-you-go US$0.008 per credit; monthly plans US$0.0075–0.005 per credit; 1,000 free credits a
  month (`/websites/tavily`).

## Options considered

| Criterion (weight) | A. **Mode per agent; atomic monthly counter per account for platform searches; packs consumed after the plan allowance** | B. Platform search only, unlimited during the pilot | C. Customers bring their own search key |
|---|---|---|---|
| Fit to decision 10 (×3) | 5 | 1 | 1 |
| Owner's cost bounded (×3) | 5: hard monthly cap per account | 1 | 5 |
| Customer effort (×2) | 5: works by default | 5 | 2 |
| Effort (×1) | 3 | 5 | 3 |
| **Weighted score** | **4.8** | 2.6 | 2.6 |

## Decision

We will use **Option A**.

### 1. Mode per agent

`agent.web_search_mode text not null default 'auto' check (web_search_mode in ('auto','provider','platform','off'))` on the account's agent
row (ADR-029: a per-account setting, not catalogue content). The UI shows **three modes**; `auto` is how "On (default)" is stored for a new
agent and means **provider search when the agent's current connection and model support it, otherwise platform search**; the screen shows
which one applies now ("On – provider search" or "On – platform search"). Choosing a mode explicitly stores `provider`, `platform` or
`off`.

- Changed with API-211 (`PUT /account/agents/{agentId}/web-search`) by the individual account's owner or an organization's owner or admin
  (members cannot change it); audit in the account activity log.
- `provider` can be chosen only when the current connection and model support it (`422 WEB_SEARCH_MODE_UNSUPPORTED`). If the agent's model
  later changes to one without support, the agent behaves like `auto` and the agent page says so.
- **Support list** (in the model catalogue of ADR-010, per provider and model): Anthropic models where the Models API reports
  `web_search.supported`; OpenAI models that accept the Responses API `web_search` tool. Every other provider (OpenRouter, Google, Groq,
  …) has no provider search in Wave C (P; can be added per provider later). The flag is refreshed with the model list.
- Agents with search off never receive a search tool; tracking tasks (FR-029) use the mode of their agent.

### 2. One turn

- **Provider search:** the gateway (ADR-010) adds the provider's tool with **`max_uses = 5`** (Anthropic) or **`max_tool_calls = 5`**
  (OpenAI Responses API, shared by all built-in tools) (RULE-015) to the request made with the customer's key. RULE-015's 5 per reply is
  counted across **every model call of the turn** (tool loop), both modes together: the gateway lowers the limit of each further call to
  what is left and stops offering a search tool at 0 (SEC-078). Citations come from the provider's result blocks or URL annotations and are stored in `message_citation` as today
  (RULE-014). The searches are billed by the provider to the customer; the platform **counts** them for the usage page
  (`provider_used`), they never count against the plan limit.
- **Platform search:** the agent gets the existing `web_search(query)` tool; the gateway validates the query (RULE-013: ≤ 200 characters,
  no document / knowledge text, no keys), **reserves** one search (§3), then calls the search adapter (Tavily basic, 20 s, RULE-015). A
  failed or timed-out lookup is released (not counted). A Brave adapter exists from v1 and stays **off** in Wave C (P); a fallback retry of
  the same lookup counts once.
- **Limit reached:** the reservation fails → the tool returns "platform search limit reached" to the model, which answers without new
  web facts (RULE-014: no uncited web facts), and the reply carries the notice `systemCode = PLATFORM_SEARCH_LIMIT_REACHED`, shown as:
  "This account has used its web searches for this month. The answer was written without a web search. An admin can add a search pack."
  (Arabic and English). Further tool calls in the turn are refused without a call.
- **RULE-069 with provider search:** web content is untrusted in both modes. Because the provider runs the search inside the model call,
  the app cannot see the query before it is sent; the gateway therefore (a) **does not execute any state-changing tool call that comes
  after a provider search result in the same turn** (it is turned into the normal "please confirm" proposal or dropped, as for platform
  search today), and (b) relies on RULE-013 only for platform search. The customer's provider already receives the conversation (RULE-012);
  provider search adds the provider's search partner as a further processor of the customer's choice, listed in the processor list
  (API-013). (Flagged for the security reviewer, CR-020 §12.4.)
- **Security review (SEC-078):** "after a provider search result" means a result block of the provider's search in **any** model call of
  the turn so far (Anthropic `web_search_tool_result`, OpenAI `web_search_call`), not only in the same response. RULE-013 cannot be enforced
  for provider search: the model writes the query and the provider sends it to its search partner, so a query may contain conversation or
  knowledge text. **The owner accepted this on 2026-12-18 (D-R1 = yes, revision 3b):** RULE-013 is guaranteed only for platform search (BRD
  RULE-013 note). The agent instructions still tell the model to write short search queries without document, knowledge or personal
  text, and the per-account privacy / data-transfer notice of RULE-012 carries the owner's sentence: **"When provider search is used, your
  question may be sent to your AI provider's search service."** (Arabic text with the other Wave C texts; the lawyer checks the wording, Q-9.)

### 3. Counting and limits

- `account_search_usage` (account table area; written only by a definer function): `account_id`, `period_start` (first day of the UTC
  calendar month, P), `platform_used`, `provider_used`, `limit_reached_at`; PK `(account_id, period_start)`.
- `account_addon` (revision 3b, owner answer Q-8; was `account_search_pack`): `id`, `account_id`, `subscription_id`, `kind` (`searches` |
  `tasks`), `quantity` (searches 1..100,000; tasks 1..1,000), `remaining` (searches only; null for tasks), `price_amount_minor` (≥ 0),
  `price_currency` (ISO 4217), `granted_by`, `granted_at`, `expires_at` (= the end of the subscription's current plan period, ADR-040 §5a),
  `reason`. Given by staff with `accounts.limits` (API-208), who set the size and the price; a search add-on above 1,000 or a task add-on
  above 50 (P) only by the platform owner (SEC-079); paid manually until Wave D. **Unused add-ons expire with the plan period** (no
  12-month validity). A task add-on raises the active-task limit for the period (ADR-040 §5); a search add-on is consumed below.
- **Reservation is atomic:** one definer function `app.reserve_platform_search()` (for the active account context) locks the usage row
  (`select … for update`, transaction-level), compares `platform_used` with the plan's `platform_search_monthly_limit` (effective value,
  ADR-040 §5); if room, increments it; otherwise takes one from the oldest unexpired search add-on with `remaining > 0`; otherwise returns "limit
  reached". Concurrent turns can never exceed the cap. `app.release_platform_search()` undoes a reservation whose lookup failed.
- **No double spend (SEC-083):** the month's usage row is created race-free (`insert … on conflict (account_id, period_start) do nothing`,
  then `select … for update`); a search add-on is taken with a conditional update (`remaining = remaining - 1 where kind = 'searches' and remaining > 0
  and expires_at > now()`, oldest first) after the usage row lock, always in that order (no deadlock). Every reservation is a row
  (`ops.search_reservation`: `id`, `account_id`, `period_start`, `source` = `plan` or the add-on id, `state` = `reserved` | `used` |
  `released`, kept 90 days) and its id is passed to the adapter call; `app.release_platform_search(reservation_id)` changes `reserved` to
  `released` once (a second release, a retry or a release after the month changed does nothing more) and gives the search back to the same
  source and period, never below 0 and never to an expired add-on; a fallback retry of the same lookup uses the same reservation. Both
  functions are `security definer`, check `app.account_writable()` themselves (ADR-040 §2) and work only for the caller's account context.
  A test runs 50 concurrent reservations against a limit of 10 and double releases.
- An account without a live subscription has no agent calls at all (ADR-040 §3), so no searches.

### 4. Usage pages

- **Customer** (API-210 `GET /account/search-usage`; owner and admins of an organization, the individual account's owner): this month's
  platform searches used and the limit, add-on searches left and their expiry (the plan period end), provider searches (for information, billed by the provider),
  the reset date, and the definition text of one search.
- **Platform owner and staff with `usage.view`** (API-209 `GET /admin/search-usage`): per account and month, platform and provider
  searches, limit, add-ons, and accounts at or near the limit; totals for the owner's Tavily cost estimate (counts only, no queries, RULE-116).

### 5. Cost (estimate)

At the pilot cap every account can cost the owner at most 300 basic Tavily credits a month: about **US$1.50–2.40** at the listed credit
prices; 100 pilot accounts at the cap = 30,000 credits ≈ **US$170–240/month** (worst case; real use is expected to be lower). The owner
recovers it through plan prices (Wave D) and add-ons.

### 6. Future options (not in Wave C)

- **Brave** (or another provider) through the same adapter, chosen in settings.
- **"Sign in with ChatGPT"** for customers' OpenAI access is a limited partner programme today; possible later as an alternative to an
  API key. Anthropic does not allow third-party products to use Claude subscription logins, so Claude stays API-key only (owner decision 9).

## Consequences

- Positive: search works by default; the owner's search cost is capped per account and visible; customers who use Claude or OpenAI
  connections search at their own cost without using the platform cap.
- Negative / trade-offs: provider search queries cannot be checked against RULE-013 before they are sent (the customer's own provider
  receives them, but so does its search partner); a support list per model to maintain; a counter row per account and month.
- Follow-ups: C4 (AI keys) adds the support flags and provider tools; C5 the mode on agent rows and API-211; C3 the admin usage page and
  add-ons (API-208, API-209); API-210 with C5.
