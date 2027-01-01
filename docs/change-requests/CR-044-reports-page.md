# Change Request CR-044 — A tidy reports page, with export and delete

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-01 22:52 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-01 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. Reports has three tabs: **Daily report**, **Tracking** and **Settings**. The report settings move out of the page.
> 2. The long list becomes a **short list by month** with page numbers, and the open report stands beside it.
> 3. **Export**: one report, or several ticked ones, as one PDF file.
> 4. **Delete**: one report, or several ticked ones, to the Trash with Undo. They stay there 30 days.

## 1. What is wrong or missing
- The page shows 30 reports in one long column, and older ones cannot be reached. The settings stand below all of them.
- Every entry looks the same. "No AI used" and "Summary by the light model" tell the customer nothing useful.
- A report can be neither saved as a file nor deleted.
- The language of the report is not on this page, so a person with an English app does not see why the report is Arabic.

## 2. Why it matters (evidence)
Owner, 2027-01-01 22:52 UTC, with a picture of the page on staging: "arrange this page to me and option to export reports and delete also if not needed and the report sittings in separate tab please".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Daily report, Trash | RULE-021..RULE-025; RULE-064 without reports | RULE-193..RULE-195, EC-390..EC-393; RULE-064 noted |
| PRD, user stories, test cases | F-07 | FR-025..FR-027 | FR-209..FR-211, US-186, TC-595..TC-597 |
| Data model | `daily_report`, owner settings | No Trash; the period comes from the last stored report | Written with the build: Trash columns on `daily_report`, and the end of the last reported period kept apart (EC-390) |
| API documentation, OpenAPI | Daily reports, Trash | API-060..API-062 | Written with the build: API-282 export as PDF, API-283 move to the Trash; pages in API-060; type "report" in the Trash |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | 10 reports on a page at first (the person can choose more, CR-045); at most 31 reports in one PDF and 50 in one delete; PDF as the only format; delete through the Trash as for conversations; waiting suggestions stay |
| Database | One small addition; it changes no existing report. Applied to staging only with the owner's yes |
| Libraries | None new: the PDF writer of "Export my data" is used, which shows Arabic correctly |
| Tracking | The page Tracking does not change |
| Security | Every report is read with the rules of its owner; a report of another person answers "not found" |

## 5. Affected IDs
BR-008, BR-018 · FR-025, FR-027, FR-209..FR-211 · RULE-021, RULE-064, RULE-079, RULE-181, RULE-183, RULE-188, RULE-193..RULE-195 · EC-390..EC-393 · US-186 · TC-595..TC-597 · API-060, API-106, API-282, API-283

## 6. Decision (owner)
- 2027-01-01 22:52 UTC (chat): the words of §2.
- Merging this CR PR = approval, including the proposed values of §4, and the go for the build. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 38 and `gates/04-design.approved` to 37.
