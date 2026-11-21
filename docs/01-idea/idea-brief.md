# Idea Brief — MoaazTech Squad

| Field | Value |
|---|---|
| Version | 0.5 (CR-002: v1 channels = web + Telegram; extra v1 features from phase 03) |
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
knowledge, no schedule, and can't be packaged and resold as trained "virtual team members".

## 2. Target users & market
- **Primary user (v1):** Moaaz, a single owner who controls the whole platform and uses it for work and personal life.
- **Future customers (v2+):** all segments:
  - individuals (freelancers, managers, professionals)
  - small and medium companies
  - large enterprises
- **Geography:**
  - v1: Saudi Arabia (KSA regulations, SAMA)
  - later: Saudi Arabia, the Gulf (GCC) and worldwide
- **Languages:** Arabic and English, full RTL and LTR support.
- **Customer type:**
  - v1: personal use
  - v2+: B2C (individuals) and B2B (SMEs, enterprises)

## 3. Current alternatives
| Alternative | Why it is not enough |
|---|---|
| General AI chatbots (Claude, ChatGPT, etc.) | Single assistant, no persistent expert roles, no team discussion, no curated knowledge base, no scheduled reports, no reselling model |
| Hiring consultants / staff per field | Expensive, not available 24/7 |
| Notes apps + calendar + meeting recorders | Separate tools, no expertise, manual work to connect them |
| News / regulatory alert services | Not personalised, no analysis, not connected to the user's work |

## 4. Proposed solution
**One sentence:** MoaazTech Squad gives you a private team of senior AI experts that you can talk to
anytime, individually or together. They remember what matters, track the news you care about, and run
your notes, meetings and reminders. You can train them and later sell them as ready-made virtual team
members that run on each buyer's own AI account.

### Key capabilities
1. **Virtual expert team (8 agents in v1, extendable to new departments later):**

   | # | Agent | Main responsibilities |
   |---|---|---|
   | 1 | Senior Business Analyst | Business analysis (gap analysis and other techniques), BRD, process diagrams, use cases, impact analysis, all BA documentation |
   | 2 | Senior Product Manager | Product management work; market and product updates |
   | 3 | Senior Legal & Compliance | Flags legal/compliance risks against KSA rules, SAMA and other regulations; regulatory and market news. Every answer carries a "not licensed legal advice" disclaimer |
   | 4 | UX | UX and market research; best-practice product and UX recommendations |
   | 5 | Finance | Personal finance; company finance (budgets, P&L, feasibility studies); invoices and accounting; investment and market news; financing types, their rules and how to improve them. Every answer carries an "information, not licensed financial advice" disclaimer; no personalised buy/sell recommendations on securities (CMA licence rule) |
   | 6 | HR | HR advice, assessments and other HR responsibilities. Every answer carries an "information, not licensed advice" disclaimer |
   | 7 | Senior Technical Lead | Technical discussions, architecture and technology advice |
   | 8 | Coordinator | Notes, reminders, meeting recording, summaries, Minutes of Meeting (MoM), duties and time management |

2. **Chat like a normal AI assistant:** ongoing conversation threads you can return to anytime;
   type or speak; upload documents; live web lookups; written, cross-checked answers.
3. **Mention-based routing:** talk to one agent or several. Only the agents you mention reply. Several agents can discuss together.
4. **Two kinds of memory:**
   - **Knowledge Base memory:** curated core knowledge per agent and shared. You control what goes in.
   - **Daily (normal) memory:** everyday chat history.
   - **Daily report:** a bullet-point summary of each day's chats, sent at a time you choose. It
     proposes items to promote to the Knowledge Base, and you choose which to store (or none).
5. **Tracking & scheduled reports:** ask any agent to track a topic (news, regulation, market,
   competitor). It runs on a schedule without being asked each time and delivers reports.
6. **Coordinator & notifications:** reminders, reports and alerts delivered in-app, by email and by
   **Telegram** in v1. WhatsApp and Microsoft Teams are added in v2.
