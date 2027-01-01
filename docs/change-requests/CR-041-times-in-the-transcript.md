# Change Request CR-041 — Times every minute in the transcript

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-01 12:20 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-01 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. The transcript shows a time for **every minute**: 0:00:00, 0:01:00, 0:02:00 and so on. Before, there was one time for every 5 minutes, so a short meeting had only 0:00:00.
> 2. Pressing a time plays the recording from exactly there. While it plays, the line that is heard is marked.
> 3. Where nobody spoke, or nothing was understood, the page says so with the time, so a gap is easy to find and to listen to.
> 4. It works for new recordings. Older ones keep one time for every 5 minutes, because their times were not saved.

## 1. What is wrong or missing
RULE-178 shows the transcript in parts of 5 minutes. In a short meeting there is only one time, and nobody can find a place in the text.

## 2. Why it matters (evidence)
Owner, 2027-01-01 12:20 UTC, after a real meeting on staging: "why transcript displays 0:00:00 why it not displays each 30 seconds steps to easy to track".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-178 | Parts of 5 minutes | RULE-184 added; RULE-178 points to it; EC-372 |
| PRD, user stories, test cases | Online meetings | FR-195, US-175 | FR-201, US-180, TC-587 |
| Data model | `meeting_chunk` | Text only | A column for the lines with their times, written with the build |
| API documentation, OpenAPI | API-272 | `text` of a part | Also `lines` with time and text |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | A sentence belongs to the minute in which it begins; a minute or more without speech is one line with the time |
| Database | One new column without a change to existing data; applied to staging before the merge of the build, with the owner's yes |
| Privacy | No new data: the times come with the answer of the speech service that we already use |
| Minutes | Not changed (RULE-180: made once) |

## 5. Affected IDs
BR-011 · FR-195, FR-201 · RULE-178, RULE-180, RULE-184 · EC-372 · US-175, US-180 · TC-587 · API-272 · ADR-051

## 6. Decision (owner)
- 2027-01-01 12:20 UTC (chat): the words of §2.
- 2027-01-01 12:24 UTC (chat): "lets keep it each one min" (instead of 30 seconds).
- Merging this CR PR = approval, including the proposed values of §4. It is in the same PR as CR-040; the gate files name both.
