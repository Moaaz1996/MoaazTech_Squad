# Change Request CR-038 — "Delete for good" in the Trash

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-31 19:28 and 19:36 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-31 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. Every item in the **Trash** gets a button **"Delete for good"** beside "Restore".
> 2. A question comes first: "Delete for good? This cannot be undone." with the name of the item. No password.
> 3. The item is gone at once, the same way as after 30 days. The recording, video and files are deleted too, and their storage is free again.
> 4. One item at a time. There is no button to empty the whole Trash (for that there is "Delete everything" in Settings, with password).
> 5. Without the button nothing changes: an item is deleted by itself after 30 days.

## 1. What is wrong or missing
A deleted item stays in the Trash for 30 days. A person who wants it gone at once, or needs the storage of a video, cannot do that.

## 2. Why it matters (evidence)
Owner, 2026-12-31 19:28 UTC, after the first recorded meeting: "when i move to trash where i can find it to undo or completely delete". 19:36 UTC (card): "Yes, add it".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-064, RULE-082 | 30 days, then deleted; no bulk permanent delete | RULE-181 added (one item, at once, after a question); the rest stays; EC-365, EC-366 |
| PRD, user stories, test cases | Trash | FR-107 | FR-198, US-177, TC-584 |
| API documentation, OpenAPI | Trash | Restore only | API-274 `DELETE /trash/{itemType}/{itemId}`, written with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | No password for one item, because it is already in the Trash and a question comes first; allowed for the same people who can restore the item |
| Database | No change |
| What stays | As after 30 days: knowledge taken from a conversation or a file stays (RULE-008, RULE-064) |
| Not in this CR | Emptying the whole Trash, deleting several at once |

## 5. Affected IDs
BR-018 · FR-006, FR-107, FR-198 · RULE-008, RULE-064, RULE-082, RULE-181 · EC-365, EC-366 · US-177 · TC-584 · API-106, API-274

## 6. Decision (owner)
- 2026-12-31 19:36 UTC (card): "Yes, add it": each item in the Trash gets a button that deletes it at once, after a confirm question, and it cannot be undone.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 34 and `gates/04-design.approved` to 33.