7. **Messaging channels:**
   - **Web app:** the full experience with all agents.
   - **Telegram (v1):** chat with the Coordinator and, where Telegram's terms allow it, with the expert agents
     (mentions, questions, on-demand reports). Terms, costs and limits are verified in phase 04.
   - **WhatsApp (v2):** Coordinator only (reminders, daily report, notes, quick commands), because Meta's
     business terms ban general-purpose AI assistants. Not in v1: the owner does not accept the policy risk.
   - **Microsoft Teams (v2):** for company customers, installed by their IT admin. Not in v1: personal Teams
     accounts can't install custom bots, and the owner's work account needs admin approval.

   **Channel plan (v1 owner use and v2 customers):**

   | Channel | v1 (owner) | v2 customers | Agents available |
   |---|---|---|---|
   | Web app | ✅ | ✅ all customers; sign-up, subscription and payment happen here | All agents |
   | Telegram | ✅ | ✅ mainly individual buyers, worldwide. One bot serves all customers, each sees only their own conversations; customers link the bot to their platform account | All agents, if Telegram's bot terms allow (checked in phase 04) |
   | Microsoft Teams | ❌ (v2) | ✅ company buyers (Organization plan). The company's IT admin installs the app; later listed in the Teams app store after Microsoft's review | All agents, if Microsoft's terms allow (checked in phase 04) |
   | WhatsApp | ❌ (v2) | ✅ Coordinator only | Coordinator |

   Payments are always taken on the web app, never inside Telegram, Teams or WhatsApp, which avoids
   in-chat payment rules such as Telegram Stars for digital goods.
8. **Training (all three methods):**
   - (a) upload documents and knowledge per agent
   - (b) write and edit each agent's instructions and style
   - (c) rate and correct answers; corrections feed back into the agent's knowledge and instructions
9. **Bring your own AI model:** agents are not tied to one AI provider. Each user connects their own AI
   access in one of two ways:
   - a direct **API key** from an AI provider (Claude, OpenAI, Gemini or others);
   - **OpenRouter**, whose one-click connect creates a key for the user and gives access to many models.

   Logging in with a Claude or Gemini *chat subscription* is never used: those providers don't allow it.
   In v1 that's the owner's access; when packs are sold, each subscriber uses theirs and pays their own AI costs.
10. **Packaging (v2):** package trained agents (instructions, knowledge, style) as sellable
   "virtual member" packs. New agents and departments can be added without rebuilding the platform.

## 5. Value proposition & differentiation
- A **team**, not a single assistant: role-specialised seniors who can cross-check each other.
- **Curated memory** the owner controls, separating core knowledge from daily noise.
- **Proactive:** scheduled tracking, daily reports and reminders, not only answers on request.
- **Local relevance:** Arabic/RTL first-class, KSA and SAMA compliance focus.
- **Model-agnostic, low cost to run:** subscribers bring their own AI account, so the platform doesn't pay
  for their AI usage and can keep its price low.
- **Business model built in:** agents become sellable products after training.

## 6. Business model
- **v1:** no revenue. Personal productivity tool for the owner.
- **v2+:** subscriptions only (no one-time purchase). Monthly billing is the default, with an optional discounted annual plan for every tier. Customers pay for the trained agents and the
  platform; AI usage is paid by the customer to their own AI provider.
- **Suggested pricing structure** (prices to be set after phase 02 market research):

  | Plan | For | How it's charged |
  |---|---|---|
  | Single agent | Individuals who need one expert | Monthly, per agent |
  | Pack | Individuals who want a department set (e.g. "Business pack": BA + PM + UX) | Monthly, per pack, cheaper than buying the agents one by one |
  | Full team | Power users | Monthly, all agents, best value |
  | Organization | SMEs and enterprises | Monthly, per pack **per user (seat)**, plus organization features (shared Knowledge Base, admin controls, usage reports). Enterprise: annual contract option and custom agents |

  Rationale: per-agent gives a low entry price, packs raise order value, and per-seat pricing for
  organizations scales with their size. This structure, and the price points, are tested in phase 02.

