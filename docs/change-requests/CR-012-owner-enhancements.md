# Change Request CR-012 — Owner enhancements before QA: your name, agent colours, Undo, sorting and a spending chart, restore several, pinned chats

| Field | Value |
|---|---|
| Raised by | Owner (choice from the CR-011 part 3 proposals, 2026-12-06), written up by the solution-architect |
| Raised in phase | 08 |
| Date | 2026-12-06 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium (comfort and safety; no change to how agents answer) |
| Status | Proposed |

> **Plain language summary for the owner**
>
> On 2026-12-06 you chose six small improvements to build **before QA**. This CR writes them into the approved documents so
> the developer can build them and QA can test them:
>
> 1. **Your name.** You can type your name once (Settings → Profile). The profile menu and the round picture show it instead
>    of your e-mail. Leave it empty and the e-mail is shown, as today.
> 2. **Agent colours.** On an agent's page you can pick its colour from the 8 colours of the design, or keep **Automatic**
>    (today's colour).
> 3. **Undo.** After **Move to Trash** or **Delete**, the message at the bottom of the screen has an **Undo** button for about
>    6 seconds. For things that go to the Trash, Undo brings them straight back. For the two things that are deleted for good
>    today (a tracking task and a custom agent), nothing is deleted until the 6 seconds are over, so Undo really cancels it.
> 4. **Usage and Security activity tables.** Click a column title to sort. Filter Usage by agent and by model, and Security
>    activity by event and by dates. The Usage page also gets a **daily spending chart** for the month, with the same numbers
>    as text for screen readers.
> 5. **Restore several Trash items at once.** Tick boxes and **Restore selected**.
> 6. **Pin conversations.** Pinned chats stay at the top of the chat list (up to 10). A pinned chat is also never deleted
>    automatically after the keep-period: this is the pin you already approved in phase 03 (RULE-018), which now gets a button.
>
> **What the agents do stays the same.** Twelve small decisions (D-1..D-12 in §3.1) have proposed defaults; **merging this PR
> approves them**. Three questions in §7 are open; the defaults apply until you answer them.
>
> Not included (your decision of 2026-12-06): a shorter side menu with a "More" group (you will ask later to merge or
> remove some pages; that will be its own CR), and keyboard shortcuts.

## 1. What is wrong or missing

1. **No owner name.** Only the e-mail is stored (`app_user.email`), so the profile menu and the avatar show the e-mail
   (DEV-125). The design (design-system.md §7.3) expects a name.
2. **Agent colours cannot be chosen.** Each agent gets a fixed colour: built-in agents their role colour, custom agents one
   picked from their id (DEV-127, design-system.md §2.4 "Choosing an agent's colour is not part of CR-011").
3. **No Undo.** After Move to Trash the owner must open the Trash to bring an item back; a tracking task (API-066) and a
   custom agent (API-030) are deleted for good with no way back once the confirm dialog is accepted.
4. **Tables cannot be sorted or filtered,** and there is no chart. Usage shows per-agent, per-model and per-day tables
   (API-024); Security activity is a plain newest-first list (API-105).
5. **The Trash restores one item at a time** (API-039 for conversations, API-107 for the rest).
6. **Pinning exists only in the data.** `thread.pinned` and the `pinned` field of API-037 exist (RULE-018, phase 03 OQ-3),
   but no screen can set it, and the chat list does not show pinned chats first.

## 2. Why it matters (evidence)

- Owner's choice of 2026-12-06 from the CR-011 part 3 proposals: build these six before QA; "More" menu group and keyboard
  shortcuts rejected.
- `docs/05-development/progress.md` §4: DEV-125 (e-mail instead of a name, "Next CR: design-system.md §7.3 wording"), DEV-127
  (agent colours, "Next CR: design-system.md §2.4 letter colour"), DEV-129 (one toast region, 6 s, pauses on hover and focus).
- QA (phase 08) tests against the approved documents; without this CR these features would have no requirement, rule or
  test case.

## 3. Proposed change

| Document | Section | Current | Proposed |
|---|---|---|---|
| `03-analysis/BRD.md` | Version 0.7; new §6.14; §7 | — | **RULE-079** Undo, **RULE-080** pinned conversations, **RULE-081** owner's display name, **RULE-082** restore several Trash items; **EC-080..EC-086** |
| `03-analysis/PRD.md` | Version 0.8; §5.1; NFR-009 | — | **FR-102** display name, **FR-103** agent colour, **FR-104** Undo, **FR-105** sort and filter the Usage and Security activity tables, **FR-106** daily spending chart, **FR-107** restore several Trash items, **FR-108** pin conversations; NFR-009: a chart always has a text summary and a table with the same numbers |
| `03-analysis/user-stories.md` | Epics E-02, E-03, E-11, E-12, E-14 | — | **US-065..US-071** |
| `03-analysis/test-cases.md` | New §12a | — | **TC-250..TC-273** |
| `04-design/adr/ADR-021` | New | — | How Undo works: Move to Trash is undone with the existing restore; a permanent delete is sent only when the Undo time is over (client-side delay, sent at once when the page is left); no new server state |
| `04-design/design-system.md` | Version 0.2; §2.4, §7.3, §8, new §8.1–§8.5, §10 | Agent colour fixed; profile shows a name that is not stored | Colour keys and owner choice, letter colour per DEV-127; profile shows the display name or the e-mail; toast with an action; sortable table and filter bar; selection in tables; colour picker; bar chart without a library |
| `04-design/architecture.md` | Version 0.9; new §8.13 | — | Undo of deletions (ADR-021) |
| `04-design/data-model.md` | Version 0.10; ERD; new §2.8; §3, §4, §5, §6, §8 | — | `app_user.display_name`, `agent.colour`, `thread.pinned_at` and the 10-pin limit; **designed, not applied** |
| `04-design/openapi.yaml` | `info` 0.3.2 → **0.4.0** | 112 operations | **API-113** `PATCH /me`, **API-114** `PUT /agents/{agentId}/colour`, **API-115** `POST /trash/restore`; optional fields `Me.displayName`, `Agent.colour`, `Thread.pinnedAt`; query parameters on API-024 (`agentId`, `modelId`) and API-105 (`event`, `from`, `to`, `order`); pinned-first order on API-034; pin limit on API-037 |
| `04-design/api-documentation.md` | Version 0.10 | — | The same, one section per new endpoint; error code `PIN_LIMIT_REACHED` |
| `04-design/api-sequence-diagrams.md` | Version 0.7 | — | Undo after Move to Trash, Undo of a permanent delete (incl. leaving the page), restore several |
| `traceability-matrix.md` | Intro; §1; §2; §4; §5; new §12 | — | CR-012 paragraph; new rows; CR-012 map |
| `gates/03-analysis.approved` | `revision` | 7 | **8** |
| `gates/04-design.approved` | `revision`; deliverables | 9 | **10**; adds ADR-021 |

### 3.1 Decisions recorded (the owner approves them by merging)

| # | Decision | Proposed default | Why |
|---|---|---|---|
| D-1 | Your name: rules and place | Optional. Spaces at the start and end are removed; 1–60 characters; any language; empty = show the e-mail as today. Typed in a new **Profile** section at the top of Settings (with the e-mail, read-only); the profile menu's "Profile" entry opens it. Saved for **you as a person** (`app_user`), not for the account, so a v2 team member would have their own | Matches agent names (60 characters); resolves DEV-125 |
| D-2 | Where your name is used | Only in the app: profile button, avatar letter, folded-menu tooltip. **Not** sent to AI providers, Telegram or e-mails | Data minimisation (NFR-007); an agent greeting you by name would send the name to the AI provider with every message, which you can ask for later (§7 Q-1) |
| D-3 | Agent colour choices | The **8 design colours** (violet, amber, pink, rose, cyan, teal, lime, blue) plus **Automatic** (today's colour). Built-in agents can be recoloured too. Two agents may share a colour (there are 8 colours and up to 20 agents); the agent's name is always shown next to its colour. Chosen on the agent's page and saved at once | Keeps every colour readable in both themes (the letter colour rule of DEV-127 is already tested); no free colour picker, which could break contrast |
| D-4 | What Undo covers | **Move to Trash** of a conversation, knowledge file, knowledge item, note, task or meeting; **Delete** of a tracking task or a custom agent. **Not:** removing an AI key, unlinking Telegram, cancelling a reminder, "Delete everything" (security actions with their own checks), and restoring from the Trash | The six "Move to Trash" actions and the two permanent deletes are the ones a slip of the finger can cost you |
| D-5 | How long Undo is offered | **6 seconds**, the same as every message at the bottom of the screen; the time stops while the mouse or keyboard focus is on the message. One Undo at a time: a new deletion closes the previous message | Matches the toast already built (DEV-129); keeps one message on screen |
| D-6 | How a permanent delete can be undone | The item disappears at once, but the delete is **sent only when the 6 seconds are over** (or when you close the message). If you leave the page or close the tab before that, the delete is sent at once. Nothing new is stored on the server ([ADR-021](../04-design/adr/ADR-021-undo-deletions.md)) | No new tables, jobs or endpoints; the server never holds a half-deleted agent or task; works the same on every device |
| D-7 | Confirm dialogs | **Stay as today** before Move to Trash and Delete; Undo is an extra safety net | No change you have not asked for; you can ask to remove the dialog for Trash items later (§7 Q-3) |
| D-8 | Restore several | Tick boxes on the Trash page, "Select all on this page", **Restore selected**; up to **50 at a time** (one Trash page). Items that cannot come back (time over, name taken, a chat attachment) are listed with the reason; the others are restored. A knowledge file whose name is taken is skipped, so you restore it on its own and choose Replace or Cancel. **No "delete several for good"**: the Trash has no permanent delete today | Restoring is safe; deleting several for good is not asked for |
| D-9 | Pinned conversations | Up to **10** pinned. Pinned chats come first, **most recently pinned at the top**, then the others by last activity, in Active and in Archived. Search results keep their order and show a pin mark. A pinned chat is **kept from automatic deletion** (the phase 03 pin, RULE-018). **Move to Trash removes the pin**; a restored chat comes back unpinned. Archiving keeps the pin | One pin with one meaning; 10 keeps the top of the list short on a phone |
| D-10 | Usage page: sorting and filters | Every Usage table sorts by clicking a column title (again = reverse). Filters **Agent** and **Model** narrow the **per-day table and the chart**; the per-agent and per-model tables stay month totals. The month stays as today. Sorting and filters are kept in the page address (a link or reload keeps them) but are not saved in Settings | The per-day view is the one that needs narrowing; the totals are small tables you sort |
| D-11 | Security activity: sorting and filters | Filter by **event** (all or one kind) and by **dates** (from / to, in your time zone). Sort by **time**: newest first (default) or oldest first. The other columns are not sortable | The log is kept 365 days and loaded 50 at a time, so filters run on the server and cover the whole log |
| D-12 | Daily spending chart | One bar per day of the **selected month** (default: this month, as the Usage page), days without use shown as zero; **estimated cost in US$**, with a switch to **tokens** for connections without prices. Under the chart: a one-sentence summary (total, highest day, average per day used) and the per-day table with the same numbers. Drawn by the app itself (SVG with the design colours), **no chart library, no outside service, CSP unchanged** | Matches the month the page already shows; readable for screen readers; nothing new to install or pay for |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | RULE-079..RULE-082, EC-080..EC-086, FR-102..FR-108, US-065..US-071, TC-250..TC-273 added; NFR-009 clarified for charts; FR-022 and RULE-018 unchanged (the pin now has a button) |
| Design / API / data model | ADR-021 added; design-system.md 0.2; contract **0.4.0**: 3 new operations (115 in all), optional response fields and query parameters, nothing removed or made required, so the current build stays valid; one additive migration (`app_user.display_name`, `agent.colour`, `thread.pinned_at`, the pin limit trigger) |
| Code already written | Reused: Toast (adds an action button), Table (adds sorting and row selection), ConfirmDialog, Avatar and agent colours (DEV-127), restore services of API-039 and API-107, `thread.pinned`. Suggested build in **3 PRs**: (1) migration, your name (API-113, Settings Profile section, profile menu) and agent colours (API-114, picker); (2) Undo (ADR-021) on every action of D-4, restore several (API-115), pinned chats (API-034, API-037); (3) Usage sorting, filters and chart (API-024), Security activity filters and sorting (API-105) |
| Database | One additive migration, applied to staging by hand only with the owner's approval, like CR-011 |
| Schedule / cost | About 3 build PRs before QA starts; running cost none (no new service or library) |

## 5. Affected IDs

RULE-079..RULE-082, EC-080..EC-086, FR-102..FR-108, US-065..US-071, TC-250..TC-273, API-113..API-115, ADR-021 (new);
NFR-009 (clarified); API-008, API-024, API-026..API-030, API-034, API-036..API-039, API-105..API-107 (fields, parameters or
descriptions); FR-003, FR-005, FR-006, FR-022, FR-052, FR-067, RULE-018, RULE-064, US-009, US-011, US-012, US-024, US-049,
US-057, US-064 (related); ADR-020 (related).

## 6. Out of scope

- Shorter side menu with a "More" group: rejected by the owner on 2026-12-06; page merging or removal will be a separate CR
  (DEV-124 stays as built).
- Keyboard shortcuts: rejected by the owner on 2026-12-06.

## 7. Open questions for the owner

All three answered by the owner on 2026-12-06; the defaults stand.

| # | Question | Owner's answer (2026-12-06) |
|---|---|---|
| Q-1 | Should agents, the daily report e-mail or the Telegram bot greet you by your name? That sends the name to the AI provider, Resend or Telegram | **No.** The name stays in the app only (D-2) |
| Q-2 | Are the Arabic colour names right? بنفسجي (violet), كهرماني (amber), وردي (pink), زهري (rose), سماوي (cyan), فيروزي (teal), ليموني (lime), أزرق (blue) | **Yes,** the names are right as listed |
| Q-3 | Now that Undo exists, should **Move to Trash** stop asking "Are you sure?" (permanent deletes would keep asking)? | **Keep asking** (D-7) |

## 8. Decision (owner)

Merging this CR PR = approval of the change and of D-1..D-12. Gate file(s) `revision:` bumped: `03-analysis` 7 → 8,
`04-design` 9 → 10.
