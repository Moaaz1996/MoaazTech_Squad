# Change Request CR-021 — New accounts start their trial automatically, with an on/off switch

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decision of 2026-12-24 12:22 UTC on a decision card; written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3) |
| Date | 2026-12-24 |
| Affects approved phase(s) | 03, 04 (and the security review of CR-020) |
| Priority | High (the C3 build of the switch waits for it) |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. A new customer starts the trial right after sign-up. You do not approve anything.
> 2. A switch in the admin portal turns this off. Then new accounts wait for you, as designed before.
> 3. To stop endless free trials, one person gets **one automatic trial for a personal account and one for an organization**. More
>    accounts of the same person wait for you.
> 4. As a safety net for your costs, at most **50 accounts a day** start by themselves. You can change this number in the portal.
> 5. There is no "Reject" button. "Deactivate" stays.

## 1. What is wrong or missing
RULE-120 (Q-12) lets no account work before staff activate it by hand. The owner asked why he should accept or reject every new account,
and chose "Automatic, with an on/off switch".

## 2. Why it matters (evidence)
- A new customer waits for a person, at any hour; R-33 already named the effort for the owner.
- The reasons for the closed pilot (cost and misuse) are now covered by trials with an end and limits (RULE-132), the bot check, and the
  customer's own AI key. The security review of CR-020 (§14.3) asked for a "one trial per person" rule before trials start by themselves.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-120, RULE-132, BR-049, RULE-101, RULE-111, RULE-115, EC-173 | Activation by hand only | Automatic start with a switch, one per login and account type, daily limit; new EC-252..EC-255 |
| PRD | FR-119, FR-122, FR-125, FR-130, FR-146 | Read-only until activated | Trial starts at creation; by hand otherwise |
| User stories, use cases | US-114, US-127, UC-028, UC-038 | Waiting is the normal case | Waiting only when the start is off or not possible |
| Test cases | TC-425, TC-469 | Activation by hand | Run with the switch off; new TC-498..TC-500 |
| Impact analysis | R-33 | Every account by hand | Mostly closed; new R-40 (misuse of trials) |
| ADR-040, ADR-032, architecture, data model | §4, §7 (new) | Staff start the trial | `app.start_automatic_trial`, `platform.setting`, `platform.automatic_trial` |
| API documentation, OpenAPI, sequence diagrams | API-226, API-227 (new) | None | Read and change the switch |
| Security review | SEC-090 (new) | None | Trial misuse and its limits |

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | As in §3. New proposed values **(P)**: one automatic trial per login and account type, 50 automatic starts a day |
| Design / API / data model | Two small tables, one database function, two endpoints, one card in the portal |
| Code already written | C3 part 1 (sign-in to the portal, activation by hand, plans) stays as it is; the automatic start is added on top |
| Schedule / cost | Small. Worst case for platform searches: 50 trials a day with 300 searches each; the limit can be lowered at any time |

## 5. Affected IDs
BR-049 · FR-119, FR-122, FR-125, FR-130, FR-146 · RULE-101, RULE-111, RULE-115, RULE-120, RULE-132 · EC-173, EC-252..EC-255 · US-114,
US-127 · UC-028, UC-038 · TC-425, TC-469, TC-498..TC-500 · API-131, API-136, API-159, API-172, API-226, API-227 · ADR-032, ADR-040 ·
R-33, R-40 · SEC-079, SEC-090

## 6. Decision (owner)
- 2026-12-24 12:22 UTC, on the card "Start new accounts automatically with a trial, without your approval?": **"Automatic, with an on/off
  switch"**.
- Merging this CR PR = approval, including the two proposed values of §4. Gate files `revision:` bumped: `gates/03-analysis.approved`
  and `gates/04-design.approved` to 17.
