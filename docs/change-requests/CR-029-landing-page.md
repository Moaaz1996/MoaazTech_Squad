# Change Request CR-029 — Landing page

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-26 01:25 UTC in chat; written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave D, ENH-028) |
| Date | 2026-12-26 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. Whoever opens the address of the app without being signed in sees a **landing page** instead of the sign-in form.
> 2. It is in **Arabic and English**, dark and modern, and it **moves**: the agents travel on the orbit of your logo, talk to each other
>    while the visitor scrolls, and react to the mouse.
> 3. The main button starts the **free trial**. There are **no prices** until online payment is open.
> 4. It shows only what the product really does. No invented customers, reviews or numbers.
> 5. Your contact address comes from a setting, because the code is public.
> 6. Signed-in customers notice nothing.

## 1. What is wrong or missing
A visitor sees only a sign-in form and cannot learn what the product does. ENH-028 (Wave D) asks for a landing page and has no requirements yet.

## 2. Why it matters (evidence)
Owner, 2026-12-26 01:25 UTC: "go for landing page need it the best beautiful and dynamic page with motions and things move". 01:27 UTC: he gave the
contact address. The other points were proposed to him in the same talk and are marked **(P)**.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Business rules, edge cases | None | RULE-162; EC-324..EC-326 |
| PRD, user stories, test cases | E-15 | None | FR-179; US-159; TC-547..TC-549 |
| Impact analysis | §2 | None | R-50 |
| Design system | §11 | None | Look, movement, address and setting of the page |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Main button to the free sign-up; no prices; no measuring of visitors; name "MoaazTech Squad" |
| Customers | None when signed in. The sign-in page keeps its address |
| Security | One more public page without data of customers; same security policy; no new library |
| Database, API | None |
| Trial plan | The page shows several agents that work together. If the trial plan allows only one agent, a new customer cannot do that (R-50) |
| Not in this CR | Price page, demo, blog, visitor numbers, newsletter |

## 5. Affected IDs
BR-030 · FR-179 · RULE-162 · EC-324..EC-326 · US-159 · TC-547..TC-549 · R-50 · ENH-028

## 6. Decision (owner)
- 2026-12-26 01:25 UTC: go for the page. 01:27 UTC: contact address.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 25 and `gates/04-design.approved` to 24.
