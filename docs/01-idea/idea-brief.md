# Idea Brief — MoaazTech Squad (working name)

| Field | Value |
|---|---|
| Version | 0.1 (draft — open questions in §11) |
| Date | 2026-11-21 |
| Owner | Moaaz (product owner, sole admin) |
| Prepared by | product-owner agent |
| Status | In review |

## 1. Problem
A professional who works across business analysis, product, legal/compliance, UX, finance, HR and
technical topics has to switch between many tools, people and sources. There is no single place to:

- ask an *experienced* expert in each field and get a cross-checked answer;
- keep the important knowledge (decisions, documents, lessons) separate from everyday chat noise;
- be reminded, have meetings recorded and summarised, and have daily duties organised;
- stay up to date with market, regulatory (KSA / SAMA) and industry news without searching manually.

Generic AI chatbots answer one question at a time, forget context, have no team roles, no curated
knowledge, no schedule, and cannot be packaged and resold as trained "virtual team members".

## 2. Target users & market
- **Primary user (v1):** Moaaz — a single owner who controls the whole platform, using it for work and personal life.
- **Future customers (v2+):** buyers of trained "virtual member" packs — *segment to be confirmed* (Q1).
- **Country / region:** Saudi Arabia first (KSA regulations, SAMA); wider region *to be confirmed* (Q1).
- **Languages:** Arabic and English, full RTL and LTR support.
- **Customer type:** v1 personal use → later B2C and/or B2B (*to be confirmed*, Q1–Q2).

## 3. Current alternatives
| Alternative | Why it is not enough |
|---|---|
| General AI chatbots (Claude, ChatGPT, etc.) | Single assistant, no persistent expert roles, no team discussion, no curated knowledge base, no scheduled reports, no reselling model |
| Hiring consultants / staff per field | Expensive, not available 24/7 |
| Notes apps + calendar + meeting recorders | Separate tools, no expertise, manual work to connect them |
| News / regulatory alert services | Not personalised, no analysis, not connected to the user's work |

## 4. Proposed solution
**One sentence:** MoaazTech Squad gives you a private team of senior AI experts that you can talk to
anytime — individually or together — that remember what matters, track the news you care about, run
your notes, meetings and reminders, and that you can train and later sell as ready-made virtual team members.

### Key capabilities
1. **Virtual expert team (8 agents in v1, extendable to new departments later):**

   | # | Agent | Main responsibilities |
   |---|---|---|
   | 1 | Senior Business Analyst | Business analysis (gap analysis and other techniques), BRD, process diagrams, use cases, impact analysis, all BA documentation |
   | 2 | Senior Product Manager | Product management work; market and product updates |
   | 3 | Senior Legal & Compliance | Flags legal/compliance risks against KSA rules, SAMA and other regulations; regulatory and market news |
   | 4 | UX | UX and market research; best-practice product and UX recommendations |
   | 5 | Finance | *Scope to be confirmed* (Q6) |
   | 6 | HR | HR advice, assessments and other HR responsibilities |
   | 7 | Senior Technical Lead | Technical discussions, architecture and technology advice |
   | 8 | Coordinator | Notes, reminders, meeting recording, summaries, Minutes of Meeting (MoM), duties and time management |

2. **Chat like a normal AI assistant:** ongoing conversation threads you can return to anytime;
   type or speak; upload documents; live web lookups; written, cross-checked answers.
3. **Mention-based routing:** talk to one agent or several. Only the agents you mention reply. Several agents can discuss together.
4. **Two kinds of memory:**
   - **Knowledge Base memory:** curated core knowledge per agent and shared. You control what goes in.
   - **Daily (normal) memory:** everyday chat history.
   - **Daily report:** a bullet-point summary of each day's chats. It proposes items to promote to the
     Knowledge Base, and you choose which to store (or none).
5. **Tracking & scheduled reports:** ask any agent to track a topic (news, regulation, market,
   competitor). It runs on a schedule without being asked each time and delivers reports.
6. **Coordinator & notifications:** reminders and reports delivered in-app, by email and by WhatsApp/SMS
   (*channels for v1 to be confirmed*, Q4/Q9).
7. **Training & packaging (later):** train each agent (*method to be confirmed*, Q5). Package trained agents as
   sellable "virtual member" packs. Add new agents and departments without rebuilding the platform.

## 5. Value proposition & differentiation
- A **team**, not a single assistant: role-specialised seniors who can cross-check each other.
- **Curated memory** the owner controls, separating core knowledge from daily noise.
- **Proactive:** scheduled tracking, daily reports and reminders, not only answers on request.
- **Local relevance:** Arabic/RTL first-class, KSA and SAMA compliance focus.
- **Business model built in:** agents become sellable products after training.

## 6. Business model
- **v1:** no revenue. Personal productivity tool for the owner.
- **Later:** sell trained agents as "virtual member" packs. *Pricing model and buyers to be confirmed* (Q1–Q2).
- Market research in phase 02 will test pricing and demand.

