# Change Request CR-043 — "My day" instead of the Coordinator page

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-01 13:41 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-01 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. One page **"My day"** replaces Coordinator with its five tabs. Meetings is only in the menu.
> 2. **One box** to write or speak; it becomes a reminder or a task, and you confirm.
> 3. A **list** (late, today, tomorrow, this week, later, without a date) and a **calendar** (day, week, month) show tasks, reminders and calendar events together.
> 4. A reminder that you gave an agent is found on its date, with a link. With the tick it is also in **Outlook or Google**, and changes go **both ways**. Without the tick it stays in the app only.
> 5. The **Coordinator** can read your day in the chat and prepare tasks and reminders; you press Confirm **where you asked**: app, Telegram or Teams.
> 6. **No notes page.** A note becomes a task without a date. Knowledge is not touched.

## 1. What is wrong or missing
- Five tabs: Today shows one day only, Reminders and Tasks are separate lists, Notes is read by nobody, Meetings is only a link to another page.
- A reminder for a later day is seen only in the tab Reminders, and never in Outlook or Google.
- The Coordinator cannot read or add tasks in the web chat, so "do I have something to do tomorrow?" is not answered from the own list.

## 2. Why it matters (evidence)
Owner, 2027-01-01 13:41 UTC: "there are a lot of tabs and i dont see there is a value from all"; "meetings tab … why in both places lets keep it in one place".
13:46 UTC: "if i told my agent to remind me then it must be added too but i dont know where even if added after 3 days so should be added to the calendar too and i should be able
to check it later"; "notes what is the value for me nothing i see". 13:48 UTC: "knowledge has its own data". Read-only count on staging, 2027-01-01: 0 tasks, 1 note, 5 reminders.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-032, RULE-037, RULE-151, RULE-153, RULE-172 | See §1 | RULE-189..RULE-192, EC-379..EC-389 |
| PRD, user stories, test cases | Coordinator | FR-032, FR-034, FR-048, US-032 | FR-205..FR-208, US-183..US-185, TC-591..TC-594 |
| ADR | – | – | ADR-052 |
| API documentation, OpenAPI, data model | Agenda, tasks, notes | One day; notes | A period, details and origin of a task, the link to a calendar event. Written with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | The tick "Also add to my calendar" is off at first; the event lasts 15 minutes, is shown as free and has no alarm of its own; snoozing does not move the event; changes are looked up about every 5 minutes (Outlook) and 30 minutes (Google); an event deleted there removes the entry here, with "Restore"; if both changed, the later change counts; mails and events with guests are confirmed in the web app only |
| Database | One change on staging (ADR-052), applied only with the owner's yes. Existing notes are copied, not deleted |
| Telegram, Teams | Buttons Confirm and Discard for what the Coordinator prepared. The commands stay; "note: …" makes a task without a date |
| Daily report, export, Trash | Tasks carry their details into the export. Notes in the Trash stay there for their 30 days |
| Workspace in the admin portal | The same page, without connected calendars as today |
| Security and privacy | Same protection as the cards of connected apps; only the own entries; the calendar gets the text of the reminder only after the tick |
| Order | After the build of CR-042. Home then links its "Today" part to My day |
| Costs | None; a few more tokens on the customer's own key when the Coordinator reads the day |

## 5. Affected IDs
BR-010 · FR-032, FR-033, FR-034, FR-048, FR-205..FR-208 · RULE-030, RULE-032, RULE-037, RULE-069, RULE-151, RULE-153, RULE-172, RULE-189..RULE-192 · EC-379..EC-389 · US-032..US-034,
US-183..US-185 · TC-591..TC-594 · API-068..API-082 · ADR-049, ADR-052 · SEC-110

## 6. Decision (owner)
- 2027-01-01 13:41 to 13:48 UTC (chat): the words of §2.
- 2027-01-01 13:49 UTC (card "Replace Coordinator with "My day" and remove the notes?"): "Yes, notes become tasks without a date".
- 2027-01-01 17:55 UTC (chat): "the confirm can be through app or telegram or teams or the channel he requested"; "the changes should be vise versa even i changed from outlook or google or even from the
  app itself"; "i would like to add only in app and option to add in calendar too"; changes from the app go to Outlook or Google "only if i already added it their".
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 37 and `gates/04-design.approved` to 36.
