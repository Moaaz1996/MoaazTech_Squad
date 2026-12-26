# Change Request CR-031 — Landing page: contact address from the portal, scenes that play by themselves, the logo

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-26 16:29, 16:38 and 16:42 UTC in chat; written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave D, first part, landing page) |
| Date | 2026-12-26 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. The settings of the admin portal get a page **Contact**. You type the e-mail address there, and the landing page shows it at once.
> 2. When you take the address away, the landing page shows no contact.
> 3. No reason is asked. The audit log shows who changed it and when.
> 4. The scenes of the landing page (discussion, squad, day) play by themselves. Scrolling only moves the page.
> 5. For a person who is not signed in, the logo opens the landing page.

## 1. What is wrong or missing
CR-029 made the address a setting of the host (Vercel): it needs another website and a new deployment for every change.

## 2. Why it matters (evidence)
Owner, 2026-12-26 16:29 UTC: "i wanna the contact mail to be added by admin configuration means in sittings add a page related to it".
Owner, 16:38 UTC: "i want the logo for anonymous user to redirect me to the landing page".
Owner, 16:42 UTC: "in landing page i dont wanna scroll down to change the animations it should be auto and i just scroll for page not for content".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-162, RULE-117, EC-326 | "The contact address is a setting" | Set by the platform owner in the portal, without a reason |
| PRD, user stories, test cases | FR-179, US-159 | As above; movement follows the scroll | As above; the scenes play by themselves; the logo leads back; TC-551, TC-552 |
| ADR-040, design system | New §12; §11 of the design system | `CONTACT_EMAIL` | `platform.setting.contact_email`, API-226, API-227 |
| OpenAPI, data model | API-226, API-227 | No contact address | Change with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | No reason for this one setting; sub-admins can read it but not change it |
| Privacy | The address is public by purpose; it stays out of the code, which is public |
| Database | One new column and one small function, applied to staging only with the owner's yes, before the merge of the build PR |

## 5. Affected IDs
BR-030 · FR-179 · RULE-162, RULE-117 · EC-326 · US-159 · TC-551 · API-226, API-227 · ADR-040 §12 · EC-325 · TC-552

## 6. Decision (owner)
- 2026-12-26 16:29 UTC: the address is set in the admin portal, on a page of its own.
- 16:38 UTC: the logo opens the landing page for a person who is not signed in. 16:42 UTC: the scenes play by themselves.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 27 and `gates/04-design.approved` to 26.
