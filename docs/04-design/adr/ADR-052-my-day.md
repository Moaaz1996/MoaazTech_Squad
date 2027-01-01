# ADR-052 — My day is one page over tasks and reminders; the Coordinator prepares cards; notes become tasks

| Field | Value |
|---|---|
| Status | **Accepted** when CR-043 is merged. Extends [ADR-049](ADR-049-app-links.md) |
| Date | 2027-01-01 |
| Deciders | The owner (decision of 2027-01-01), solution-architect, security-reviewer |
| Related | BR-010; RULE-189..RULE-192; FR-205..FR-208; EC-379..EC-386; US-183..US-185; API-068..API-082; SEC-110 |

## Context
- Reminders, tasks and notes are three tables with three pages. "Today" reads the first two and the connected calendar for one day (API-078).
- In the chat, the web app asks for a confirmation when a text looks like a reminder. The model itself has tools for meetings and connected apps only, so the
  Coordinator cannot read or add the person's own tasks.
- Changes in connected calendars already run through cards that the person confirms (RULE-153, ADR-049).

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Data | **A. Keep `task` and `reminder`, one read for a period** | Small change; ringing, snoozing, channels and the daily report stay as they are | Two kinds in one list |
| | B. One new table for everything | One kind | Moves every reminder and its jobs; high risk for no visible gain |
| Notes | **A. Copy into `task` with the full text as details** | Nothing lost; one list | One new column |
| | B. Into Knowledge | Agents read them | Refused by the owner: Knowledge has its own data |
| Agent | **A. Reading tools, and cards for changes** | The same protection as calendars and mail | One press more |
| | B. The model saves directly | Quick | A text from outside could make or delete entries |

## Decision
Option A each time.
- API-078 gets a period (at most 42 days, one month on the screen) beside "today". Entries without a date and late ones are their own parts.
- `task` gets `details` (at most 20,000 characters) and its origin (`created_via` and the source conversation). `reminder` has its origin already and gets the source conversation where it is missing.
- A small table links a task or reminder with the event that was made for it: connection, event, state of the last change. It holds no content. Rows go with the entry or the connection.
- One migration on staging, with the owner's approval. It copies every live note into `task`. The table `note` stays, unread except for its Trash, and is removed in a later change after the 30 days.
- The Coordinator gets the reading tool "my entries in a period" and the preparing tools "add", "change", "done" and "delete". They run with the person's own account and rights. The cards use the
  existing table, page part and single use of the cards of connected apps.
- An event for a reminder is made by the person's own press, over the same provider code as an event card. Where Google demands its own question (DEF-055), the page shows it.
- The old addresses `/coordinator/…` lead to `/my-day`.

## Consequences
- Good: every entry has one place and one date; the agent becomes useful for the day; no second list to care for.
- Bad: a change in Outlook or Google is not read back into our reminder; the page says so.
- **SEC-110 (to check in the security review of the build):** texts of events, tasks and files cannot save, change or delete an entry without the person's Confirm; no entry of a colleague is read.
- **To check with real accounts:** move and delete of such an event in Outlook and in Google.
