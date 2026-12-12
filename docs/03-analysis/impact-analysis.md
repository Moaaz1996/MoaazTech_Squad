# Impact Analysis — MoaazTech Squad (v1, with v2 outlook)

> Based on the [BRD](BRD.md), [PRD](PRD.md), Idea Brief v0.4 and Market Research. This is a new product, so
> "impact" means what changes for the owner and the outside parties, and what must be managed.
> Levels: H = high, M = medium, L = low. **(P)** = proposed default, **confirmed by the owner on 2026-11-21**.

## 1. Impact summary
| Area | Impact | Level (H/M/L) | Notes / actions |
|---|---|---|---|
| End users (owner) | One place replaces several chatbots, notes, reminder and meeting tools. New habits needed: @mentions, reviewing the daily report, rating answers. Set-up effort: AI key/OpenRouter, knowledge loading, channel linking | H | Setup wizard ≤ 15 min (NFR-017); one-tap ratings; daily report is the single review moment; KB proposals expire after 7 days (P) so the backlog never grows |
| Operations / support | Owner is the only operator: keys, the Telegram bot, budgets, failed-run alerts. No support team | M | Clear alerts for provider errors and failed runs (RULE-028, RULE-052); notification centre shows failures (FR-041); phase 09 runbook |
| Business processes | New to-be processes P-01..P-09: expert Q&A, KB curation, tracking, reminders, meetings/MoM, channel handling, training, deletion | H | See [process-diagrams.md](process-diagrams.md). Meeting process adds a consent step (RULE-033) |
| Data (new data) | New personal and possibly confidential data: chats, uploaded employer/client documents, KB, meeting audio and transcripts (third-party voices), notes, tasks, channel identifiers, AI keys | H | Encryption at rest/in transit (NFR-004); retention: chats 365 days (P), audio 30 days (P), Trash 30 days (P); export and delete everything; no migration (new product) |
| Integrations / third parties | v1: AI providers/OpenRouter, web search, speech-to-text, email, Telegram. WhatsApp (Meta) and Microsoft Teams moved to v2 (owner decision 2026-11-21) | H | All terms and costs verified in phase 04 (NFR-019). Expert access on Telegram off until verified (RULE-043). Provider-neutral design (NFR-016) |
| Legal / compliance / privacy | PDPL applies strictly (confidential documents, meeting participants); sending content to AI providers outside KSA is a cross-border transfer; CMA rule on investment advice; Telegram terms. (Meta's WhatsApp AI-assistant ban and Teams terms now matter only for v2) | H | Data-transfer notice (RULE-012); query minimisation (RULE-013); consent (RULE-033); disclaimers (RULE-058); securities restriction (RULE-059); Telegram expert access off by default (RULE-043); processor list (NFR-007) |
| Security | Attack surface: sign-in, stored API keys, the public Telegram bot endpoint, prompt injection via web pages and files | H | Second factor and lockout (RULE-065, RULE-066); secrets handling (RULE-050); channel linking codes (RULE-042); injection rule (RULE-069); phase 07 review |
| Cost (build + run) | Build: v1 scope of 55 stories with one messaging channel (Telegram). Run: near zero target; no WhatsApp messaging cost in v1; owner's AI usage paid separately and driven by tokens | M | NFR-011 target ≤ $10/month (P); token rules (RULE-003, RULE-004, RULE-015, RULE-053, RULE-070); budget alerts (RULE-054); build order in PRD §10 to deliver value early |
| Training / change management | Owner must learn mention syntax, KB curation and training; knowledge loading takes time (Research §6 low-score moment) | M | Mention autocomplete; in-app guidance; bulk knowledge upload; dashboard to show progress |
| Knowledge model (CR-009, 2026-12-04) | Files are split into **knowledge files** (Knowledge page, agent access per file, unique names with Replace or Cancel) and **chat attachments** (one conversation, deleted with it). Agents ask in the chat when the owner's statement repeats or contradicts what they know. Existing staging files and items are moved to the new model by one migration | M | One Knowledge page with three tabs; migration applied to staging by hand with owner approval; decisions D-1..D-10 in [CR-009](../change-requests/CR-009-knowledge-model.md) §7 |
| Voice input language (CR-015, 2026-12-11) | Every microphone button gets an Arabic / English choice independent of the app language, remembered on the device; Arabic clips carry a vocabulary hint (agent names, role titles, the owner's recurring words). The speech provider now also receives that short word list with the audio; no new processor, no database change, no extra request or audio second | L | RULE-083, RULE-084, EC-090..EC-094; the word list is a server setting kept out of the public repository (CR-015 Q-5) |
| v2 outlook (selling) | Multi-customer data, payments, PDPL processor role, GDPR, PCI DSS, e-invoicing, Telegram one-bot-for-all; WhatsApp (Coordinator only) and Microsoft Teams channels moved here from v1 | H (later) | Kept at BR/FR level (BR-030..BR-040, FR-080..FR-094, FR-044, FR-046). v1 must not block v2 (NFR-016). Separate v2 analysis after the go decision |

## 2. Risk register
Probability and impact: 1 (low) – 3 (high). Score = probability × impact.

| ID | Risk | Probability | Impact | Score | Mitigation | Owner |
|---|---|---|---|---|---|---|
| R-01 | **(v2 risk)** Meta restricts the WhatsApp number because it sees the platform as a general-purpose AI assistant (Research RK1, Brief R5) | 2 | 3 | 6 | Removed from v1: WhatsApp moved to v2 (owner decision 2026-11-21, risk not accepted). In v2: Coordinator-only (RULE-039); review Meta terms in the v2 design | Owner |
| R-02 | Telegram's terms do not allow expert AI chat (Brief R6). **(v2 risk)** Teams adoption: company admins must approve the app; personal Teams accounts can't install custom bots (Brief R7) | 2 | 2 | 4 | Telegram expert access off by default (RULE-043), Coordinator-only fallback; Teams moved to v2 (PQ-5) with an admin install guide | solution-architect |
| R-03 | Confidential employer/client data is transferred outside KSA via AI provider or hosting (Research RK6) | 2 | 3 | 6 | Notice and acknowledgement (RULE-012); minimal data to search (RULE-013); provider no-training settings (RULE-061); hosting/provider region considered in phase 04; delete everything (RULE-062) | Owner / solution-architect |
| R-04 | Wrong legal, financial or HR information is relied on; unlicensed investment advice (Research RK5) | 2 | 3 | 6 | Disclaimers (RULE-058); no securities picks (RULE-059); sourced regulations (RULE-060); cross-check mode (RULE-004); corrections (RULE-048) | Owner |
| R-05 | AI token costs grow (multi-agent discussions, long threads, scheduled tasks) | 2 | 2 | 4 | 4-agent confirmation (RULE-003); ≤ 3 rounds (RULE-004); ≤ 5 lookups (RULE-015); last 20 messages + summary (RULE-070); light model (RULE-053); budget alerts/hard stop (RULE-054) | Owner |
| R-06 | Prompt injection in web pages or files leads to data leakage or unwanted actions (Research RK9) | 2 | 3 | 6 | Untrusted-content rule (RULE-069); no external actions in v1; injection test set (TC-178); phase 07 review | security-reviewer |
| R-07 | Recording meetings without proper consent breaches PDPL or workplace rules | 2 | 3 | 6 | Consent gate stored with time (RULE-033); audio auto-deleted after 30 days (P) (RULE-036) | Owner |
| R-08 | Free tiers change and running cost rises (Research RK2). (WhatsApp pricing applies only in v2) | 2 | 1 | 2 | Prefer in-app/email/Telegram; phase 04 cost estimate; monitor in phase 09 | Owner |
| R-09 | AI provider changes terms (e.g. restricts keys in third-party apps) or has outages (Research RK4) | 1 | 3 | 3 | Two connection methods (RULE-049); optional backup connection (RULE-052); provider-neutral design (NFR-016) | solution-architect |
| R-10 | Arabic (Gulf/Saudi) voice transcription quality is poor | 2 | 2 | 4 | Transcript always editable before sending (RULE-010); accuracy test (NFR-018, TC-180); choose service in phase 04 with Arabic tests. **CR-015 (2026-12-11):** the risk happened (UAT-28, about 65 %, DEF-036): dictation language sent explicitly (RULE-083) and an Arabic vocabulary hint (RULE-084); measured again with the 5-sample protocol of TC-282; if still below 90 %, the owner chooses another speech connection or a CR (bitrate, mark) | solution-architect, business-analyst |
| R-11 | v1 scope is too large for the timeline (meetings, scheduling, training, Telegram) | 2 | 2 | 4 | Scope reduced to one messaging channel (owner decision 2026-11-21); build order in PRD §10; Should items deferrable (FR-004, FR-024, FR-039, FR-052, FR-056, FR-067); owner can move items to v1.x | Owner |
| R-12 | KB becomes stale or contradictory (changing regulations) (Research RK10) | 2 | 2 | 4 | Valid-until and stale flags (RULE-019); duplicate/conflict checks (RULE-020); tracking tasks for SAMA/CMA | Owner |
| R-13 | Unauthorised access to the owner account or bots | 1 | 3 | 3 | Second factor, lockout, idle timeout and 12-hour maximum session (RULE-065, RULE-066); one-time linking codes created only after re-authentication, with a "Telegram linked" alert (RULE-042, CR-007); activity log (FR-067) | security-reviewer |
| R-14 | Proposed defaults (P) do not match the owner's real needs | 2 | 1 | 2 | All (P) values listed for owner decision before merge; values are settings where practical | Owner |
| R-15 | v2 commercial demand is unproven (Brief A3, Research RK8) | 2 | 3 | 6 | v2 only after the owner's go decision; buyer interviews before building payments (Research §7.3) | Owner |
| R-16 | (CR-009) The owner ignores in-chat knowledge questions, so contradictions stay unresolved and agents keep the old item; or a file's agent access is changed by mistake and agents lose knowledge | 2 | 2 | 4 | Nothing changes without a choice, so the KB stays as it was (RULE-078); questions wait 7 days on the Suggestions tab (RULE-024); an access change is shown with the number of items affected and can be changed back at once (RULE-076) | Owner |

## 3. Dependencies & assumptions
- Dependencies: see [BRD §10](BRD.md#10-dependencies) (AI provider/OpenRouter, web search, speech-to-text, email,
  Telegram, phase 04 terms and cost checks; WhatsApp and Teams only in v2).
- Assumptions: see [BRD §8](BRD.md#8-assumptions) (AS-1..AS-6), notably that platform terms allow the planned
  channel use (AS-3) and that the owner has the right to upload documents and record meetings (AS-2).

## 4. Open questions
| # | Question | Status |
|---|---|---|
| IQ-1 | Does the owner accept the residual WhatsApp policy risk (R-01) with Coordinator-only use? | ✅ No: WhatsApp moves to v2 (owner decision 2026-11-21) |
| IQ-2 | Should the owner's employer's rules on recording and on using external AI tools be checked before uploading employer documents? (Owner responsibility, AS-2) | ✅ Answered in BRD OQ-8: the owner decides case by case and is responsible for checking |
| IQ-3 | If the v1 scope is too large (R-11), which channel should be built first? | ✅ Not applicable: v1 has only one messaging channel, Telegram (owner decision 2026-11-21) |
