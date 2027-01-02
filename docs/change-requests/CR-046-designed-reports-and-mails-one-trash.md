# Change Request CR-046 — Designed reports and e-mails, export by dates, one Trash

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2027-01-02 14:36 UTC; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2027-01-02 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Reports** as PDF get the design you chose (report 1): colour header with logo, number tiles and cards, correct in Arabic.
> 2. **All e-mails** get the design you chose (mail 1). What they say does not change.
> 3. **Export** from a date to a date, up to one year in one file.
> 4. **One Trash** for everything, with a filter by kind and a small link "Trash" on each page. The Trash tabs in Conversations and Knowledge become this link.

## 1. What is wrong or missing
- The PDF is plain text without logo. In an Arabic report a line that begins with an English word stands on the left.
- The e-mails are plain text with a small name on top.
- At most 31 reports can be exported, and each must be ticked.
- There are three places for deleted things: the page Trash and the tabs in Conversations and Knowledge. Deleted reports are hard to find.

## 2. Why it matters (evidence)
Owner, 2027-01-02, with a PDF from staging: "the PDF report isnt structured well", "with our brand design and logo", "i wanna have the option when wanna export multiple reports to display date from date upto date",
"where is the trash for reports page". He chose "report 1, mail 1" from five designs each, prefers a "general trash place i see all in one place", and confirmed the filter and the links with "ok trash".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Reports, e-mail, Trash | RULE-186, RULE-194, RULE-196 | RULE-199..RULE-202, EC-397..EC-402; the three older rules noted |
| PRD, user stories, test cases | F-07 and others | FR-210, FR-211 | FR-215..FR-218, US-189..US-191, TC-601..TC-604 |
| Design system | New §16 | E-mails with a text name only | Chosen look of reports and e-mails |
| API documentation, OpenAPI | Daily reports, Trash | API-282 with at most 31 ids; API-106 without a filter | Written with the build: API-282 also with `from` and `to`; API-106 with a filter by kind |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | One year as the most in one file; shortcuts "This month", "Last month", "Last 3 months"; parts without entries are left out; reports on request are in the export; "Empty Trash" deletes only the kind that is shown |
| Database | No change expected |
| Speed | Measured with today's PDF writer on the build machine: 31 reports 1.6 s, 92 reports 6 s, 366 reports 81 s and 2 GB of memory. So a long time is written in parts of about one month and joined to one file |
| Libraries | One small free library to join PDF files, if the PDF writer cannot do it; licence and care for it are checked first |
| E-mail | The logo comes from our own address and is the same for everybody, so it does not show who opened a mail. Some programs, such as older Outlook, show one plain colour and square corners |
| Security | The content rules of e-mails stay (RULE-094, ADR-011). Names and texts from people are written as text only. Exports and the Trash show only the person's own entries |

## 5. Affected IDs
BR-008, BR-012, BR-016, BR-018 · FR-210, FR-211, FR-212, FR-215..FR-218 · RULE-094, RULE-181, RULE-183, RULE-186, RULE-194, RULE-196, RULE-199..RULE-202 · EC-397..EC-402 · US-189..US-191 · TC-601..TC-604 · API-106, API-276, API-282

## 6. Decision (owner)
- 2027-01-02 14:36, 14:40, 14:45 and 14:47 UTC (chat): the words of §2.
- Merging this CR PR = approval, including the proposed values of §4, and the go for the build. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 39 and `gates/04-design.approved` to 38.
