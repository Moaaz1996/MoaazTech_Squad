# Change Request CR-039 — Participants: the names on the meeting screen

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-31 19:28, 19:39 and 19:40 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-31 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. The **participants** in the minutes are the names of the people who joined, as Google Meet, Teams or Zoom shows them. Names that are only said are never used.
> 2. During an online meeting the page takes a **few pictures** of the shared meeting, and your AI provider reads the names on them. Only the names are kept; **the pictures are not stored**.
> 3. It works with every meeting service and without new permissions, also when the video is not recorded.
> 4. Only names that are **visible** can be found. The rules on the page say: keep the list of people open for a moment.
> 5. "You" on the screen becomes your own name. The names are a draft: the person can correct them before saving.
> 6. For a meeting in the room and for an uploaded recording there is no screen, so the person types the participants.
> 7. It needs an AI model that can read pictures. If the connected AI has none, the list stays empty and the page says why.

## 1. What is wrong or missing
The AI guessed the participants from what was said. In the first real meeting it named three people who did not exist (DEF-057).

## 2. Why it matters (evidence)
Owner, 2026-12-31 19:39 UTC: "THE PARTICIPAnts should be detected the username of each joint memebers not who we say names in meeting". 19:40 UTC (card): "Read the names on the meeting screen".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-035, RULE-177 | "participants (as entered or identified)" | RULE-182 added; EC-367..EC-369 |
| PRD, user stories, test cases | Epic E-21 | None | FR-199, US-178, TC-585 |
| ADR-051 | Decision | "The picture is never sent to an AI provider" | A few still pictures are, only to read names; the video still is not |
| Data model, API documentation, OpenAPI | Meetings | None | The names of a meeting; API-275; written with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | A picture after 10 seconds, after 1 minute and then every 5 minutes, at most 40 for a meeting; none when the picture did not change; at most 100 names |
| Cost | About 2,000 AI tokens for a picture with Groq ([its guide](https://console.groq.com/docs/vision.md)); they count in the plan like other AI work |
| Privacy | A picture can show more than names (slides, faces, chat). The page says before the start that pictures are sent. The lawyer sees this text with the others before production |
| Database | One additive migration, applied to staging only with the owner's yes |
| Not in this CR | The list of Google Meet itself, who said what, recognising faces or voices |

## 5. Affected IDs
BR-011 · FR-035, FR-193, FR-199 · RULE-035, RULE-175, RULE-177, RULE-182 · EC-367..EC-369 · US-173, US-178 · TC-585 · API-275 · ADR-051 · R-56 · SEC-109 · DEF-057

## 6. Decision (owner)
- 2026-12-31 19:40 UTC (card): "Read the names on the meeting screen": for Meet, Teams and Zoom; a few pictures go to the AI provider; only visible names are found.
- Merging this CR PR = approval, including the proposed values of §4. The gate files were bumped once for CR-038 and CR-039 together.
