# Impact Analysis — MoaazTech Squad (v1, with v2 outlook)

> Based on the [BRD](BRD.md), [PRD](PRD.md), Idea Brief v0.4 and Market Research. This is a new product, so
> "impact" means what changes for the owner and the outside parties, and what must be managed.
> Levels: H = high, M = medium, L = low. **(P)** = proposed default, **confirmed by the owner on 2026-11-21**.

## 1. Impact summary
| Area | Impact | Level (H/M/L) | Notes / actions |
|---|---|---|---|
| End users (owner) | One place replaces several chatbots, notes, reminder and meeting tools. New habits needed: @mentions, reviewing the daily report, rating answers. Set-up effort: AI key/OpenRouter, knowledge loading, channel linking | H | Setup wizard ≤ 15 min (NFR-017); one-tap ratings; daily report is the single review moment; KB proposals expire after 7 days (P) so the backlog never grows |
| Operations / support | Owner is the only operator: keys, channel numbers, WhatsApp templates, budgets, failed-run alerts. No support team | M | Clear alerts for provider errors and failed runs (RULE-028, RULE-052); notification centre shows failures (FR-041); phase 09 runbook |
| Business processes | New to-be processes P-01..P-09: expert Q&A, KB curation, tracking, reminders, meetings/MoM, channel handling, training, deletion | H | See [process-diagrams.md](process-diagrams.md). Meeting process adds a consent step (RULE-033) |
| Data (new data) | New personal and possibly confidential data: chats, uploaded employer/client documents, KB, meeting audio and transcripts (third-party voices), notes, tasks, channel identifiers, AI keys | H | Encryption at rest/in transit (NFR-004); retention: chats 365 days (P), audio 30 days (P), Trash 30 days (P); export and delete everything; no migration (new product) |
| Integrations / third parties | AI providers/OpenRouter, web search, speech-to-text, email, WhatsApp (Meta), Telegram, Microsoft Teams | H | All terms and costs verified in phase 04 (NFR-019). Expert access on Telegram/Teams off until verified (RULE-043). Provider-neutral design (NFR-016) |
| Legal / compliance / privacy | PDPL applies strictly (confidential documents, meeting participants); sending content to AI providers outside KSA is a cross-border transfer; CMA rule on investment advice; Meta's AI-assistant ban; Telegram/Teams terms | H | Data-transfer notice (RULE-012); query minimisation (RULE-013); consent (RULE-033); disclaimers (RULE-058); securities restriction (RULE-059); WhatsApp Coordinator-only (RULE-039); processor list (NFR-007) |
| Security | Attack surface: sign-in, stored API keys, public bot endpoints (WhatsApp/Telegram/Teams), prompt injection via web pages and files | H | Second factor and lockout (RULE-065, RULE-066); secrets handling (RULE-050); channel linking codes (RULE-042); injection rule (RULE-069); phase 07 review |
| Cost (build + run) | Build: large v1 scope (57 stories, 3 messaging channels). Run: near zero target; WhatsApp ≈ $1–3/month (Research §9.1); owner's AI usage paid separately and driven by tokens | M | NFR-011 target ≤ $10/month incl. WhatsApp (P); token rules (RULE-003, RULE-004, RULE-015, RULE-053, RULE-070); WhatsApp cap 10 templates/day (P); budget alerts (RULE-054); build order in PRD §10 to deliver value early |
| Training / change management | Owner must learn mention syntax, KB curation and training; knowledge loading takes time (Research §6 low-score moment) | M | Mention autocomplete; in-app guidance; bulk knowledge upload; dashboard to show progress |
| v2 outlook (selling) | Multi-customer data, payments, PDPL processor role, GDPR, PCI DSS, e-invoicing, Telegram one-bot-for-all, Teams admin install | H (later) | Kept at BR/FR level (BR-030..BR-039, FR-080..FR-094). v1 must not block v2 (NFR-016). Separate v2 analysis after the go decision |

## 2. Risk register
Probability and impact: 1 (low) – 3 (high). Score = probability × impact.

