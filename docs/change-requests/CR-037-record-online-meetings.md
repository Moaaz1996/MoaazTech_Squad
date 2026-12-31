# Change Request CR-037 — Record online meetings: the sound, and the video if wanted

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-31 11:56, 12:27, 12:28, 12:30, 12:33, 12:35, 12:38 and 12:41 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-31 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. On **Meetings** a person chooses **"In this room"** (as today) or **"Online meeting"** (Google Meet, Microsoft Teams, Zoom and others).
> 2. For an online meeting they share the tab, window or screen of the meeting with its sound. We record the others and their own microphone, also with headphones.
> 3. **Video** is a tick box and off at first. The transcript and the minutes come from the sound in any case.
> 4. The page shows the **rules** and the **browsers** before the start: Chrome or Edge on a computer. On a phone, in Safari and in Firefox the choice is closed and says why.
> 5. **The recording stands beside its transcript** on the page of every meeting: play it, press a time in the text to hear that place, download both.
> 6. Nothing has to be linked, no other company is added, and there is no cost per hour. Video needs much storage: about 450 MB for an hour.
> 7. **Notice at 80 % of the storage** and again when it is full. When it is full only the video stops; the sound and the minutes go on.
> 8. **Minutes:** made by themselves, once, after every meeting, as today. New: ask the **Coordinator** in the chat for them, or what was decided. It hands them out and never changes them.
>    "Try again" shows only when the preparation failed.
> 9. **Minutes and transcript stay until the user deletes them.** The old rule said 365 days like the chats; the software never did that, and the rule is corrected now.

## 1. What is wrong or missing
The recorder hears only the microphone. With headphones the other people in an online meeting are missing. Video cannot be recorded. The sound is stored, but
the page shows only the transcript: nobody can play the recording there.

## 2. Why it matters (evidence)
Owner, 2026-12-31: "can i use also to record meetings either in google meet or teams or zoom?", "voice and video too, i can record for the apps or even from browser?" and "sounds great and also i wanna mention
about the rules and it is only from which browsers to remember the users"; 12:33: "i wanna also the record with transcript".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Rules, edge cases | RULE-033..RULE-036 (microphone, audio only) | RULE-175..RULE-180; EC-357..EC-364; RULE-036: minutes and transcript stay until deleted |
| PRD, user stories, test cases | Epic E-21 | FR-035 | FR-193..FR-197; US-173..US-176; TC-576..TC-583 |
| ADR-051 | New | None | Record in the browser, in parts of 5 minutes; no bot, no link to the meeting services |
| Data model, API documentation, OpenAPI | Meetings | Audio only | Change with the build (API-084, API-085 extended; API-272, API-273 new) |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Video at most 1280 × 720, 15 pictures a second, about 1 Mbit/s; a part of 5 minutes at most 48 MB; video follows the 30 days and "keep" of the sound; no video when the plan's storage is full; in a team the storage notice goes to the leader, the administrators and the member who passed the mark |
| Database | One additive migration, applied to staging only with the owner's yes |
| Storage | Staging has little space (free plan): use short videos for tests. Before production the space and its price are checked |
| Not in this CR | An assistant that joins by a link, transcripts from Meet, Teams or Zoom, recording on a phone, who said what, times finer than the parts of 5 minutes, cutting a video |

## 5. Affected IDs
BR-011, BR-018 · FR-035, FR-038, FR-193..FR-197 · RULE-033..RULE-036, RULE-175..RULE-180 · EC-039, EC-040, EC-357..EC-364 · US-035, US-173..US-176 · TC-576..TC-583 · API-083..API-085, API-272, API-273 ·
ADR-006, ADR-008, ADR-051 · R-56 · SEC-107, SEC-108

## 6. Decision (owner)
- 2026-12-31 12:30 UTC: "sounds great" to sound always and video as a tick box, with the rules and browsers shown to the users.
- 2026-12-31 12:33 UTC: the recording together with the transcript.
- 2026-12-31 12:35 UTC: a notice before the storage is full, at 80 %.
- 2026-12-31 12:38 and 12:41 UTC: the minutes by themselves; the Coordinator provides them if needed, but they are not made again.
- 2026-12-31 12:43 UTC (card): minutes and transcripts are kept until the user deletes them.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 33 and `gates/04-design.approved` to 32.
