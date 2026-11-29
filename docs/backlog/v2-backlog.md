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

## How to add an item
Add a row with the next `V2-###` ID, what it is, why it matters, who raised it and when, and the status
(`To investigate` → `Researched` → `Approved for v2` / `Rejected`, with a short reason).
