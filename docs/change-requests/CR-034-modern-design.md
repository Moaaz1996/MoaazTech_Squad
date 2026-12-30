# Change Request CR-034 — Modern design: more themes, movement, a shorter menu, the phone and Home

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-29 22:51 UTC ("work for all", point 5) and 23:00 UTC (answer 6); ENH-010, ENH-011, ENH-013; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-30 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Seven more themes:** Sky, Sand, Blossom, Midnight blue, Deep ocean, Sunset, Black and gold. In the customer app and in the admin portal.
> 2. **Movement** everywhere, soft. Everybody can switch it off for their device.
> 3. **Shorter menu:** nine entries instead of thirteen. Usage, AI connections, Security, Privacy and Trash are tabs in Settings; Tracking is a tab in Reports.
>    Nothing is removed.
> 4. **Phone:** a bar at the bottom with the five most used pages.
> 5. **New Home:** your agents circle the logo; one press starts a conversation.
> 6. **Please know:** the names of the themes, the tabs and the five pages of the bar are my proposal. All of them are easy to change.

## 1. What is wrong or missing
Two themes, thirteen menu entries, a Home page with one button, and few signs of life in the product.

## 2. Why it matters (evidence)
Owner, 2026-12-29 22:51 UTC: "Your ideas for the phone layout, the themes and merging pages"; 23:00 UTC: "i wanna the full platform either admin portal or customer portal to be all with
dynamic and motions and modern design also please i need more themes like dark blue and more but attractive design".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Rules, edge cases | None | RULE-170, RULE-171, RULE-172; EC-344..EC-347 |
| PRD, user stories, test cases | New epic E-19 | FR-100, FR-101, NFR-022 | FR-187..FR-191; US-167..US-170; TC-563..TC-568 |
| Design system | §5, §6, §7 | Light, Dark, Auto; menu of thirteen | §12 |
| ADR-048 | New | None | Token blocks, CSS movement, tabs over unchanged addresses |
| Data model, OpenAPI | `ui_theme` | Three values | Ten values, changed with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | The seven themes; which pages become tabs; the five pages of the bar; the menu of the portal keeps its entries |
| Database | One small migration (two checks), applied to staging only with the owner's yes, before the merge of the build PR |
| Not in this CR | The landing page (it keeps its own look), e-mails, Telegram, new pictures or a new logo |

## 5. Affected IDs
BR-016 · FR-100, FR-101, FR-187..FR-191 · NFR-001, NFR-009, NFR-022 · RULE-107, RULE-170..RULE-172 · EC-344..EC-347 · US-167..US-170 · TC-563..TC-568 · API-009, API-010 · ADR-020, ADR-048 · R-53

## 6. Decision (owner)
- 2026-12-29 22:51 and 23:00 UTC: build it.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 30 and `gates/04-design.approved` to 29.
