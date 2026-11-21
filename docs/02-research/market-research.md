# Brainstorming & Market Research — MoaazTech Squad

| Version | Date | Author | Status |
|---|---|---|---|
| 0.1 | 2026-11-21 | market-analyst | Draft (for owner review) |

> **Source of truth:** Idea Brief v0.3 (`docs/01-idea/idea-brief.md`).
> **How to read the numbers:** every figure has a source number `[S#]`, listed in §15. All sources were accessed on
> **2026-11-21**. Anything marked **Estimate** is our own reasoned calculation, not a published figure.
> **Research limitation:** in this session, web pages could only be read through search-engine results.
> Vendor pages could not be opened directly. Prices change often, so re-check them on the vendor page before
> making a pricing decision (see §14).

---

## 1. Executive summary

- **The market is large and growing fast, but crowded.** Analysts put the global AI agents market at about
  **$7.8–8.0 B in 2025**, growing to about **$48–53 B by 2030** (43–46% a year) [S1][S2][S3]. Saudi Arabia and the UAE
  together are a small but fast-growing part of it: about **$145 M in 2025**, forecast at about **$2.1 B by 2030**
  [S4][S5].
- **Saudi users are ready.** 45.2% of Saudi internet users already use AI tools, and ChatGPT is the most downloaded
  AI app [S6]. WhatsApp is the most used app in the Kingdom (93%) [S7].
- **The closest competitors are cheap "AI employee" bundles**: Sintra (12 helpers, **$15.60–$48.50/month**) [S10] and
  Marblism (6 employees, **$24–$44/month**) [S11]. The big general assistants (ChatGPT, Claude, Gemini) cost
  **$5–$20/month** for individuals and already include projects, memory, scheduled tasks and meeting recording
  [S12–S16][S27]. None of the competitors we checked combines everything we plan: a named expert team with
  @mentions, curated memory, KSA/SAMA focus, Arabic, WhatsApp and bring-your-own-AI.
- **Bring-your-own-AI is only partly possible today.** Anthropic (Claude) and Google (Gemini) **do not allow**
  third-party apps to use a consumer subscription. An API key is required [S20][S22]. OpenAI now lets
  Go/Plus/Pro users spend their ChatGPT plan inside **participating** apps through "Sign in with ChatGPT" [S23][S24].
  OpenRouter offers a one-click "connect your account" flow that creates an API key for the user [S25].
- **⚠️ WhatsApp has two important changes since the brief was written.** (1) Since **15 Jan 2026**, Meta's WhatsApp
  Business terms **ban general-purpose AI assistants** as the main function of a business number [S28][S29]. This
  directly affects "chat with the agents on WhatsApp". (2) Since **1 Oct 2026**, replies inside the 24-hour window are
  **no longer always free**. There are 1,000 free service messages per number per month, then a charge per message.
  Utility templates are charged from the first message [S31][S32]. For a single owner this still costs only about
  **$1–3/month (Estimate)**, but the bigger issue is the policy ban.
- **Recommended prices (v2, recommendation only):** single agent **$6–9**, 3-agent pack **$15–19**, full team
  **$25–35**, and organization **$12–20 per seat per pack**, all monthly. These prices exclude AI usage, which the
  buyer pays to their AI provider.
- **Recommendation: GO for v1 (personal use), with 3 conditions.** (a) The owner decides how WhatsApp chat is scoped
  under Meta's AI policy. (b) v1 connects AI through API keys, with OpenRouter and ChatGPT sign-in studied in phase 04.
  (c) Finance and HR answers get the same "information, not advice" disclaimer as Legal. **v2 selling is conditional:**
  revisit it after the owner's 1–3-month trial, because the paid market is crowded and the WhatsApp policy hits the
  sales story.

---

## 2. Brainstorm — feature ideas

