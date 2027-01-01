# Change Request CR-042 — Home with facts, and a better list of conversations

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-01 13:31 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-01 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Home** shows your day, what waits for you, the numbers of your week, a chart, your busiest agents and your plan.
> 2. Each **conversation card** has icons: archive, move to Trash, and in Archived "back to Active".
> 3. In the **Trash tab**: delete one conversation at once, and "Empty Trash", both with a question first.
> 4. Each card has a **label for every agent** that worked in the conversation.
> 5. **Page numbers** replace "Load more" in Conversations, Trash and Notifications.

## 1. What is wrong or missing
- Home shows only a greeting, the agents and the last three conversations.
- To archive or delete a conversation the person must open it. The Trash tab of Conversations can only restore.
- The card names only the agents of the last message, not everybody who answered.
- "Load more" makes long lists slow to search by eye, and the place is lost after a reload.
- Found while reading the code: the Trash tab reads one page of the **whole** Trash and keeps only its conversations. With
  many deleted notes or files, conversations can be missing until "Load more" is pressed. Numbered pages by kind solve it.

## 2. Why it matters (evidence)
Owner, 2027-01-01 13:31 UTC, with four pictures of staging: "home page in user need it to have more worthy data or info or
statics"; "option in chat each card has option to move to trash (just trash icon) as well achieve icon option"; "option to
delete each conversation in trash to hard delete and not waiting the 30 days as well empty trash option"; "option in
archieved to back to active (icon is better)"; "in all conversations card i wanna label with each agent is working in this
chat"; "load more isnt good for huge data"; "lets be modern please".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-080, RULE-183 | See §1 | RULE-185..RULE-188, EC-373..EC-378 |
| PRD, user stories, test cases | Home, chat list | FR-191, FR-107 | FR-202..FR-204, US-181, US-182, TC-588..TC-590 |
| API documentation, OpenAPI | API-034, API-106, notifications list | Cursor only | `page` and a total beside the cursor; all agents of a conversation; the kind of item for the Trash. Written with the build; what exists stays valid |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | The parts of Home; 20 entries for a page; at most 4 labels, then "+2"; Undo instead of a question for archive and move to Trash, because both can be taken back; the actions in one menu on a phone |
| Meaning of "Empty Trash" | In Conversations it deletes conversations only. The Trash in Settings still empties everything |
| Database | No change planned. Agents and numbers are read from the stored messages. If a measurement shows that an index is needed, the owner is asked first |
| Speed | The numbers are counted for one person and short periods. The calendar part loads after the page, so that a slow calendar does not hold Home |
| Security and privacy | Only the person's own data, also in a team; counts only, nothing is sent to an AI |
| Not included | The lists of the admin portal keep their present form. Older messages inside a conversation still load by scrolling |
| Costs | None |

## 5. Affected IDs
BR-016, BR-018 · FR-107, FR-191, FR-198, FR-200, FR-202..FR-204 · RULE-079, RULE-080, RULE-172, RULE-181, RULE-183, RULE-185..RULE-188 ·
EC-373..EC-378 · US-181, US-182 · TC-588..TC-590 · API-034, API-037, API-038, API-039, API-106, API-274, API-276

## 6. Decision (owner)
- 2027-01-01 13:31 UTC (chat): the words of §2.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 36 and `gates/04-design.approved` to 35.