| ID | Risk | Probability | Impact | Score | Mitigation | Owner |
|---|---|---|---|---|---|---|
| R-01 | Meta restricts the WhatsApp number because it sees the platform as a general-purpose AI assistant (Research RK1, Brief R5) | 2 | 3 | 6 | WhatsApp limited to Coordinator functions (RULE-039); expert questions redirected; other channels carry expert chat; review Meta terms in phase 04 | Owner / solution-architect |
| R-02 | Telegram or Teams terms do not allow expert AI chat, or the owner's Microsoft 365 blocks custom apps (Brief R6, R7) | 2 | 2 | 4 | Expert access per channel off by default (RULE-043); Coordinator-only fallback; Teams moves to v2 if blocked (AS-3, PQ-5) | solution-architect |
| R-03 | Confidential employer/client data is transferred outside KSA via AI provider or hosting (Research RK6) | 2 | 3 | 6 | Notice and acknowledgement (RULE-012); minimal data to search (RULE-013); provider no-training settings (RULE-061); hosting/provider region considered in phase 04; delete everything (RULE-062) | Owner / solution-architect |
| R-04 | Wrong legal, financial or HR information is relied on; unlicensed investment advice (Research RK5) | 2 | 3 | 6 | Disclaimers (RULE-058); no securities picks (RULE-059); sourced regulations (RULE-060); cross-check mode (RULE-004); corrections (RULE-048) | Owner |
| R-05 | AI token costs grow (multi-agent discussions, long threads, scheduled tasks) | 2 | 2 | 4 | 4-agent confirmation (RULE-003); ≤ 3 rounds (RULE-004); ≤ 5 lookups (RULE-015); last 20 messages + summary (RULE-070); light model (RULE-053); budget alerts/hard stop (RULE-054) | Owner |
| R-06 | Prompt injection in web pages or files leads to data leakage or unwanted actions (Research RK9) | 2 | 3 | 6 | Untrusted-content rule (RULE-069); no external actions in v1; injection test set (TC-178); phase 07 review | security-reviewer |
| R-07 | Recording meetings without proper consent breaches PDPL or workplace rules | 2 | 3 | 6 | Consent gate stored with time (RULE-033); audio auto-deleted after 30 days (P) (RULE-036) | Owner |
| R-08 | Free tiers or WhatsApp pricing change and running cost rises (Research RK2) | 2 | 1 | 2 | Template cap (RULE-041); prefer in-app/email; phase 04 cost estimate; monitor in phase 09 | Owner |
| R-09 | AI provider changes terms (e.g. restricts keys in third-party apps) or has outages (Research RK4) | 1 | 3 | 3 | Two connection methods (RULE-049); optional backup connection (RULE-052); provider-neutral design (NFR-016) | solution-architect |
| R-10 | Arabic (Gulf/Saudi) voice transcription quality is poor | 2 | 2 | 4 | Transcript always editable before sending (RULE-010); accuracy test (NFR-018, TC-180); choose service in phase 04 with Arabic tests | solution-architect |
| R-11 | v1 scope is too large for the timeline (3 messaging channels, meetings, scheduling, training) | 3 | 2 | 6 | Build order in PRD §10; Should items deferrable (FR-004, FR-024, FR-039, FR-052, FR-056, FR-067); channels last; owner can move items to v1.x | Owner |
| R-12 | KB becomes stale or contradictory (changing regulations) (Research RK10) | 2 | 2 | 4 | Valid-until and stale flags (RULE-019); duplicate/conflict checks (RULE-020); tracking tasks for SAMA/CMA | Owner |
| R-13 | Unauthorised access to the owner account or bots | 1 | 3 | 3 | Second factor, lockout, idle timeout (RULE-065, RULE-066); one-time linking codes (RULE-042); activity log (FR-067) | security-reviewer |
| R-14 | Proposed defaults (P) do not match the owner's real needs | 2 | 1 | 2 | All (P) values listed for owner decision before merge; values are settings where practical | Owner |
| R-15 | v2 commercial demand is unproven (Brief A3, Research RK8) | 2 | 3 | 6 | v2 only after the owner's go decision; buyer interviews before building payments (Research §7.3) | Owner |

## 3. Dependencies & assumptions
- Dependencies: see [BRD §10](BRD.md#10-dependencies) (AI provider/OpenRouter, web search, speech-to-text, email,
  WhatsApp, Telegram, Teams, phase 04 terms and cost checks).
- Assumptions: see [BRD §8](BRD.md#8-assumptions) (AS-1..AS-6), notably that platform terms allow the planned
  channel use (AS-3) and that the owner has the right to upload documents and record meetings (AS-2).

## 4. Open questions
| # | Question | Status |
|---|---|---|
| IQ-1 | Does the owner accept the residual WhatsApp policy risk (R-01) with Coordinator-only use? (D1 says yes; confirm still valid) | Open |
| IQ-2 | Should the owner's employer's rules on recording and on using external AI tools be checked before uploading employer documents? (Owner responsibility, AS-2) | Open |
| IQ-3 | If the v1 scope is too large (R-11), which channel should be built first: Telegram, Teams or WhatsApp? Proposed: WhatsApp (already decided as required), then Telegram, then Teams | Open |