MoSCoW for **v1** (owner's personal use). **Must** items are exactly the v1 scope already approved in the brief (§8).
New ideas are only Should, Could or Won't.

| # | Feature idea | Theme | MoSCoW (v1) | Rationale |
|---|---|---|---|---|
| 1 | 8 role agents (BA, PM, Legal, UX, Finance, HR, Tech Lead, Coordinator) with defined roles | Expert team | **Must** | Core of the brief (§4.1, §8) |
| 2 | Add new agents/departments by configuration, no rebuild | Expert team | **Must** | Brief §8; needed later for packs |
| 3 | Chat threads you can return to | Chat | **Must** | Brief §8 |
| 4 | @mention routing to one or several agents; only mentioned agents reply | Chat | **Must** | Brief §8; key differentiator (ChatGPT's per-GPT @mentions are unclear today [S26]) |
| 5 | Multi-agent discussion and cross-checked answers | Expert team | **Must** | Brief §4.2–4.3 |
| 6 | Voice input (speech-to-text) | Input | **Must** | Brief §8 |
| 7 | Document upload as context | Input | **Must** | Brief §8 |
| 8 | Live web lookups with cited sources | Research | **Must** | Brief §8; HUMAIN Chat also has web search [S35] |
| 9 | Knowledge Base memory separate from daily memory | Memory | **Must** | Brief §8; main differentiator vs simple chat memory |
| 10 | Daily report at an owner-set time, with "choose what to store" | Memory | **Must** | Brief §8 |
| 11 | Scheduled tracking/report tasks per agent | Proactive | **Must** | Brief §8 (ChatGPT has a similar feature, capped at 3–15 tasks [S27]) |
| 12 | Coordinator: notes, reminders, meeting recording/transcription, summaries, MoM, task and time list | Coordinator | **Must** | Brief §8 |
| 13 | Notifications in-app, by email and by WhatsApp | Channels | **Must** | Brief §8. WhatsApp cost changed (see §9) |
| 14 | Two-way chat with agents on WhatsApp | Channels | **Must (at risk)** | Brief §8. **Conflicts with Meta's AI-provider policy [S28][S29]. Owner decision D1** |
| 15 | Training: knowledge upload, instructions/style editing, rating and correcting answers | Training | **Must** | Brief §8 |
| 16 | Connect your own AI provider (model-agnostic) | BYO-AI | **Must** | Brief §8. See §8 for what is possible |
| 17 | Arabic + English UI and answers, RTL/LTR | Localisation | **Must** | Brief §8 |
| 18 | Responsive web app (works on mobile browsers) | Platform | **Must** | Brief §8 |
| 19 | Encryption, access control, full data export and "delete everything" | Privacy | **Must** | Brief §9 constraint (high data sensitivity, PDPL) |
| 20 | "Information, not advice" disclaimer on Finance and HR answers (not only Legal) | Trust | **Should** | Investment advice in KSA needs a CMA licence [S41][S42]. Suggested change request CR-4 |
| 21 | Token/cost meter per agent and per provider, with a monthly budget alert | Cost | **Should** | Supports the near-zero-cost constraint. Buyers paying their own AI bill will ask for it in v2 |
| 22 | Per-agent model choice (cheap model for simple tasks, strong model for hard ones) | Cost | **Should** | Brief §9 asks for cheaper models for simple tasks |
| 23 | Knowledge items with "source", "valid until" and "last checked" dates | Memory | **Should** | Regulations change. Stale KB answers are a real risk for Legal/Finance |
| 24 | Ready-made KSA watchlists (SAMA, CMA, SDAIA, ZATCA, MISA news pages) for tracking | Proactive | **Should** | Tests assumption A4 (reliable public KSA sources) and shows local relevance |
| 25 | Answer-quality dashboard (ratings, corrections per agent) | Training | **Should** | Feeds the brief's KPI "answers rated good vs corrected" (§7) |
| 26 | Meeting-recording consent reminder before recording | Privacy | **Should** | Recording other people involves personal data under PDPL. Confirm the rule in phase 03 |
| 27 | Protection against hidden instructions in web pages/uploaded files (prompt injection) | Security | **Should** | Web lookups and uploads are the main attack path. Designed in phase 04, reviewed in 07 |
| 28 | Arabic dialect quality for voice input (Gulf/Saudi) | Localisation | **Should** | Local rivals (HUMAIN Chat, JAIS) advertise Arabic dialect speech [S35][S36] |
| 29 | Hijri + Gregorian dates in reminders and reports | Localisation | **Could** | Nice local touch, low effort |
| 30 | Read-only calendar import for the Coordinator | Coordinator | **Could** | Helps time management. Read-only keeps it inside "no acting on the owner's behalf" |
| 31 | Spoken replies (text-to-speech) | Channels | **Could** | Useful on mobile, but adds cost |
| 32 | Document templates library (BRD, PRD, MoM, feasibility study) per agent | Expert team | **Could** | Speeds up BA/PM/Finance work. Easy to add as knowledge |
| 33 | Alternative messaging channel (e.g. Telegram bot) as a fallback for WhatsApp | Channels | **Could** | Only if D1 restricts WhatsApp. Telegram's terms **not verified** in this phase |
| 34 | Installable web app (PWA) with push notifications | Platform | **Could** | Cheaper than WhatsApp for alerts. Still "web only" |
| 35 | Selling packs, payments, subscriptions, customer/org accounts | Commercial | **Won't (v1)** | Brief: v2 |
| 36 | SMS | Channels | **Won't (v1)** | Brief: out of scope |
| 37 | Native mobile apps | Platform | **Won't (v1)** | Brief: out of scope |
| 38 | Fine-tuning AI models | Training | **Won't (v1)** | Brief: out of scope |
| 39 | Agents acting on external systems (send email as owner, sign, pay) | Automation | **Won't (v1)** | Brief: out of scope |
| 40 | Agent marketplace where other trainers publish agents | Commercial | **Won't (v1)** | Possible v3 idea. Needs moderation and payouts |

---

## 3. Market definition & size

**Market definition.** MoaazTech Squad sits where three markets overlap:
(1) **AI agents / "AI employees"** sold on subscription, (2) **AI assistants for knowledge workers**, and
(3) **meeting/notes assistants**. Our first market is **Saudi Arabia**, then the **GCC**, then the world (brief §2).
Because buyers bring their own AI account, we only earn the **platform fee**, not the AI usage.

| Metric | Value | Method | Source (link, date) |
|---|---|---|---|
| **TAM** (global AI agents, all segments) | **$7.84 B (2025) → $52.62 B (2030)**, 46.3% a year. Other firms: $8.0 B → $48.3 B (BCC), $50.31 B by 2030 (Grand View) | Top-down, published analyst reports. Definitions differ between firms | [S1][S2][S3], 2026-11-21 |
| **SAM** (agentic AI in Saudi Arabia + UAE) | **≈ $145 M (2025) → ≈ $2.15 B (2030)** (KSA $79.5 M → $1,125.1 M; UAE $65.3 M → $1,021.5 M) | Top-down: sum of two country forecasts from one publisher. Not confirmed by a second firm, so treat as directional | [S4][S5], 2026-11-21 |
| SAM context (all AI, GCC) | GCC AI market $6.22 B (2025) → $23.03 B (2034). KSA has 38.7% share | Wider AI market, for context only | [S8], 2026-11-21 |
| **Reachable buyers in KSA** (bottom-up context) | ~33.9 M internet users, 45.2% use AI tools. ~1.3 M SME enterprises. ~12.9 M social-insurance-registered employees | Public statistics | [S6][S9][S43][S44], 2026-11-21 |
| **SOM (yr 1–3 after v2 launch)** | **Estimate: ≈ $27k–$184k a year in platform fees by year 3** | **Estimate, bottom-up** (see below). Year 1 of v1 = $0 (personal use) | Our calculation |

**How the SOM estimate was built (Estimate, not a forecast):**

| Scenario (yr 3 after v2 launch) | Paying individuals | Avg. price / month | Org seats | Avg. seat price / month | Yearly platform revenue |
|---|---|---|---|---|---|
| Low | 150 | $12 | 30 | $15 | ≈ $27k |
| Mid | 400 | $15 | 150 | $15 | ≈ $99k |
| High | 600 | $18 | 250 | $18 | ≈ $184k |

The assumptions behind it: a one-person company with no sales team; KSA/GCC first; conversion from organic content,
LinkedIn and word of mouth only. Even "High" is a tiny share (<0.01%) of KSA AI users [S6]. **These numbers must be
re-tested after the owner's v1 trial.**

**Trends & drivers**
- **Fast AI adoption in KSA:** AI tool use among internet users more than doubled in a year to 45.2% [S6]. Separately,
  80% of Saudi adults say they use AI tools, one in three regularly [S45]. Saudi workers use generative AI weekly
  more often than the global average (68% vs 55%) [S46].
- **"AI employee" products are spreading,** including Arabic ones: Velents' Agent.sa (Arabic AI employee on
  WhatsApp/voice) [S37], plus Arabic conversational-AI players Wittify.ai, WideBot and Maqsam [S38].
- **National Arabic AI:** HUMAIN Chat (ALLaM 34B, free in KSA since Aug 2025) [S35] and JAIS Chat (UAE, free) [S36]
  raise expectations for Arabic quality.
- **Price pressure:** general assistants keep adding cheap tiers. ChatGPT Go is $8 [S12] and Google AI Plus is
  $4.99 [S15]. Big platforms keep adding team features (Claude/ChatGPT/Copilot seats [S13][S14][S16]).
- **Platform owners are closing doors:** Anthropic and Google block subscription use in third-party apps [S20][S22].
  Meta blocks general AI assistants on the WhatsApp Business API [S28]. This is a structural risk for "wrapper"
  products like ours.
- **Regulation is getting stricter:** PDPL is enforced (since Sept 2024) [S39], and SDAIA has a draft
  **mandatory** Responsible AI Policy for high-risk sectors and large companies [S40].

---

## 4. Competitor analysis

Prices in USD per month, as found on **2026-11-21**. "Annual" = monthly price when billed yearly.

| Competitor | Type | Target segment | Key features | Pricing (date) | Strengths | Weaknesses | Link |
|---|---|---|---|---|---|---|---|
| **ChatGPT** (OpenAI) — Projects, custom GPTs, Tasks, Record | Indirect (general assistant) | Everyone; teams via Business | Projects, custom GPTs, scheduled tasks (3–15 by plan), record mode for meetings (best in English), group chats [S26][S27] | Go **$8**, Plus **$20**, Pro **$100–$200** (sources differ), Business **$20–25/seat** (2026-11-21) [S12] | Brand, best-known in KSA [S6], huge feature pace | Not a team of named experts; per-GPT @mentions unclear today [S26]; no KSA compliance focus; can't resell trained GPTs as subscriptions (not verified) | https://chatgpt.com/pricing |
| **Claude** (Anthropic) — Projects, memory | Indirect | Professionals, teams | Projects with instructions + files; separate memory per project [S17] | Pro **$20** ($17 annual), Max **$100/$200**, Team Standard **$25** ($20 annual), Premium **$125** ($100 annual) per seat [S13] | Strong at long documents/writing; available in KSA [S18] | Single assistant; no WhatsApp; no scheduled tracking reports (not verified) | https://claude.com/pricing |
| **Google Gemini** — Gems | Indirect | Consumers, Google users | Gems (custom assistants), Google apps integration [S15] | AI Plus **$4.99**, AI Pro **$19.99**, Ultra **$99.99/$199.99** [S15] | Very cheap; bundled storage | Generic; Gems tier coverage unclear [S15] | https://one.google.com/about/google-ai-plans/ |
| **Microsoft 365 Copilot** + Copilot Studio agents | Indirect (enterprise) | SMEs (≤300 users), enterprises | Copilot in Office apps; build agents in Copilot Studio [S16] | Copilot Business **$21/user** (promo $18), enterprise **$30/user** (annual), Studio **$200 per 25k credits** [S16] | Already inside companies' Microsoft 365 | Needs Microsoft 365; complex licensing; not for individuals | https://www.microsoft.com/microsoft-365/copilot |
| **Sintra AI** | **Direct** ("AI employees") | Solo founders, small businesses | 12 role "helpers", shared "Brain AI" knowledge base, 90+ power-ups [S10][S19] | Sintra X (all 12): **$48.50** monthly (sale, list $97), **$15.60** annual; single helper $39 discontinued (2026-11-21) [S10] | Closest concept: named role assistants + shared brain; low price | Marketing/ops roles, not senior BA/Legal/Finance; Arabic not confirmed [S19]; no team accounts (sources differ) [S10] | https://sintra.ai/pricing |
| **Marblism** | **Direct** ("AI employees") | Small businesses | 6 AI employees (inbox, social, leads, SEO, phone, contract review), 50 hours of work [S11] | **$24** annual, **$33** quarterly, **$44** monthly [S11] | Simple bundle; unlimited team members | Narrow roles; top-ups not priced; no free trial [S11] | https://marblism.com/pricing |
| **Lindy** | Direct/indirect (agent builder) | Professionals, SMBs | Build AI agents/automations; credit-based [S21] | Plus **$29.99**, Pro **$99.99**, Max **$199.99** per user; extra $10 per 1,000 credits [S21] | Powerful automations, many integrations | Credits make costs unpredictable; needs setup skill | https://www.lindy.ai/pricing |
| **Relevance AI** | Indirect (B2B agent platform) | Go-to-market teams, enterprises | "AI workforce" builder; actions + vendor credits [S30] | Pro from **$19**, Team from **$234**; may now be Enterprise-only (sources differ) [S30] | Strong for business workflows | Technical; not a personal expert team | https://relevanceai.com/pricing |
| **Motion** (AI Employees) | Indirect | SMBs | Planner + "AI employees", credits [S33] | Starter **~$49/user**; higher tiers $148–$894 (sources conflict) [S33] | Combines tasks/calendar with AI workers | Pricing unclear and expensive | https://www.usemotion.com/pricing |
| **Otter / Fireflies / Read.ai** | Indirect (meeting notes) | Professionals, teams | Recording, transcripts, summaries, action items [S34] | Otter Pro **$8.33** annual / **$16.99**; Fireflies Pro **$10** / **$18**; Read Pro **$15** / **$19.75** [S34] | Mature meeting features; free tiers | Only meetings; no expert team or KB | otter.ai · fireflies.ai · read.ai |
| **HUMAIN Chat** (KSA) | Indirect (local general assistant) | Arabic speakers, KSA first | ALLaM 34B, web search, Arabic dialect speech, Arabic/English switching [S35] | **Free** in KSA (no paid tier found) [S35] | National Arabic model; local trust; free | General chat, not an expert team; no BYO-AI | https://chat.humain.ai |
| **JAIS Chat** (UAE) | Indirect (regional general assistant) | Arabic speakers | Jais 2 model; dialects; Arabic/English [S36] | **Free** [S36] | Arabic-first, free | General chat; 2026 features not verified | App stores |
| **Velents Agent.sa** (KSA/Egypt) | Indirect (B2B Arabic AI employee) | Enterprises (banking, telecom, logistics, health) | Arabic voice/text agent on WhatsApp, Telegram, Instagram; 20+ integrations; data in KSA/Egypt [S37] | **Not public** (sales-led) [S37] | Arabic, local data residency, WhatsApp | Customer-service focus, not an expert team | https://agent.sa |
| **Meta AI** in WhatsApp | Indirect | All WhatsApp users | General assistant built into WhatsApp | Free (not verified) | Only general assistant left on WhatsApp after the ban [S28] | Generic; no curated memory or roles | whatsapp.com |

**Feature comparison matrix** ("Yes" = confirmed by a source; "Partly" = similar but limited; "No" = not offered as
far as we found; "?" = not verified in this phase)

| Feature | Us (planned v1) | ChatGPT | Claude | Sintra | Lindy | Otter/Fireflies | HUMAIN Chat |
|---|---|---|---|---|---|---|---|
| Team of named expert roles | Yes (8) | Partly (custom GPTs) [S26] | Partly (Projects) [S17] | Yes (12 helpers) [S19] | Partly (build your own) | No | No |
| @mention one or several experts in one chat | Yes | ? (feature reported broken) [S26] | No | ? | ? | No | No |
| Curated KB separate from daily memory | Yes | Partly (Projects/memory) | Partly (per-project memory) [S17] | Partly (Brain AI) [S19] | ? | No | ? |
| Daily report with "choose what to store" | Yes | No | No | ? | ? | No | No |
| Scheduled tracking reports | Yes | Yes (3–15 tasks) [S27] | ? | ? | Yes (automations) | No | ? |
| Meeting recording + MoM | Yes | Yes (record mode, English-first) [S27] | ? | ? | ? | Yes [S34] | No |
| Two-way WhatsApp chat | Yes (**at risk**, §9) | No (left WhatsApp) [S28] | No | ? | ? | No | No |
| Arabic + RTL | Yes | Yes (?) | Yes (?) | ? [S19] | ? | ? | Yes [S35] |
| KSA / SAMA compliance focus | Yes | No | No | No | No | No | Partly (local) |
| Bring your own AI account | Yes | n/a | n/a | No | No | No | No |
| Package and sell trained agents | v2 | ? | No | No | ? | No | No |
| Individual price / month | TBD (§7) | $8–$20 | $20 | $15.60–$48.50 | $29.99+ | $8–$19.75 | Free |

**Take-away:** each feature exists somewhere, but **no single product combines them**. Our edge is the combination plus
the local focus. That is easy to copy feature by feature, so speed and quality of the trained knowledge matter
more than any single feature.

---

## 5. Personas

> Personas 2–4 are **hypothetical**, built from the brief's target segments (§2). They need validation with real
> people before v2.

### Persona 1 — Moaaz, owner and primary user (v1)
- **Context:** Senior professional in KSA working across business analysis, product, compliance (SAMA), UX,
  finance, HR and technical topics (brief §1). Sole admin.
- **Goals:** One place to ask experienced experts; keep important knowledge separate from chat noise; be reminded;
  get meetings recorded and summarised; stay current on KSA/SAMA news without searching.
- **Pains:** Switching between many tools; generic chatbots forget context and have no roles; manual news tracking.
- **Current tools:** General AI chatbots (Claude, ChatGPT), notes apps, calendar, meeting recorders, news sites
  (brief §3).
- **Buying trigger / objections:** Not buying. Builds it. Decision rule: "Go" after 1–3 months of use (brief §7).
  Worries: running cost, confidentiality of employer documents.

### Persona 2 — Sara, freelance product/BA consultant, Riyadh (future individual buyer)
- **Context:** Works for 2–4 clients at a time; bilingual; already pays for one AI chatbot (≈$20/month [S12][S13]).
- **Goals:** Produce BRDs, user stories and market notes faster; sound "senior" to clients; track client-industry news.
- **Pains:** Re-explaining context every chat; mixing client knowledge; no help with KSA rules.
- **Current tools:** ChatGPT Plus, Google Docs, Otter/Fireflies free tier [S34], WhatsApp for client chat.
- **Buying trigger / objections:** Trigger is a big client deadline or a first SAMA-regulated client. Objections:
  "I already pay for ChatGPT", setting up an API key, client confidentiality.

### Persona 3 — Khalid, founder/GM of a 25-person company, Jeddah (future SME buyer)
- **Context:** No in-house HR, legal or finance analyst; relies on outside consultants.
- **Goals:** Quick answers on HR, contracts, budgets and feasibility; meeting minutes for management meetings.
- **Pains:** Consultant cost and wait time; staff use AI informally with company data (as Deloitte found [S46]).
- **Current tools:** WhatsApp groups, Microsoft 365 or Google Workspace, an accountant, ad-hoc ChatGPT.
- **Buying trigger / objections:** Triggered by hiring, ZATCA/e-invoicing or a funding application. Objections: data
  location (PDPL), "is this legal advice?", per-seat cost vs Copilot Business at $21 [S16].

### Persona 4 — Noura, Head of PMO/Compliance at a mid-size financial firm, Riyadh (future enterprise buyer)
- **Context:** Regulated by SAMA/CMA; strict data and vendor rules.
- **Goals:** A shared Knowledge Base for the team; regulatory tracking; consistent BA/PMO documents.
- **Pains:** Teams use unapproved AI tools; regulatory change tracking is manual.
- **Current tools:** Microsoft 365 Copilot (maybe), SharePoint, external legal advisers, regulatory news services.
- **Buying trigger / objections:** Triggered by a new regulation or audit finding. Objections: data residency and
  cross-border transfer [S39], vendor due diligence, the draft SDAIA Responsible AI Policy [S40], single-founder vendor risk.

---

## 6. Customer journey (primary persona)

```mermaid
journey
  title Moaaz — first 3 months with MoaazTech Squad (v1)
  section Set up
    Connect own AI account (API key): 2: Moaaz
    Load knowledge for each agent: 3: Moaaz
    Connect WhatsApp and email, set daily report time: 3: Moaaz
  section Daily use
    Ask one agent or @mention several: 5: Moaaz
    Upload a document and get a cross-checked answer: 4: Moaaz
    Record a meeting and get MoM: 4: Moaaz
    Get reminders on WhatsApp: 4: Moaaz
  section Learn and improve
    Read daily report and choose what to store: 4: Moaaz
    Rate and correct answers: 3: Moaaz
    Receive scheduled KSA/SAMA tracking report: 5: Moaaz
  section Decide
    Review usage, cost and ratings after 1-3 months: 4: Moaaz
    Go / no-go decision for v2: 3: Moaaz
```

Low-score moments (where design must help): **AI account setup** (API keys are unfamiliar, §8), **knowledge
loading** (time-consuming), **rating/correcting** (feels like extra work), so make it one tap.

---

## 7. Pricing & business model options

### 7.1 Observed price points (USD/month, 2026-11-21)

| Category | Product | Price | Includes AI usage? | Source |
|---|---|---|---|---|
| AI-employee bundle | Sintra X (12 helpers) | $15.60 annual – $48.50 monthly | Yes | [S10] |
| AI-employee bundle | Marblism (6 employees) | $24 annual – $44 monthly | Yes (50 hours) | [S11] |
| Agent builder | Lindy | $29.99 – $199.99 per user | Yes (credits) | [S21] |
| General assistant | ChatGPT Go / Plus | $8 / $20 | Yes | [S12] |
| General assistant | Claude Pro | $20 ($17 annual) | Yes | [S13] |
| General assistant | Google AI Plus / Pro | $4.99 / $19.99 | Yes | [S15] |
| Team seat | ChatGPT Business / Claude Team Standard | $20–25 / $20–25 per seat | Yes | [S12][S13] |
| Team seat | Microsoft Copilot Business | $21 per user (+ M365) | Yes | [S16] |
| Meeting notes | Otter / Fireflies / Read Pro | $8.33–$19.75 | Yes | [S34] |
| Local Arabic | HUMAIN Chat / JAIS Chat | Free | Yes | [S35][S36] |

**Key insight:** every competitor price **includes the AI**. With BYO-AI, our buyer pays us **plus** their AI provider.
Their total cost must stay close to what they pay today, so our platform fee has to sit **below** the bundles.

### 7.2 Business model options

| Option | Description | Pros | Cons |
|---|---|---|---|
| A. Brief structure: per agent / pack / full team / org per seat, monthly, BYO-AI | As in brief §6 | Low entry price; packs raise order value; seats scale with company size; we carry no AI cost | Buyer pays twice (us + AI provider); API-key onboarding is hard for non-technical people; per-agent pricing invites "just buy one" |
| B. Option A + optional **"managed AI" add-on** (we include AI usage through our own provider account, with a usage cap) | Buyer chooses BYO or managed | Removes the biggest onboarding barrier; prices comparable to Sintra/ChatGPT | We carry AI cost and margin risk; needs metering; changes the brief's "platform never pays AI" principle |
| C. Full team only (one plan) + org seats | Simplest offer like Sintra/Marblism | Easy to understand and sell | Higher entry price; loses "single expert" buyers |
| D. Free tier (1 agent, limited) + paid plans | Freemium | Matches free local rivals (HUMAIN/JAIS); grows trial | Support cost; free users still need an AI key |
| E. Enterprise licence / private deployment (annual) | Custom agents, data in KSA | Large contracts; meets data-residency demands | Long sales cycle; heavy for a one-person company |

### 7.3 Recommended price ranges for v2 (**Recommendation, not market data**)

Platform fee only (AI usage paid by the buyer to their provider). SAR shown at 3.75 SAR per USD (conversion
assumption).

| Plan | Recommended range | Why |
|---|---|---|
| Single agent | **$6–9 / month** (SAR 22–34) | Below a ChatGPT/Claude plan ($20) so "agent + own AI" stays affordable; Sintra's single helper at $39 was discontinued [S10] |
| Pack (3 agents, e.g. BA+PM+UX) | **$15–19 / month** (SAR 56–71) | ≈ 30% cheaper than 3 single agents; in line with Sintra annual ($15.60) / Marblism annual ($24) [S10][S11] |
| Full team (8+ agents) | **$25–35 / month** (SAR 94–131) | Below Lindy Plus ($29.99) plus AI; similar to Marblism monthly ($44) once AI cost is added [S11][S21] |
| Organization | **$12–20 per seat per pack / month**, min. 3 seats; full team $25–30 per seat; enterprise annual by quote | Must sit below Copilot Business ($21) and ChatGPT/Claude team seats ($20–25), which include AI [S12][S13][S16] |
| Discount | 15–20% for annual billing (owner said **monthly only**: decision D4) | Every competitor checked offers annual discounts [S10][S11][S13][S34] |

Validate with 10–20 interviews from Personas 2–3 before fixing prices (phase 03 or a v2 discovery step).

---

## 8. Bring-your-own-AI — what is possible today

| Provider | Can a third-party app use the user's consumer subscription? | What is allowed | Source |
|---|---|---|---|
| **Anthropic (Claude Free/Pro/Max)** | **No.** Using OAuth tokens from Free/Pro/Max accounts in any other product "is not permitted and constitutes a violation of the Consumer Terms". Third parties may not offer Claude.ai login. Enforcement from Jan 2026, clarified Feb 2026 | Claude **API key** (separate, pay-as-you-go billing) | [S20] |
| **Google (Gemini / Google AI Pro, Ultra)** | **No** sanctioned way. "Sign in with Google" is identity only. Unofficial use of Gemini CLI tokens was banned in Feb 2026 and accounts were suspended | Gemini **API key** from Google AI Studio (has a free tier; limits shown per project) | [S22][S47] |
| **OpenAI (ChatGPT Go/Plus/Pro)** | **Yes, in participating apps.** "Sign in with ChatGPT" lets subscribers spend their plan usage in participating commercial apps. Users set weekly caps per app; when the cap is reached, usage stops (no automatic billing). Launched with 16 partners (Sept 2026). **How a new app becomes a participant was not found** | Sign in with ChatGPT (identity + optional plan usage) or OpenAI **API key** | [S23][S24] |
| **OpenRouter** (one account, many models incl. Claude, GPT, Gemini) | n/a (not a chat subscription) | **OAuth PKCE "connect" flow:** user signs in to OpenRouter, approves the app, and the app receives an API key tied to the user's account. User pays OpenRouter credits | [S25] |

**Implications for onboarding non-technical buyers (v2):**
1. **Brief risk R1 is confirmed** for Claude and Gemini: their buyers must create an API key and add a payment
   method on a developer console. That is a separate bill from their chat plan.
2. **The easiest path today** is (a) **"Continue with ChatGPT"** for buyers who already pay for ChatGPT, *if* we can
   join the programme, and (b) an **OpenRouter "Connect" button**, which gives one login and one bill for many models,
   with no copy-pasting keys.
3. A **guided step-by-step wizard** (with screenshots in Arabic and English) is still needed for direct API keys.
4. Option B in §7.2 (**managed AI add-on**) is the fallback if onboarding conversion is low.
5. For **v1** (owner only), an API key or OpenRouter is simple and fully allowed. **Do not** route the owner's
   Claude Pro/Max subscription through the platform. It breaks Anthropic's terms [S20].

---

## 9. WhatsApp Business Platform — pricing and policy

### 9.1 Pricing model (as of 2026-11-21)
- **Per-message billing** since **1 July 2025** (replaced per-conversation pricing). Only messages the business
  sends are charged. Messages from the user are free [S31].
- **Categories:** marketing, utility, authentication (template messages) and service (free-form replies) [S31][S32].
- **Change on 1 Oct 2026:** service messages and utility templates inside the 24-hour customer-service window
  **moved from free to chargeable** [S32][S48]:
  - **1,000 free service messages per business phone number per calendar month**, then charged at the country's
    utility rate. Utility templates have **no** free allowance [S32].
  - Marketing and authentication templates are charged whether or not a window is open [S48].
  - Ads-started conversations (click-to-WhatsApp) keep a longer free window [S32][S48].
  - ⚠️ A cached copy of Meta's own page still said in-window utility templates are free. It likely predates the
    change. **Confirm on Meta's pricing page in phase 04** [S48].
- **Saudi Arabia rates (USD per message, from resellers; check Meta's rate card):**

  | Category | Rate (KSA) | Source / effective date |
  |---|---|---|
  | Marketing | $0.0551 – $0.0576 | Bird (date not shown); Sleekflow & ChatMaxima (1 Oct 2026) [S49][S50][S51] |
  | Utility / authentication / service (after free tier) | $0.0107 – $0.0157 | Same [S49][S50][S51] |
  | Authentication – international | $0.0648 – $0.0688 | Same [S49][S50] |

- **v1 cost estimate (Estimate):** owner messages first → agent replies are service messages (≈ 20–30/day, under the
  1,000/month free tier). Scheduled items outside the window (daily report, reminders, tracking alerts) ≈ 3–6 utility
  templates/day × 30 × ~$0.011–0.016 ≈ **$1–3 per month**. If replies exceed 1,000/month, add ≈ $0.011–0.016 each.
  Meta can change rates each quarter [S48].

### 9.2 ⚠️ Policy: general-purpose AI assistants banned on the Business API
- Meta's WhatsApp Business Solution terms bar AI providers (LLMs, generative AI platforms, general-purpose AI
  assistants) **when AI is the primary (rather than incidental or ancillary) functionality**, "as determined by Meta
  in its sole discretion". This applies to new users since **15 Oct 2025** and to all businesses since **15 Jan 2026**
  [S28][S29]. ChatGPT and Perplexity left WhatsApp as a result [S28].
- Bots that serve a specific business function (support, sales, notifications, updates) remain allowed [S29].
- **Impact on us:** "chat with any of 8 expert agents on WhatsApp" looks like a general-purpose AI assistant.
  - **v1:** risk that Meta restricts the owner's business number. Notifications/reminders/reports are clearly allowed
    business messages. Open Q&A chat is the grey area.
  - **v2:** selling "AI agents on WhatsApp" would very likely conflict with the policy.
- **Options for the owner (decision D1):** (a) keep two-way WhatsApp chat in v1 and accept the risk; (b) limit
  WhatsApp to the **Coordinator** (reminders, reports, notes, MoM requests, quick commands) and keep open expert Q&A
  in the web app; (c) add another channel (e.g. Telegram; terms **not verified**). Our view: **(b)** is the
  safest for v1 and the only realistic one for v2. **This changes a v1 Must-have, so it needs a change request
  (CR-2).**

---

## 10. Regulatory scan — KSA (facts only, not legal advice)

| Topic | Key facts | Relevance to us | Source |
|---|---|---|---|
| **PDPL** (Personal Data Protection Law) | Fully enforceable since **14 Sept 2024**. Breach notice to SDAIA within **72 hours**. Fines up to **SAR 5 M** (can double for repeat offences). Disclosing sensitive data with intent to harm: up to 2 years' prison and/or SAR 3 M. Some controllers must register with SDAIA | Uploaded documents may hold personal data of clients/colleagues. v1: the owner and his employer are responsible for what he uploads. v2: we become a processor/controller for customers | [S39][S52][S53] |
| **Cross-border transfer** | Transfer Regulation amended **Sept 2024**. SDAIA Standard Contractual Clauses. Risk assessment needed for safeguard-based or large/continuous sensitive transfers (guideline Feb 2025). PDPL still applies after onward transfer | Sending document text to AI providers or cloud hosting **outside KSA is a cross-border transfer**. Affects hosting choice and AI provider choice (phase 04) and enterprise sales (Persona 4) | [S54][S55] |
| **SDAIA AI guidance** | AI Ethics Principles (Sept 2023). Generative AI Guidelines for the public and developers (Jan 2024), **non-binding**. **Draft Responsible AI Policy** (Nov 2026 consultation) would make principles **mandatory** first for high-risk sectors and large companies | Not binding on v1. Expect enterprise buyers (v2) to ask for compliance with SDAIA principles: transparency, human oversight, disclaimers | [S40][S56] |
| **SAMA** | No standalone SAMA AI rulebook for banks found. SAMA uses its Cyber Security Framework, counter-fraud framework and sandboxes. SDAIA–SAMA agreements on data protection | We are **not** a bank or financial institution and give information only, so SAMA licensing does not apply to us (our reading). Regulated buyers (Persona 4) will apply SAMA vendor/outsourcing and cyber rules to us | [S57] |
| **CMA (Capital Market Authority)** | Investment advice on securities needs a CMA licence or FinTech permit. Robo-advisory framework approved March 2026. Fines for unlicensed advice, e.g. **SAR 250k** for advice via social media | The **Finance agent** must not give personalised buy/sell recommendations when sold (v2). Add a disclaimer and limit scope. Suggested change request CR-4 | [S41][S42] |
| **Other (from brief)** | GDPR when EU users arrive; PCI DSS and ZATCA e-invoicing when selling starts | v2 only | Brief §9 |

---

## 11. SWOT

| Strengths | Weaknesses |
|---|---|
| Unique combination: named expert team + @mentions + curated KB + daily report + tracking + Coordinator (§4) | One-person team. Big platforms ship faster |
| Local angle: Arabic/RTL, KSA/SAMA/CMA knowledge | BYO-AI makes onboarding harder and the buyer pays twice (§8) |
| Near-zero running cost: no AI cost for the platform | Value depends on quality of trained knowledge, which takes owner time |
| Owner is also the first expert user and trainer (real feedback) | Not proven yet; no brand |
| **Opportunities** | **Threats** |
| 45% of Saudi internet users already use AI; Saudi workers use GenAI more than the global average [S6][S46] | ChatGPT/Claude/Gemini keep adding projects, memory, tasks and meetings at $5–$20 [S12–S15][S27] |
| Fast agentic-AI growth in KSA/UAE (~46–48% a year) [S4][S5] | Meta's WhatsApp AI-provider ban [S28]; providers blocking subscription use [S20][S22] |
| SMEs lack in-house HR/legal/finance (1.3 M enterprises) [S9] | Free national Arabic assistants (HUMAIN, JAIS) [S35][S36] |
| "Sign in with ChatGPT" / OpenRouter connect can simplify BYO-AI [S23][S25] | Regulatory tightening (draft mandatory SDAIA policy, CMA licensing) [S40][S41] |
| Enterprises want approved, governed AI instead of shadow use [S46] | Cheap AI-employee bundles (Sintra, Marblism) [S10][S11] |

---

## 12. Risks

| # | Risk | Type | Likelihood | Impact | Mitigation |
|---|---|---|---|---|---|
| RK1 | Meta restricts the WhatsApp number because two-way chat is a general-purpose AI assistant [S28] | Legal / platform | Medium (v1), High (v2) | High | Decision D1: limit WhatsApp to Coordinator use; keep open Q&A in web; have a fallback channel; review Meta terms in phase 04 |
| RK2 | WhatsApp costs rise (service messages now charged; quarterly rate changes) [S32][S48] | Financial | High | Low (v1) | Batch scheduled items into one daily message; prefer in-app/email/PWA push; monitor rates |
| RK3 | Buyers can't or won't set up API keys (R1) [S20][S22] | Market / technical | High (v2) | High | OpenRouter connect, "Continue with ChatGPT" if eligible, guided wizard, optional managed-AI add-on |
| RK4 | AI providers change terms again (e.g. block BYO keys in multi-tenant apps) | Legal / technical | Low–Medium | High | Model-agnostic design; support 3+ providers; watch terms with the Legal agent's tracking |
| RK5 | Wrong legal/financial/HR advice; unlicensed investment advice under CMA rules [S41][S42] | Legal / regulatory | Medium | High | Disclaimers on Legal, Finance and HR; cited sources; cross-checks; no personalised securities recommendations |
| RK6 | Confidential employer/client data leaves KSA via AI provider or hosting [S54] | Legal (PDPL) | Medium | High | Clear data-flow notice; option for providers/regions with KSA or approved hosting; encryption; delete-all; phase 04/07 review |
| RK7 | Big platforms copy the expert-team concept at $5–$20 including AI | Market | High | Medium | Focus on local depth (KSA rules, Arabic), curated knowledge packs, WhatsApp/Coordinator workflow |
| RK8 | Market numbers are from one or two analyst firms; real demand for paid packs (A3) unknown | Market | Medium | High | Treat v2 as conditional; run 10–20 buyer interviews and a pre-sale/waitlist test before building payments |
| RK9 | Prompt injection through web pages or uploaded files makes agents leak data or act wrongly | Technical / security | Medium | Medium–High | Content isolation and output checks; no external actions in v1; phase 07 testing |
| RK10 | KSA regulatory sources hard to track automatically (A4) | Technical | Medium | Medium | Watchlists of official pages; "last checked" dates on KB items; owner review |

---

## 13. Unique value proposition

**For** Arabic- and English-speaking professionals and growing companies in Saudi Arabia and the Gulf,
**MoaazTech Squad is** a private team of senior AI experts (BA, product, legal/compliance, UX, finance, HR, tech and a
coordinator) that you can @mention one by one or together. **Unlike** general chatbots and generic "AI employee"
bundles, it **keeps your core knowledge separate from daily chat, tracks KSA/SAMA and market news for you, runs your
meetings, notes and reminders, and works with the AI account you already choose**, so you keep control of your data
and your AI costs.

---

## 14. Recommendation

**Go / Pivot / No-go: GO for v1 (personal use), with conditions. v2 commercial launch: conditional GO, decided
after the v1 trial.**

Reasoning:
- **v1 is low-risk and high-learning:** near-zero running cost (only WhatsApp at about $1–3/month, Estimate) and the
  owner is the user, so there is no market risk in v1.
- **The concept is differentiated as a combination** (§4), and the local angle (Arabic, KSA/SAMA/CMA) is real. But
  each piece exists elsewhere at $0–$20 including AI, so the **paid v2 market is crowded** and assumption A3 is still
  unproven.
- **Two findings change the plan and need owner decisions:** the WhatsApp AI-provider policy (D1) and the WhatsApp
  pricing change. **BYO-AI is feasible** but harder than the brief hoped for Claude/Gemini users (D2).

**Conditions for GO:**
1. Owner decides WhatsApp scope (D1) and the brief is updated through a change request.
2. v1 connects AI through API keys and/or OpenRouter. Subscription credentials are never used (Anthropic terms).
3. Finance and HR get the "information, not licensed advice" disclaimer (CR-4).

**Proposed v1 scope (Must-haves)** — unchanged from brief §8, except item 14 pending D1:
- Single owner/admin account; 8 agents with defined roles; add agents by configuration
- Chat threads, @mention routing (one or many agents), multi-agent discussion with cross-checked answers
- Text and voice input; document upload; live web lookups with cited sources
- Knowledge Base memory vs daily memory; daily report at an owner-set time with "choose what to store"
- Scheduled tracking/report tasks per agent
- Coordinator: notes, reminders, meeting recording/transcription, summaries, MoM, task and time list
- Notifications in-app, by email and by WhatsApp
- **Two-way WhatsApp chat — scope per decision D1** (recommended: Coordinator commands, reports and reminders;
  open expert Q&A in the web app)
- Training: knowledge upload, instructions/style editing, rating and correcting answers
- Connect own AI provider (API key / OpenRouter; model-agnostic)
- Arabic + English, RTL/LTR; responsive web app
- Privacy basics: encryption, access control, export and delete-all (brief §9)

**Suggested change requests to the approved Idea Brief** (not edited here; for the owner to approve via `cr/` PRs):

| CR | Brief section | Finding | Suggested change |
|---|---|---|---|
| CR-1 | §10 R2 | "Agent replies inside the 24-hour window are free" is no longer true since 1 Oct 2026: 1,000 free service messages/number/month, utility templates always charged [S32] | Update R2 text and A6 |
| CR-2 | §4.7, §8 (WhatsApp two-way chat) | Meta bans general-purpose AI assistants on the Business API since 15 Jan 2026 [S28][S29] | Re-scope WhatsApp chat per D1; add risk |
| CR-3 | §10 R1, A5 | Claude/Gemini subscriptions cannot be used; ChatGPT plans can in participating apps; OpenRouter connect exists [S20][S22][S23][S25] | Update R1/A5 with these facts |
| CR-4 | §4.1 (Finance, HR), §9 Compliance | CMA licence needed for investment advice [S41][S42] | Add "information, not licensed advice" disclaimer to Finance and HR; no personalised securities recommendations |

---

## 15. Sources

All accessed **2026-11-21** through web search (pages not opened directly; see the limitation at the top).

1. [S1] MarketsandMarkets — AI Agents Market, $7.84 B (2025) → $52.62 B (2030): https://www.marketsandmarkets.com/Market-Reports/ai-agents-market-15761548.html
2. [S2] BCC Research — AI Agents market to grow 43.3% annually ($8 B → $48.3 B): https://www.bccresearch.com/pressroom/ait/ai-agents-market-to-grow-433-annually
3. [S3] Grand View Research via PR Newswire — AI agents market $50.31 B by 2030: https://www.prnewswire.co.uk/news-releases/ai-agents-market-size-to-hit-50-31-billion-by-2030-at-cagr-45-8---grand-view-research-inc-302447061.html
4. [S4] MarketsandMarkets — Saudi Arabia Agentic AI Market: https://www.marketsandmarkets.com/Market-Reports/geography/agentic-ai-market/Saudi-Arabia
5. [S5] MarketsandMarkets — UAE Agentic AI Market: https://www.marketsandmarkets.com/Market-Reports/geography/agentic-ai-market/UAE
6. [S6] Zawya / CST Saudi Internet Report 2025 — AI adoption 45.2% of internet users: https://www.zawya.com/en/business/ai-shaping-digital-future/ai-adoption-more-than-doubles-in-saudi-arabia-reaching-45.2-of-internet-users-426198
7. [S7] CST Saudi Internet 2025 (WhatsApp most used app, 93%; reported by Al Watan): https://www.cst.gov.sa/en/knowledge-center/reports/saudi-internet-25 ; https://www.alwatan.com.sa/ampArticle/1183380
8. [S8] IMARC — GCC Artificial Intelligence Market: https://www.imarcgroup.com/gcc-artificial-intelligence-market
9. [S9] Qoyod SME Report 2026 (1.3 M enterprises vs 1.7 M registrations, citing Monsha'at): https://www.qoyod.com/en/reports/saudi-smes-2026/ ; Monsha'at SME Monitor Q2 2025: https://www.monshaat.gov.sa/sites/default/files/2025-09/V5.0%20Monsha%27at%20SMEM%20Report%20-%20Q2-25.pdf
10. [S10] Sintra AI pricing (official page and eesel review): https://sintra.ai/pricing ; https://www.eesel.ai/blog/sintra-ai-pricing ; https://www.capterra.com/p/10129220/sintra-ai/
11. [S11] Marblism pricing (official and help centre): https://marblism.com/pricing ; https://help.marblism.com/en/articles/12714889-marblism-pricing-plans-billing-cadence ; https://www.eesel.ai/blog/marblism-pricing
12. [S12] ChatGPT pricing (official page; MacRumors on Go, Jan 2026): https://chatgpt.com/pricing ; https://www.macrumors.com/2026/01/16/chatgpt-go-now-available-worldwide/
13. [S13] Claude pricing (official): https://claude.com/pricing
14. [S14] Claude Team seat details (secondary): https://tokenkarma.app/blog/claude-pro-max-team-pricing-september-2026/
15. [S15] Google AI plans (official; 9to5Google, TechRepublic): https://one.google.com/about/google-ai-plans/ ; https://9to5google.com/2026/06/08/google-ai-plus-price-drop/ ; https://www.techrepublic.com/article/news-google-ai-plus-price-drops/
16. [S16] Microsoft 365 Copilot Business (Microsoft blog; Microsoft Tech Community): https://www.microsoft.com/en-us/microsoft-365/blog/2025/12/02/microsoft-365-copilot-business-the-future-of-work-for-small-businesses/ ; https://techcommunity.microsoft.com/t5/microsoft-365-copilot-blog/act-now-lock-in-current-pricing-on-microsoft-365-copilot/ba-p/4502628
17. [S17] Claude Projects and memory (guides): https://www.educative.io/courses/claude-ai-guide/claude-projects-and-memory ; https://uravation.com/media/claude-memory-feature-complete-guide-2026/
18. [S18] Anthropic supported countries: https://www.anthropic.com/supported-countries
19. [S19] Sintra help centre — What is Sintra / Brain AI: https://help.sintra.ai/en/articles/12266334-what-is-sintra ; https://help.sintra.ai/en/articles/12929367-brain-ai-explained
20. [S20] Anthropic ban on third-party subscription use (The Register, WinBuzzer, Feb 2026): https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access ; https://winbuzzer.com/2026/02/19/anthropic-bans-claude-subscription-oauth-in-third-party-apps-xcxwbn/ ; Consumer Terms: https://www.anthropic.com/legal/consumer-terms
21. [S21] Lindy pricing (Latenode, Dupple reviews, Sept–Nov 2026): https://latenode.com/blog/lindy-ai-pricing ; https://dupple.com/learn/lindy-ai-pricing
22. [S22] Google AI developer forum — no sanctioned subscription access for third-party apps: https://discuss.ai.google.dev/t/gemini-subscription-access-for-third-party-apps-is-a-sanctioned-program-planned/175577 ; https://discuss.ai.google.dev/t/supported-gemini-subscription-access-for-a-third-party-vs-code-extension/189889/2 ; https://developer.puter.com/tutorials/gemini-oauth/
23. [S23] OpenAI Help — Sign in with ChatGPT; Using your ChatGPT plan in other apps: https://help.openai.com/en/articles/20001410-sign-in-with-chatgpt ; https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites ; https://developers.openai.com/siwc/quickstart
24. [S24] The New Stack — Sign in with ChatGPT plan usage (29 Sept 2026): https://thenewstack.io/sign-in-with-chatgpt/
25. [S25] OpenRouter docs — OAuth PKCE: https://openrouter.ai/docs/use-cases/oauth-pkce ; https://openrouter.ai/docs/guides/overview/auth/oauth
26. [S26] GPT mentions (Voicebot, Jan 2024), community report it stopped working; OpenAI group chats: https://voicebot.ai/2024/01/29/openai-is-rolling-out-gpt-mentions-in-chatgpt-to-invoke-custom-gpts/ ; https://community.openai.com/t/why-does-the-custom-gpt-mention-feature-no-longer-work/1370980 ; https://openai.com/index/group-chats-in-chatgpt/
27. [S27] OpenAI Help — Scheduled tasks; Record mode; Meetings plugin: https://help.openai.com/en/articles/10291617-creating-and-managing-tasks-in-chatgpt ; https://help.openai.com/en/articles/11487532-record-mode-in-chatgpt ; https://help.openai.com/en/articles/20001546-the-meetings-plugin-in-chatgpt
28. [S28] TechCrunch — WhatsApp bars general-purpose chatbots (18 Oct 2025); Gulf News: https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/ ; https://gulfnews.com/technology/no-more-chatgpt-and-perplexity-on-whatsapp-meta-bans-major-ai-chatbots-from-2026-1.500316016
29. [S29] respond.io — WhatsApp general-purpose chatbot ban explained: https://respond.io/blog/whatsapp-general-purpose-chatbots-ban
30. [S30] Relevance AI pricing (official docs; eesel; PricingSaaS): https://relevanceai.com/docs/get-started/pricing ; https://www.eesel.ai/blog/relevance-ai-pricing ; https://pricingsaas.com/companies/relevanceai
31. [S31] Meta — Pricing on the WhatsApp Business Platform: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
32. [S32] respond.io — WhatsApp pricing change 2026: https://respond.io/blog/whatsapp-pricing-change-2026
33. [S33] Motion pricing (Capterra, CostBench, Dupple; conflicting): https://www.capterra.com/p/214264/Motion/pricing ; https://costbench.com/software/ai-productivity/motion/calculator/ ; https://dupple.com/pricing/motion
34. [S34] Meeting assistant pricing (Fireflies blog; Dupple; Claap): https://fireflies.ai/blog/fireflies-vs-read-ai/ ; https://dupple.com/learn/read-ai-pricing ; https://www.claap.io/blog/otter-pricing
35. [S35] Arab News — HUMAIN Chat launches in KSA (Aug 2025); Gulf News: https://www.arabnews.com/node/2613023 ; https://gulfnews.com/world/gulf/saudi/saudi-arabia-launches-humain-chat-its-most-advanced-arabic-ai-1.500246219
36. [S36] JAIS Chat (G42 news; App Store): https://www.g42.ai/resources/news/core42-launches-jais-chat ; https://apps.apple.com/app/id6480010004
37. [S37] Velents Agent.sa (Zawya; Sharikat Mubasher; Middle East AI News): https://www.zawya.com/en/press-release/companies-news/velents-raises-15mln-and-launches-agentsa-the-first-fully-arabic-ai-employee-mbli6lzb ; https://www.middleeastainews.com/p/velents-raises-15-million-for-arabic
38. [S38] Wamda / Sharikat Mubasher / Arab News — Wittify.ai, WideBot, Maqsam: https://www.wamda.com/index.php/2025/07/wittifyai-secures-1-5-pre-seed-upscale-conversational-ai ; https://www.sharikatmubasher.com/media-hub/news/21511395/widebot-ai-unveils-groundbreaking-arabic-voice-ai-for-whatsapp-business ; https://www.arabnews.com/node/2589697
39. [S39] Morgan Lewis — PDPL transition period ends 14 Sept 2024: https://www.morganlewis.com/pubs/2024/09/saudi-arabia-personal-data-protection-law-transition-period-ends-september-14
40. [S40] Clifford Chance — SDAIA draft Responsible AI Policy (Nov 2026): https://www.cliffordchance.com/content/dam/cliffordchance/briefings/2026/11/responsible-ai-policy-shift-guiding-regime-supervisory-one.pdf
41. [S41] Al Tamimi — CMA approves robo-advisory regulation (13 Mar 2026): https://www.tamimi.com/news/capital-market-authority-approves-the-regulation-of-robo-advisory-services-key-takeaways-for-financial-market-participants/
42. [S42] Zawya — Saudi CMA fines unlicensed investment adviser; CMA news: https://www.zawya.com/en/capital-markets/equities/saudi-cma-imposes-fine-on-unlicensed-investment-advisor-olbh72pj ; https://cma.gov.sa/en/MediaCenter/NEWS/Pages/CMA_N_4054.aspx
43. [S43] DataReportal — Digital 2025: Saudi Arabia (33.9 M internet users): https://datareportal.com/reports/digital-2025-saudi-arabia
44. [S44] Argaam — 12.9 M social insurance subscribers in Q2 2025: https://www.argaam.com/en/article/articledetail/id/1850829
45. [S45] Arab News — 80% of Saudi adults use AI tools: https://www.arabnews.com/node/2604816
46. [S46] Khaleej Times (Oliver Wyman) and Consultancy-me (Deloitte) on Saudi workplace GenAI use: https://khaleejtimes.com/business/tech/saudi-workers-use-ai-more-than-global-peers ; https://www.consultancy-me.com/news/13475/generative-ai-is-gradually-becoming-the-default-for-saudis-in-the-workplace
47. [S47] Google — Gemini API pricing / free tier: https://ai.google.dev/gemini-api/docs/pricing
48. [S48] Zoho / Kommo / Zendesk — WhatsApp pricing changes effective 1 Oct 2026: https://help.zoho.com/portal/en/community/topic/whatsapp-message-pricing-changes-effective-october-1-2026-21-9-2026 ; https://support.kommo.com/docs/updated-pricing-rules-for-whatsapp-business ; https://support.zendesk.com/hc/en-us/articles/11113277351322-Announcing-upcoming-changes-to-WhatsApp-Business-messaging-pricing
49. [S49] Sleekflow — WhatsApp Business API pricing (KSA row): https://help.sleekflow.io/en_US/whatsapp/pricing
50. [S50] Bird — WhatsApp pricing Saudi Arabia: https://bird.com/products/whatsapp/pricing/sa
51. [S51] ChatMaxima — WhatsApp API pricing Saudi Arabia (effective 1 Oct 2026): https://chatmaxima.com/whatsapp-api-pricing/saudi-arabia/
52. [S52] DLA Piper — Data Protection in Saudi Arabia: https://www.dlapiperdataprotection.com/index.html?c=SA&t=law
53. [S53] CMS — Saudi Arabia data protection guide; one-year anniversary of PDPL: https://cms.law/en/int/expert-guides/cms-expert-guide-to-data-protection-and-cyber-security-laws/saudi-arabia ; https://cms.law/en/are/legal-updates/one-year-anniversary-saudi-personal-data-protection-law
54. [S54] Baker McKenzie — Updated Data Transfer Regulations and SCCs: https://insightplus.bakermckenzie.com/bm/data-technology/saudi-arabia-updates-data-transfer-regulations-and-introduces-the-first-set-of-standard-contractual-clauses
55. [S55] Clyde & Co — Risk Assessment Guidelines for transfers (Mar 2025): https://www.clydeco.com/en/insights/2025/03/update-on-saudi-arabia-risk-assessment-guidelines
56. [S56] Arab News — SDAIA generative AI guidelines (Jan 2024); Baker McKenzie on AI Ethics Principles: https://arabnews.com/node/2440521 ; https://insightplus.bakermckenzie.com/bm/data-technology/saudi-arabia-saudi-data-and-artificial-intelligence-authority-reveals-ai-ethics-principles-20
57. [S57] SAMA / AI in Saudi finance (Arab News on SDAIA–SAMA agreements; RMG): https://www.arabnews.pk/node/2589226 ; https://www.rmg-sa.com/en/ai-in-the-financial-sector/

---

## 16. Open questions

### Decisions needed from the owner
| # | Decision | Options | Our suggestion |
|---|---|---|---|
| D1 | WhatsApp two-way chat under Meta's AI-provider policy | (a) keep full chat, accept risk; (b) Coordinator-only on WhatsApp, expert Q&A in web; (c) add another channel | (b) for v1 and v2 → change request CR-2 |
| D2 | How v1 connects to AI | Direct API keys / OpenRouter / both | Both, so the owner can compare cost; never use subscription logins |
| D3 | Finance and HR disclaimers | Add / don't add | Add (CR-4) |
| D4 | Annual discount in v2 | Monthly only (brief) / add annual option | Keep monthly for individuals; annual for enterprise (already in brief) plus optional annual discount for all |
| D5 | Approve the suggested change requests CR-1 to CR-4 | Open `cr/` PRs / defer | Open CR-1 to CR-4 before phase 03 starts work that depends on them |

### Owner decisions (2026-11-21)
| # | Decision |
|---|---|
| D1 | ✅ **(b) + (c):** WhatsApp is limited to the Coordinator (reminders, reports, notes, commands); open expert Q&A stays in the web app. **Telegram and Microsoft Teams are added as channels.** Their terms, costs and limits weren't researched in this phase and must be verified in phase 04 (brainstorm item 33 moves from Could to Must) |
| D2 | ✅ Both direct API keys and OpenRouter; never Claude/Gemini subscription logins |
| D3 | ✅ "Information, not licensed advice" disclaimer on Finance and HR (as well as Legal) |
| D4 | ✅ v2 offers an optional annual-billing discount for all plans (monthly stays the default) |
| D5 | ✅ All change requests go into one CR PR, **CR-001**, which updates the Idea Brief. Merge it before phase 03 starts |

### Open questions / unverified
1. **Vendor pages could not be opened directly** in this session (only search results). All prices should be
   re-checked on the vendor pages, especially ChatGPT Pro ($100/$200/$500 tiers reported), Motion (conflicting) and
   Relevance AI (may be Enterprise-only now).
2. **Meta's official pricing page** cached text still says in-window utility templates are free; resellers say this
   changed on 1 Oct 2026. Confirm in phase 04.
3. **Meta's exact policy text** on AI providers was seen only via press/vendor summaries. Whether a personal
   Coordinator-style assistant counts as "incidental" AI is Meta's decision and **not verifiable** in advance.
4. **How an app can join "Sign in with ChatGPT" plan usage** (open programme or invited partners only): not found.
5. **Telegram as a fallback channel:** terms and costs not checked.
6. **SOM** is our estimate only. No KSA-specific willingness-to-pay data was found for "AI expert team" subscriptions.
7. **Sintra/Marblism Arabic support** and Meta AI pricing on WhatsApp not confirmed.
8. **Whether ChatGPT's per-GPT @mentions still work** is unclear (community reports say it stopped).
9. Market-size figures for KSA/UAE agentic AI come from a single publisher (MarketsandMarkets) and were not
   confirmed by a second source.
