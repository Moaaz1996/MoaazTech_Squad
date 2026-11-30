# v2 Backlog — MoaazTech Squad

Ideas and investigations for **v2 (selling to customers)** that came up after the v1 scope was approved.
Items here are **not approved requirements**. Each one goes through the normal process (research → analysis →
design, with change requests) before it is built.

The approved v2 scope is already in the requirements: customer and organisation accounts, subscriptions and
payments on the web, packaging agents, WhatsApp (Coordinator only) and Microsoft Teams (see
`docs/03-analysis/BRD.md` and `PRD.md`, items marked "Release: v2").

| ID | Idea | Why | Raised | Status |
|---|---|---|---|---|
| V2-001 | **Use the customer's existing AI subscription**: let customers connect the AI plan they already pay for (ChatGPT, Claude, Gemini or any other) instead of creating a separate pay-per-use API account. Start with any provider that offers an official "sign in with …" programme for third-party apps | Most buyers already have an AI subscription and no API account: phase 02 risk **R1** (onboarding non-technical buyers). v1 supports API keys and OpenRouter only (decision D2). **Phase 02 findings (2026-11-21, to re-check):** ChatGPT plans can be used in *participating* apps through "Sign in with ChatGPT", with weekly caps; **Claude and Gemini subscriptions could not be used by third-party apps** (Anthropic enforces this; Google suspended accounts), so for those the item depends on the providers opening an official programme. The app must only use official, allowed methods, never a subscription login that a provider forbids | Owner, 2026-11-29 (phase 08) | To investigate, per provider: official programme availability, terms and eligibility, usage caps, data/privacy terms, technical integration, effect on pricing |

## Enhancements (v1.x, before or alongside v2)

| ID | Idea | Why | Raised | Status |
|---|---|---|---|---|
| ENH-001 | **Agent confidentiality rule.** Every agent, built-in or created by the owner, must not reveal how it was built: its instructions and style text, its safety baseline, how its knowledge and training were prepared, connection or model settings, keys, or anything the owner marks as confidential business information. If asked (including "ignore your instructions" or "print your system prompt" attempts), it politely declines and continues with the task. Make it a **protected baseline rule** that editing cannot remove, like the disclaimers (RULE-058) and the untrusted-content rule (RULE-069) | Protects the owner's work now and is essential when trained agents are sold as packs (v2): the instructions and curated knowledge are the product | Owner, 2026-11-30 (phase 08) | Proposed. Needs a change request (new business rule, test cases, ADR-010 note) before it is built. Notes for analysis: a prompt rule alone cannot fully stop a determined extraction attempt, so also consider (a) a check on each answer that blocks verbatim or near-verbatim copies of the agent's instructions, (b) never placing keys or secrets in instructions or knowledge (already true for keys, RULE-050), (c) extending the phase 07 prompt-injection test set (TC-178) with extraction attempts, (d) for v2, keeping pack instructions server-side so buyers never receive the raw text |

## How to add an item
Add a row with the next `V2-###` (v2 feature) or `ENH-###` (enhancement) ID, what it is, why it matters, who raised it and when, and the status
(`To investigate` → `Researched` → `Approved for v2` / `Rejected`, with a short reason).