## 7. Goals & success metrics
| Goal | KPI | Target | By when |
|---|---|---|---|
| The owner relies on the team daily | Active days per week | *TBD* (Q10) | *TBD* |
| Saves the owner's time | Hours saved per week (self-reported) | *TBD* (Q10) | *TBD* |
| Knowledge Base grows with useful content | Items promoted from daily reports | *TBD* | *TBD* |
| Path to revenue | First paying customer for an agent pack | *TBD* (Q10) | *TBD* |

## 8. Scope for v1 (proposed — confirm in Q3)
**In scope (proposed):**
- Single owner/admin account (no customer accounts yet)
- The 8 agents with defined roles; ability to add more agents by configuration
- Chat threads, mention routing (one or many agents), multi-agent discussion
- Text input; voice input (speech-to-text)
- Document upload as context
- Live web lookups with cited sources
- Knowledge Base memory vs daily memory; daily report with "choose what to store"
- Scheduled tracking/report tasks per agent
- Coordinator: notes, reminders, meeting recording/transcription, summaries, MoM, task and time list
- In-app notifications + email; WhatsApp/SMS *to be confirmed* (Q4, Q9)
- User-chosen time for the daily report
- Arabic and English UI and answers, RTL/LTR

**Out of scope for v1 (proposed):**
- Selling packs, payments, customer accounts, multi-tenant marketplace (→ v2)
- Native mobile apps (v1 = responsive web) — *to be confirmed* (Q9)
- Training by fine-tuning AI models (v1 "training" = knowledge, instructions and feedback) — *to be confirmed* (Q5)
- Acting on external systems on the owner's behalf (sending emails as the owner, signing, paying)

## 9. Constraints
| Type | Constraint |
|---|---|
| Budget | Owner budget ≈ free. AI model usage, speech-to-text, WhatsApp/SMS and hosting all have running costs. Maximum monthly cost *to be confirmed* (Q4) |
| Team | One person (owner) with full control. Built by the agent factory |
| Languages | Arabic + English, RTL/LTR |
| Compliance | KSA Personal Data Protection Law (PDPL) for personal data; GDPR if EU users later; payment rules (PCI DSS) when selling starts; legal agent output is information, not licensed legal advice (Q7) |
| Data sensitivity | Possible confidential work documents (Q8) |
| Technology / hosting | To be decided in phase 04 (owner's choice) |
| Documentation | Markdown in repo: PRD, use cases with business rules, API documentation, process diagrams, sequence diagrams |
| Approval | Each phase approved by the owner merging its PR |

## 10. Assumptions & riskiest assumption
| # | Assumption | How we'll validate |
|---|---|---|
| A1 | Role-specialised agents with curated knowledge give clearly better answers than a general chatbot | Owner's side-by-side use during v1; quality ratings |
| A2 | Running costs can be kept within the owner's budget at single-user volume | Cost estimate in phase 04; usage caps |
| A3 | Professionals and companies will pay for trained virtual members | Market research in phase 02; early conversations |
| A4 | Up-to-date KSA/SAMA regulatory information can be obtained reliably from public sources | Source check in phase 02 |

**Riskiest assumption:** A3, that trained agents can be sold. The market is crowded with AI
assistants, so the differentiation (trained seniors, local compliance, Arabic) must be proven in phase 02.

## 11. Open questions
| # | Question | Owner | Status |
|---|---|---|---|
| Q1 | Who will buy the packs later (individuals, SMEs, enterprises)? KSA only, GCC or global? | Moaaz | Open |
| Q2 | Payment model for packs: subscription per pack / per agent / one-time / undecided? | Moaaz | Open |
| Q3 | Agree v1 = personal use only (all 8 agents, coordinator, memories); selling in v2? | Moaaz | Open |
| Q4 | Maximum monthly running cost acceptable in v1 (e.g. $0 / $20 / $50)? If $0, WhatsApp/SMS is dropped from v1 | Moaaz | Open |
| Q5 | "Train them" means: (a) upload knowledge, (b) edit instructions/style, (c) rate/correct answers, (d) other? | Moaaz | Open |
| Q6 | Finance agent scope: personal finance, company finance (budgets, P&L, feasibility), invoices/accounting, investment/market news? | Moaaz | Open |
| Q7 | Accept a disclaimer that the Legal & Compliance agent gives information, not licensed legal advice? | Moaaz | Open |
| Q8 | Will confidential employer/client documents be uploaded? (sets PDPL/privacy level) | Moaaz | Open |
| Q9 | v1 platforms: responsive web only, or native mobile too? Is WhatsApp a must-have in v1? | Moaaz | Open |
| Q10 | What does success look like after 3 months (daily use, hours saved, first paying customer by month X)? | Moaaz | Open |
| Q11 | The note about "/api/notifications endpoint, Minutes-of-Meeting endpoint, missing daily-report time screen" looked pasted from another project. Requirement or not? (The daily-report time setting is included in §8 as proposed.) | Moaaz | Open |
| Q12 | Product name: keep "MoaazTech Squad" or choose another name? | Moaaz | Open |
