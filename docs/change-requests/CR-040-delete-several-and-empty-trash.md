# Change Request CR-040 — Delete several items of the Trash, and empty it

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-01 12:06 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-01 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. The button "Delete for good" is called **"Delete"**.
> 2. For the ticked items there are two buttons: **"Restore selected"** and **"Delete selected"**.
> 3. A new button **"Empty Trash"** deletes everything in the Trash.
> 4. Each delete asks first, says how many items go, and says that it cannot be undone. No password.
> 5. Deleted means gone from the database and from the file storage at once.

## 1. What is wrong or missing
CR-038 allows only one item at a time, and RULE-082 says that there is no bulk permanent delete. A full Trash takes many clicks.

## 2. Why it matters (evidence)
Owner, 2027-01-01 12:06 UTC, after testing CR-038 on staging: "delete for good to be delete"; "the restore selected wanna restore (selected) or delete (selected) and option to empty the trash means delete all".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-082, RULE-181 | No bulk permanent delete; "Delete for good" for one item | RULE-183 added; the two rules point to it; EC-370, EC-371 |
| PRD, user stories, test cases | Trash | FR-107, FR-198 | FR-200, US-179, TC-586 |
| API documentation, OpenAPI | Trash | One item (API-274) | API-276 `POST /trash/delete`, up to 50 items, written with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | No password, because the items are already in the Trash and a question with the number comes first; "Empty Trash" deletes what was in the Trash when the question was shown, also items that are not on the page yet |
| Teams | "Empty Trash" means what the person sees in the own Trash. For the owner and admins of a team this includes deleted knowledge that members had shared (RULE-158), as with the single delete |
| Long lists | The page sends the items in small groups and shows how far it is. When the page is closed, the rest stays in the Trash |
| Database | No change |
| What stays | As after 30 days: knowledge taken from a conversation or a file (RULE-008, RULE-064) |

## 5. Affected IDs
BR-018 · FR-006, FR-107, FR-198, FR-200 · RULE-064, RULE-082, RULE-158, RULE-181, RULE-183 · EC-365, EC-366, EC-370, EC-371 · US-068, US-177, US-179 · TC-586 · API-106, API-274, API-276

## 6. Decision (owner)
- 2027-01-01 12:06 UTC (chat): the words of §2.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 35 and `gates/04-design.approved` to 34.
