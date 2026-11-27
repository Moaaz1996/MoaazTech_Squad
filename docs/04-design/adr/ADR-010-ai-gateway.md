# ADR-010 — AI gateway: in-app ModelGateway on the open-source AI SDK, BYO connections, fallback and budgets

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-006 (2026-11-27), see the amendments at the end |
| Deciders | The owner, solution-architect |
| Related | FR-004, FR-012, FR-021, FR-053..FR-056, FR-066, NFR-005, NFR-006, NFR-012, NFR-016, RULE-049..RULE-054, RULE-061, RULE-069, RULE-070 |

## Context
Agents must work with the owner's own Claude, GPT, Gemini or other keys, or OpenRouter (RULE-049); never chat-subscription
logins. Requirements: test before saving (RULE-051); error handling and optional backup connection (RULE-052); a light
model for simple jobs (RULE-053); ≤ 8,000 input tokens average per single-agent reply (NFR-012); budget alerts and hard stop
(RULE-054); no-training settings where offered (RULE-061); prompt-injection isolation (RULE-069); adding a provider must not
change any agent (NFR-016).

## Options considered
| Criterion (weight) | In-app gateway on AI SDK | Self-hosted LiteLLM proxy | OpenRouter only |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 5 | 3 |
| Cost at launch / at scale (×2) | 5 | 2 | 5 |
| Time to market (×2) | 5 | 3 | 5 |
| Team skills / hiring (×2) | 4 | 3 | 4 |
| Security & compliance (×3) | 5 | 4 | 3 |
| Lock-in / portability (×1) | 4 | 4 | 1 |
| Ecosystem & maturity (×1) | 4 | 4 | 4 |
| **Weighted score** (max 70) | **66** | **51** | **51** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will build a **`ModelGateway`** module with one interface (`generate`, `stream`, `transcribe`, `embed`, `listModels`,
`test`) implemented with the **AI SDK** library (`ai` package plus provider packages for Anthropic, OpenAI, Google,
OpenRouter, and OpenAI-compatible endpoints such as Groq). **No hosted AI gateway service is used**, so no extra party sees prompts. Supported models are named generically in settings
(Claude, GPT, Gemini, models via OpenRouter); the model list is fetched from each connection.

**Connections** (`ai_connection`): purpose `chat | speech | embedding`, role `primary | backup`, provider, encrypted key
(ADR-014). OpenRouter uses the **OAuth PKCE** flow (`API-016/017`); the returned key is stored like any other.

**Call policy (RULE-052):** invalid/revoked key → mark connection `invalid`, alert, no retry; out of credit → alert, no retry;
429/timeout → up to 3 retries with jittered back-off within 60 s total; then, if a backup exists, the backup connection is
tried once; partial stream → keep text, mark `incomplete`, offer retry.

**Context budget (RULE-070, NFR-012):** system = safety baseline (protected, RULE-047) + agent instructions (≤ 8,000 chars ≈ 2,000 tokens)
+ ≤ 6 KB items (≤ 2,000 tokens) + running thread summary (≤ 600 tokens) + last ≤ 20 messages trimmed to fit the remaining
budget + documents as retrieved chunks (≤ 1,500 tokens) + current message. A token estimator trims before sending; the
target is 6,000 tokens average, hard cap 8,000 for single-agent replies (discussion rounds pass earlier replies as summaries).
The running summary is refreshed by the light model every 10 messages.

**Untrusted content:** web results and document text go inside clearly delimited data blocks with an instruction that they
are information only; turns that include untrusted content cannot call state-changing tools (`propose_task`, `propose_reminder` remain
*proposals* the owner confirms anyway).

**Metering:** every call records `inputTokens`/`outputTokens`, model, agent, job kind into `ai_usage`, with an estimated cost
from an owner-editable price table (USD micro-units). Budget checks run **before** scheduled AI work: at 100 % with hard stop
on, scheduled tasks and the daily-report AI summary are skipped (reminders never stop, RULE-054).

**No-training:** the settings page shows each provider's data-use policy link; for OpenRouter we instruct the owner to disable
providers that train on prompts in the OpenRouter privacy settings (setting name to be verified at build time).

## Consequences
- Positive:
- Provider-agnostic, testable with a fake provider; one place for retries, budgets and token limits.
- Negative / trade-offs:
- We must keep provider packages updated; model capabilities differ (tool calling, audio).
- Follow-ups:
- Phase 05: provider contract tests with recorded fixtures; injection test set (NFR-006, ≥ 10 cases) in phase 07.

## Amendment (CR-005, 2026-11-27): Tools, model lists and metering as built

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **Tools** (DEV-37, DEV-60, DEV-75): the only tool during a reply is the read-only `web_search`. KB items are retrieved
  automatically for every reply (top 6 in scope) instead of a `kb_search` tool, and there are **no `propose_*` tools**:
  reminders and tracking tasks from chat are recognised by deterministic parsers in the composer and confirmed on a card
  (owner decision on DEV-60, 2026-11-23); chat knowledge reaches the KB through corrections, uploads and the daily report.
- **Model lists** are cached for 1 hour per connection in `ops.model_list_cache` (DEV-17). An agent without an assigned
  model uses the first model its connection lists (DEV-30).
- **Speech** uses a separate `SpeechGateway` with the same retry rules (DEV-57). Speech-to-text is metered in
  `ai_usage.audio_seconds` with a per-minute price and counts in a **USD** budget only, not in a token budget (DEV-92;
  owner decision OQ-14 c, 2026-11-27). The usage month is the owner's local month (DEV-93).
- **Discussions**: earlier answers are passed as excerpts of up to 1,500 characters; one review round (owner decision OQ-6,
  2026-11-22).
- **Image capability** (DEV-33) is decided from provider and model id; unknown models count as unable (RULE-073).

Approval: accepted by the owner with slices 2–9; OQ-6 and OQ-14 c are explicit owner decisions.

## Amendment (CR-006, 2026-11-27): Cost of a call when the owner has no price for the model
Phase 06 code review (DEF-006, DEV-97) found that without an owner price-table entry every call was metered at US$0, so a
budget in US dollars could never alert. The owner decided on 2026-11-27 to fix it in phase 06 (PR #21).

The cost stored in `ai_usage.cost_micros_usd` for each call is now chosen in this order:
1. the owner's price for the model: a price set for that connection first, then a price set for every connection;
2. otherwise, the cost the provider reports for the call (OpenRouter returns it as `usage.cost` in US dollars on the final
   stream chunk), added up across the steps of a reply;
3. otherwise, 0, as before.

No stored fields changed. Budget alerts at 80 % and 100 % and the hard stop (RULE-054) now work with no price table for
OpenRouter connections. Direct provider keys that report no cost still need a price-table entry for a dollar budget.
