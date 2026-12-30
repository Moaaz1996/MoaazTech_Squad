# ADR-048 — Themes as token blocks, movement in CSS with a device cookie, sections as tabs over unchanged addresses

| Field | Value |
|---|---|
| Status | **Proposed** (CR-034, 2026-12-30); accepted when CR-034 is merged. Extends [ADR-020](ADR-020-visual-design-system.md) |
| Date | 2026-12-30 |
| Deciders | The owner (decision of 2026-12-29), solution-architect |
| Related | RULE-170..RULE-172; FR-187..FR-191; EC-344..EC-347; US-167..US-170; NFR-001, NFR-009, NFR-022; [design-system.md §12](../design-system.md) |

## Context
The owner wants the whole platform modern, dynamic and with more themes, a better phone layout and fewer entries in the menu. ADR-020 gives colour tokens, CSS
movement and a strict security policy without inline scripts.

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Themes | **A. More token blocks in the same file** | No change in the components; no flash; contrast can be tested by a computer | About 1 KB more CSS for everybody |
| | B. The person chooses single colours | Freedom | Unreadable combinations; no test possible |
| Movement | **A. CSS and the View Transitions of the browser** | No library; works with the security policy; one switch turns all of it off | Less freedom for complex scenes |
| | B. An animation library | Rich effects | More code on phones; another dependency |
| Fewer entries | **A. Tabs over the existing pages, same addresses** | Links, rights, tests and e-mails stay valid | The addresses do not show the group |
| | B. New addresses with redirects | Tidy addresses | Many changes without a benefit for people |

## Decision
Option A for each question.

1. `ui_theme` of the settings (API-009, API-010) accepts `auto`, `light`, `sky`, `sand`, `blossom`, `dark`, `midnight`, `ocean`, `sunset`, `gold`. One migration
   replaces the two checks. In the portal the choice stays in the browser, as before.
2. Movement is a choice of the device, like the folded menu (cookie `msq_motion`), because it depends on the screen and the person in front of it.
3. The lists of the tabs are in one file with the menu (`nav-items.ts`) and use the same rights.
4. No new library.

## Consequences
- Good: a new theme is one block and one line in the list; the test says at once if a text is not readable.
- Bad: every new component has to be looked at in a light and a dark theme; pages may not use fixed colours (a lint rule refuses them).
- Risk R-53: people look for the moved pages.
