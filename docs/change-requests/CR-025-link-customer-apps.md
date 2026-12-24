# Change Request CR-025 — Customers link their own files, calendars and mail

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-24 (21:05, 21:30 and 21:45 UTC); written up by the business-analyst |
| Raised in phase | 05 (Wave C) |
| Date | 2026-12-24 |
| Affects approved phase(s) | 03 (the design, phase 04, follows in its own CR before the build) |
| Priority | Medium (built after online payment and teams) |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Own accounts:** each customer connects their own Microsoft or Google account and chooses which agents may use it. Nobody else, you and
>    your staff included, can see it.
> 2. **Order:** first OneDrive, Google Drive and both calendars; then Outlook mail; Gmail last.
> 3. **Confirm every time:** agents only prepare a mail or a calendar change. The customer sees everything on a card and presses Confirm.
> 4. **Plans:** files and calendars in every paid plan, mail only in bigger plans. You have the switches per plan. Trials start without app links.
>    A customer can connect as many accounts as they want, but **only within an active plan**: no plan or an expired plan means no connection works.
> 5. **Mail is read only when the customer asks** in the web app. Nothing is read in the background, and no copy of the mailbox is kept.
> 6. **An app opens only after Microsoft or Google has approved the platform.** You have a switch for each app.
> 7. **Nothing is built by this change request.** The build comes after online payment and teams, with its own design and your go.

## 1. What is wrong or missing
The approved documents have no links to customers' apps. Calendar import was left out of v1 (OQ-6), and agents that send mail for the user were out
of scope. WhatsApp and Teams (Wave C2) are places to chat with agents, which is a different thing.

## 2. Why it matters (evidence)
- Owner, 2026-12-24 21:05 UTC: he wants the platform to link with calendars, mail, OneDrive and other apps, so that it is worth its price.
- Provider rules, checked on 2026-12-24, that shape the order:
  - Google: access to picked Drive files is the lightest class ([Google](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)).
    Calendars need Google's review; reading Gmail also needs a security assessment every year
    ([Nylas guide](https://developer.nylas.com/docs/provider-guides/google/google-verification-security-assessment-guide/)). Before the review an app
    is limited to 100 new users in total ([Google](https://support.google.com/cloud/answer/7454865)).
  - Microsoft: by default, users in companies cannot allow mail and calendar access themselves; an administrator must approve
    ([article](https://blog.topedia.com/posts/microsoft-managed-default-app-consent-policy-now-blocks-20-additional-permissions)). Publisher
    verification is free, but needs a verified partner account and an own domain
    ([Microsoft](https://learn.microsoft.com/en-ca/entra/identity-platform/publisher-verification-overview)).

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | §4, §5, new §6.20, §7, §11, §12 | No app links | BR-054; RULE-149..RULE-156; EC-290..EC-306; OQ-34..OQ-36; notes on RULE-012, RULE-069, RULE-116 |
| PRD | §2, §4, new §5.4, §9, §10 | Agents never act in other systems | F-20, FR-166..FR-172; agents may prepare, the customer confirms |
| User stories, use cases, test cases | New epic E-16 | None | US-147..US-153; UC-048, UC-049; TC-525..TC-534 |
| Impact analysis | §2 | None | R-45, R-46 |
| Roadmap | §2 | None | ENH-040..ENH-042 |
| Gate 03 | `revision:` | 20 | 21 |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | "Get newest version" for files; events on Today and in the daily report; mail only on request in the web app, 20 mails per answer, attachments not opened; Confirm only in the web app, card valid 24 hours, "New recipient" mark, 10 recipients per mail, 20 mails per person and day, no attachments when sending; web search off in answers that read mail or calendars; trial plans without app links; owner or admin can switch app links off for a team; unused access deleted after 30 days |
| Design / API / data model | Not in this CR. An own design CR with a security review comes before the build, because online payment and teams change plans and accounts first and the providers' rules can change |
| Code already written | None affected |
| Customers | Nothing changes now |
| Cost | No fixed cost for steps 1 and 2 is known today. Gmail: yearly assessment, one lab's published prices are about $675 to $5,400 ([source](https://deepstrike.io/blog/google-casa-security-assessment-2025)); to be checked by quotes (OQ-36). What agents read costs tokens on the customer's own key |
| Not in this CR | Other apps (none named yet), Teams and WhatsApp (Wave C2), automatic sending |

## 5. Affected IDs
BR-054 · F-20 · FR-166..FR-172 · RULE-012, 069, 116, RULE-149..RULE-156 · EC-290..EC-306 · US-147..US-153 · UC-048, UC-049 · TC-525..TC-534 ·
R-45, R-46 · OQ-34..OQ-36 · ENH-040..ENH-042

## 6. Decision (owner)
- 21:05 UTC: the platform should link with calendars, mail, OneDrive and other apps.
- 21:30 UTC, "yes" to four questions with their recommendations: (1) customers connect their own accounts; (2) agents only prepare a mail or a
  calendar change and the customer confirms each time; (3) built after online payment and teams; (4) files and calendars in every paid plan, mail in
  bigger plans.
- 21:45 UTC: no limit on the number of connections, because the customer pays the tokens; connections work only within an active plan, not without a
  plan and not after it has expired.
- Merging this CR PR = approval, including the proposed values of §4. Gate file `revision:` bumped: `gates/03-analysis.approved` to 21.