## 7. Goals & success metrics
| Goal | KPI | Target | By when |
|---|---|---|---|
| v1 proves useful to the owner | Owner's go / no-go decision after hands-on use | "Go" decision | Within 1–3 months of v1 going live |
| Supporting signal: daily reliance | Days per week the owner uses the platform | Tracked (no fixed target) | Same period |
| Supporting signal: knowledge quality | Items promoted to the Knowledge Base; answers rated good vs corrected | Tracked (no fixed target) | Same period |
| Running cost stays minimal | Monthly platform running cost (excluding the owner's own AI usage) | Free tiers wherever possible; exact cap set in phase 04 cost estimate | Monthly |

## 8. Scope for v1 (confirmed by owner: personal use only)
**In scope:**
- Single owner/admin account (no customer accounts yet)
- The 8 agents with defined roles; ability to add more agents by configuration
- Chat threads, mention routing (one or many agents), multi-agent discussion
- Text input and voice input (speech-to-text)
- Document upload as context
- Live web lookups with cited sources
- Knowledge Base memory vs daily memory
- Daily report at a user-chosen time, with "choose what to store"
- Scheduled tracking/report tasks per agent
- Coordinator: notes, reminders, meeting recording/transcription, summaries, MoM, task and time list
- Notifications in-app, by email and by **Telegram**
- **Telegram:** chat with the Coordinator and, where Telegram's terms allow, the expert agents
- Data export of all the owner's content
- Flags on Knowledge Base items that may be out of date
- Usage dashboard and AI cost meter (with budget alerts)
- Security activity log (sign-ins, key changes, channel links, deletions)
- AI access through the owner's API key or OpenRouter
- Training: knowledge upload, instructions/style editing, rating and correcting answers
- Connect your own AI provider account (model-agnostic)
- Arabic and English UI and answers, RTL/LTR
- Responsive **web app** (works on mobile browsers)

**Out of scope for v1:**
- Selling packs, payments, subscriptions, customer and organization accounts (→ v2)
- WhatsApp and Microsoft Teams channels (→ v2)
- SMS
- Native mobile apps
- Training by fine-tuning AI models
- Acting on external systems on the owner's behalf (sending emails as the owner, signing, paying)

## 9. Constraints
| Type | Constraint |
|---|---|
| Budget | Near-zero running cost:<br>• cost-effective design, minimal token use<br>• free tiers with their limits wherever possible<br>• target ≤ $10/month in v1, excluding the owner's own AI usage, until phase 04 sets the cap (WhatsApp, the only paid channel, is in v2) |
| AI costs | v1: paid from the owner's own AI account. v2: each subscriber's own account. The design must keep token use low (short context, Knowledge Base retrieval instead of long histories, cheaper models for simple tasks) |
| Team | One person (owner) with full control. Built by the agent factory |
| Languages | Arabic + English, RTL/LTR |
| Platforms | v1: responsive web only |
| Compliance | • KSA Personal Data Protection Law (PDPL), applying strictly because confidential employer/client documents may be uploaded<br>• GDPR when EU users arrive<br>• payment rules (PCI DSS) and e-invoicing rules when selling starts<br>• WhatsApp Business Platform policies (opt-in, approved message templates, no general-purpose AI assistant)<br>• Telegram and Microsoft Teams platform terms<br>• PDPL cross-border transfer: sending document text to AI providers or hosting outside KSA counts as a transfer abroad<br>• Legal, Finance and HR agents give information, not licensed advice; Finance gives no personalised securities recommendations (CMA) |
| Data sensitivity | High: possible confidential documents. Needs encryption, access control, no use of the owner's data to train third-party models, and a clear data deletion option |
| Technology / hosting | To be decided in phase 04 |
| Documentation | Markdown in repo: PRD, use cases with business rules, API documentation, process diagrams, sequence diagrams |
| Approval | Each phase approved by the owner merging its PR |

## 10. Assumptions & riskiest assumption
| # | Assumption | How we'll validate |
|---|---|---|
| A1 | Role-specialised agents with curated knowledge give clearly better answers than a general chatbot | Owner's side-by-side use during v1; ratings |
| A2 | Running costs can stay near zero at single-user volume (free tiers + owner's own AI key) | Cost estimate in phase 04; usage limits |
| A3 | Professionals and companies will pay a monthly subscription for trained virtual members | Market research in phase 02 |
| A4 | Up-to-date KSA/SAMA regulatory information can be obtained reliably from public sources | Source check in phase 02 |
| A5 | Users can connect their own AI access to a third-party platform | ✅ Checked in phase 02: possible through API keys or OpenRouter, not through Claude/Gemini subscriptions (see R1) |
| A6 | WhatsApp notifications can be sent at very low cost (v2) | Phase 02 estimate about $1–3/month per number; confirm before v2 |

**Riskiest assumption:** A3, that trained agents can be sold on subscription. The market is crowded with AI
assistants, so the differentiation (trained seniors, local compliance, Arabic, bring-your-own-AI) must be
proven in phase 02.

### Known risks
| # | Risk | Note |
|---|---|---|
| R1 | Claude and Gemini chat subscriptions can't be used by third-party apps (providers enforce this). ChatGPT plans work only in participating apps, with weekly caps. So buyers need an **API key** or **OpenRouter**, which is separately billed and less familiar to non-technical buyers | Support API keys + OpenRouter one-click connect; step-by-step v2 onboarding; consider a "managed AI" add-on later |
| R2 | **(v2) WhatsApp costs.** Since 1 Oct 2026 (per phase 02 sources), replies inside the 24-hour window are free only for the first 1,000 messages per number per month, and template messages the platform starts (daily report, reminders) are always charged, at roughly $0.011–0.016 per utility message in KSA | Confirm on Meta's official page in phase 04 |
| R6 | **Telegram limits.** Bots have message-rate limits, and Telegram is less popular in KSA than WhatsApp. In-bot payments for digital goods must use Telegram Stars | Plan sending rates in phase 04; take payments on the web app only |
| R7 | **(v2) Teams adoption.** Each company's admin must approve the app, some companies block outside apps, personal/free Teams accounts have limited bot support, and Teams store listing needs Microsoft's review | Target work (Microsoft 365) accounts; prepare admin install guide and security documentation for v2 |
| R5 | **(v2) WhatsApp AI policy.** Since 15 Jan 2026 Meta's business terms ban general-purpose AI assistants; Meta decides what counts, and the number could be blocked | WhatsApp limited to Coordinator use (D1); Telegram, Teams and web carry expert chat |
| R4 | (v2) WhatsApp setup needs a dedicated phone number and a Meta Business account; reminders need the owner's opt-in | Set up in phase 09 |
| R3 | Agents may give wrong legal, financial or HR advice | Disclaimers, cited sources, cross-checking between agents, owner corrections |

## 11. Open questions
| # | Question | Owner | Status |
|---|---|---|---|
| Q1 | Future buyers | Moaaz | ✅ Answered: individuals, SMEs and enterprises; KSA, GCC and worldwide |
| Q2 | Payment model | Moaaz | ✅ Answered: monthly subscription, per agent or per pack, different plans for individuals and organizations (suggested structure in §6) |
| Q3 | v1 = personal use only | Moaaz | ✅ Agreed |
| Q4 | Monthly running-cost cap | Moaaz | ✅ Answered: cost-effective, minimal tokens, free tiers; WhatsApp kept in v1 (later moved to v2 by CR-002) |
| Q5 | Training methods | Moaaz | ✅ Answered: all three (knowledge, instructions/style, rating/correction) |
| Q6 | Finance agent scope | Moaaz | ✅ Answered: personal + company finance, invoices/accounting, investment/market news, financing types and rules |
| Q7 | Legal disclaimer | Moaaz | ✅ Accepted |
| Q8 | Confidential documents | Moaaz | ✅ Answered: possibly yes, so strict privacy |
| Q9 | Platforms and WhatsApp | Moaaz | ✅ Answered: responsive web only; WhatsApp required in v1 (later moved to v2 by CR-002) |
| Q10 | Success after 3 months | Moaaz | ✅ Answered: owner decides after 1–3 months of personal use |
| Q11 | Pasted note about `/api/notifications`, MoM endpoint and daily-report time screen | Moaaz | ✅ Answered: the daily report is sent at a time the owner configures (in §8); the rest was not a requirement |
| Q12 | Product name | Moaaz | ✅ Answered: **MoaazTech Squad** |
