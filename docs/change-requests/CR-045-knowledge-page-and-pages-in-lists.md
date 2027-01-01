# Change Request CR-045 — A tidy Knowledge page, and pages in every list

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-01 23:00 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-01 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Knowledge** gets a tab **Trash**. Every file and item card shows a **label for each agent** that may use it.
> 2. **Knowledge items are closed**: title, two lines, agents, file and date. Press one to read all of it.
> 3. **Every long list** in the app and in the admin portal has page numbers and a choice of 10, 20, 50 or 100 rows.

## 1. What is wrong or missing
- Knowledge items are shown with their full text one below the other, so a few files already give an endless page.
- The agents stand as small grey text on the card, and the Trash stands below all files.
- CR-042 gave numbered pages only to Conversations, Trash and Notifications, always with 20 rows.
- **DEF-062**, found while reading the code: Knowledge reads at most 100 files and 100 items, and Meetings at most 50. Older
  ones are kept and used, but the person cannot see them.

## 2. Why it matters (evidence)
Owner, 2027-01-01 23:00 UTC, with pictures of staging: "arrange this too and trash with separate tab and needs the agents label to be appeared in the card"; "knowledge items to be better design either with each item to be collapsed or anything else"; "always in the system use paginations not a lot of scrolls and the paginations have the option how many rows appear upto 100 max".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Knowledge, lists | RULE-187, RULE-188 | RULE-196..RULE-198, EC-394..EC-396; RULE-188 and RULE-193 noted |
| PRD, user stories, test cases | F-06, lists | FR-095, FR-204 | FR-212..FR-214, US-187, US-188, TC-598..TC-600 |
| API documentation, OpenAPI | Lists | `page` only in three lists | Written with the build: `page` and `limit` (at most 100) in the lists that have no pages yet, and the filter by file |

## 4. Impact
| Area | Impact |
|---|---|
| Lists that get pages | Customer app: knowledge files, items, suggestions, memory and Trash, meetings, daily reports, tracking tasks and their runs, tasks of My day without a date, activity log, members. Admin portal: accounts, members of an account, agents, plans, usage, sub-admins, audit log, error logs, opened customer knowledge |
| New proposed values **(P)** | 20 rows at first; the choice is remembered in the browser; several items can be open; filter by file; "Empty Trash" in Knowledge deletes knowledge only |
| Database | No change expected |
| Agents | Nothing changes in what agents know or use |
| Size | The pages come in every list, so the build has two parts: Reports and Knowledge first, then the other lists |

## 5. Affected IDs
BR-007, BR-016, BR-041 · FR-095, FR-204, FR-209, FR-212..FR-214 · RULE-158, RULE-181, RULE-183, RULE-187, RULE-188, RULE-196..RULE-198 · EC-394..EC-396 · US-187, US-188 · TC-598..TC-600 · DEF-062

## 6. Decision (owner)
- 2027-01-01 23:00 UTC (chat): the words of §2.
- Merging this CR PR = approval, including the proposed values of §4, and the go for the build. Gate files `revision:` bumped together
  with CR-044: `gates/03-analysis.approved` to 38 and `gates/04-design.approved` to 37.
