# Pre-production roadmap (owner list of 2026-12-14)

Status: **draft for the owner's review.** Nothing here is approved. Product decisions need a change request (CR) per CLAUDE.md §4.
Production deploy (phase 09) is **on hold** until the owner says all enhancements are done.

## 1. Answers to the owner's two "did we implement it?" questions

| Question | Answer | Where |
|---|---|---|
| Users use their own AI subscription, not the owner's | **Partly.** v1 lets the single owner connect an AI key (provider API key or OpenRouter). Per-user connections for many subscribers are planned for v2 (FR-087), not built. **A Claude, ChatGPT or Gemini chat subscription (the monthly app plan) cannot be used by other apps**; those providers sell API access separately. So the realistic options are: each user brings their own **API key** or **OpenRouter** account. FR-053 already says "never offer chat-subscription logins". | PRD FR-053, FR-087 |
| Add new agents | **Yes, for the owner.** FR-002/FR-003: create, edit, enable, disable, delete custom agents with no rebuild. Not yet for other users or organizations. | PRD FR-002, FR-003 |

## 2. The list, grouped (proposed order)

IDs are proposals. Items marked (open) need the owner's answer first (section 4).

### Wave A: small changes and fixes (one CR "pre-production polish", no new concepts)
| ID | Item |
|---|---|
| ENH-009 | Optional MFA toggle in Settings |
| ENH-001 | Agents never reveal how they were built |
| ENH-003, ENH-004 | Cancel a pending data export; readable PDF/Excel copies in the export |
| ENH-012 | Fix selected-option contrast in the voice language switch (`--accent` to `--accent-ink`, design-system §8.6) |
| ENH-010, ENH-011 | Phone layout and light/dark theme improvements (open: owner's details) |
| ENH-013 | Merge or remove pages (open: which pages) |
| ENH-014 | **Delete account** (open: today there is "delete everything"; confirm what is missing) |
| DEF-038 (new) | Notifications: "mark all read" does not update the count until the page is refreshed. Real-time refresh for the notification count and list. Log as a defect on GitHub, fix with a regression test |
| ENH-015 | Check and fix the tags of each agent |

### Wave B: agents (CR "agent skills and learning")
| ID | Item |
|---|---|
| ENH-016 | Skills for each agent (Arabic and English) |
| ENH-017 | Verify every agent understands and answers Arabic and English (test set in Arabic and English) |
| ENH-018 | Two knowledge parts per agent: (1) **own knowledge** from the data the user provides, (2) **best-practice knowledge** that keeps improving from the AI provider. Needs design: what "keeps learning" means, how it is kept apart, who pays for it, how it is checked for wrong content (open) |

### Wave C: many users and organizations (big CR chain, strongest model)
| ID | Item |
|---|---|
| ENH-019 | Sign-up for new users (changes RULE-065/BR-020 "exactly one owner account") |
| ENH-020 | Account type chosen at sign-up: **individual** (can add members) or **organization** (org plans, add users, share agents with all or with chosen users) |
| ENH-021 | Per-user AI connection (own API key or OpenRouter), onboarding guide AR/EN (FR-087) |
| ENH-022 | Each user or organization can add its own agents; sharing of agents and knowledge per user |
| ENH-023 | Admin portal: **sub-admins** with permissions (account manager, operations team) |
| ENH-024 | Data isolation between users and organizations (tenant isolation, security review again) |

### Wave D: commercial (CR chain after Wave C)
| ID | Item |
|---|---|
| ENH-025 | Plans and memberships (individual, organization), subscription and payment |
| ENH-026 | Admin portal: manage plans, prices and add-ons |
| ENH-027 | Public price page and **demo** so a visitor can see what we provide before subscribing |
| ENH-028 | **Landing page**: modern, attractive, marketing (Arabic and English) |
| ENH-029 | Business presentation (already on the list) |

### Wave E: scale and quality (analysis and tests; fixes become CRs)
| ID | Item |
|---|---|
| ENH-030 | Capacity target: users at once, requests per second, AI calls per minute. **1 million users at once** is a very large target; define it in numbers first (open) |
| ENH-031 | Rate limits per user, per organization and per plan; protection against one user using all AI calls |
| ENH-032 | Load balancing and hosting plan (Vercel/Supabase plans, queues, caching, database connection pooling) |
| ENH-033 | Performance tests against NFR-001/NFR-002 at the capacity target |
| ENH-034 | Code structure and scalability review (code reviewer, strongest model) |

### Wave F: close the gaps, then production
Conditions C-2 to C-4 from the phase 08 sign-off (four sample types, English voice re-run, TC-302, UAT-29, performance, restore drill), full CI on `main` by hand, then phase 09.

## 3. Suggested order and why

1. **A** first: small, safe, quick wins, and the notification defect.
2. **C** next: everything commercial and every scale decision depends on the multi-user design (data isolation, per-user AI keys, roles). Design it once with the scale target in mind (Wave E numbers must be known **before** the C design is approved).
3. **B** can run in parallel only if the owner asks (rule: one helper at a time).
4. **D** after C: plans, prices, landing page and demo need users and organizations to exist.
5. **E** measured after C and D are built, with a first review of numbers before C so the design fits.
6. **F**, then production.

## 4. Open questions for the owner (answers needed in the CR)

1. Capacity: how many users **really at once** in the first year (for example 100, 1,000, 10,000)? 1 million at once needs a paid, much larger setup and a different cost plan; design for growth in steps.
2. Payments: which provider and which currencies (Saudi riyal)? Is e-invoicing (ZATCA) needed at launch?
3. Who pays for AI calls: always the user (own key), or can a plan include AI usage from the owner's key? This changes pricing and cost risk.
4. "Keeps learning from the real AI": acceptable to store only user-approved improvements? Share anything across users (no, unless the owner decides it, because of privacy)?
5. Delete account: what exactly is missing today?
6. Which pages to merge or remove, and what to change in phone layout and themes.
7. Individual plan "add members": how many members, and do members have their own login?
8. Brand: name, logo, domain for the landing page; Arabic first or both languages equally.

## 5. Model and effort per step (CLAUDE.md §6)

| Step | Who | Model and effort |
|---|---|---|
| Wave A CR text and build, DEF-038 fix | business-analyst (CR), developer | Cheaper model, medium |
| Wave B skills and tests | developer, qa-engineer | Cheaper model, medium; agent instruction design needs a check by the owner |
| Wave C requirements (CR-xxx) | business-analyst | **Strongest model, high** |
| Wave C design (ADRs, data model, tenant isolation, API) | solution-architect | **Strongest model, high** |
| Wave C build | developer | Strongest for database migrations and security parts, cheaper for normal slices |
| Wave C code and security review | code-reviewer, security-reviewer | **Strongest model, high** |
| Wave D requirements and design | business-analyst, solution-architect | Strongest model, high |
| Wave D landing page and price page build | developer | Cheaper model, medium (owner reviews the look) |
| Wave E load tests run and reports | qa-engineer | Cheaper model, medium; analysis of results by strongest model |
| Wave F QA runs, release checklist | qa-engineer, devops-engineer | Cheaper model, medium |
| Checking PRs and CI, typos, small edits | main session | Cheapest model, low |

**Main session for the next conversation:** start it on the **strongest model** for Wave C and D planning; switch to the cheaper model for Waves A, B and builds (`/model`, owner only).

## 6. Business notes (suggestions, not decisions)

- Bring-your-own AI key keeps the owner's cost near zero per user. Keep it as the default and add an owner-funded "included usage" plan later, with hard monthly limits per plan.
- Start with 2 or 3 plans per account type and a free demo with a small fixed quota; add-ons (extra seats, extra agents, extra storage) are easy to add once plans exist.
- Individual plans mean many low-value accounts; organization plans per seat bring most of the revenue. Put the effort into the organization onboarding.
- Add usage metering from day one (per user, agent, month), needed for limits, billing and cost control.
- Support tools for the operations team (account manager view, impersonation with audit log, usage view) belong to the sub-admin work.
- Competitor and price research for Arabic-language AI agent platforms should be refreshed (phase 02 data is from before this scope).
