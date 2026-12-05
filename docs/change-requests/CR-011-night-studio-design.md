# Change Request CR-011 — Visual redesign "Night Studio", themes, menus and logo

| Field | Value |
|---|---|
| Raised by | Owner (design request before QA), written up by the solution-architect |
| Raised in phase | 08 |
| Date | 2026-12-05 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium (look and feel; one small new setting) |
| Status | Proposed |

> **Plain language summary for the owner**
>
> You chose the "Night Studio" look (direction «ب»), asked for a dark theme, a side menu that folds to icons, a profile menu,
> and picked the logo «فريق معاذ». This CR writes those decisions into the approved documents so the developer can build them
> and QA can test them. **What the app does stays the same.** The only new things are: a theme choice (Light / Dark / Auto)
> saved in your settings, the folding side menu, and the profile menu. Merging this PR approves it.

## 1. What is wrong or missing

1. The approved documents describe no visual design: one blue brand colour, one font, light only (architecture.md §8.4,
   `src/styles/globals.css`). The owner's approved design (2026-12-05) is not recorded anywhere.
2. No requirement covers a theme choice, a collapsible side menu or a profile menu.
3. No logo or brand assets exist (favicon is the framework default).

## 2. Why it matters (evidence)

- Owner's messages of 2026-12-05: "design first" before QA; direction «ب» with variety, colour harmony, fonts, headings and motion;
  dark mode; logo; profile in the menu; collapsible menu; logo «فريق معاذ»; "approve the design".
- QA (phase 08) tests against the approved documents; without this CR the new look and the theme setting would have no
  requirement or test case.

## 3. Proposed change

| Document | Section | Current | Proposed |
|---|---|---|---|
| `03-analysis/PRD.md` | Version 0.7; §5 FRs; §6 NFRs | — | **FR-100** theme choice Light / Dark / Auto saved per owner; **FR-101** collapsible side menu remembered per device and a profile menu; **NFR-022** visual design system, motion with reduced motion, brand; NFR-009 adds "in both themes" |
| `03-analysis/user-stories.md` | Epic E-12 | Language & dates, US-050..US-052 | "Language, dates & appearance"; **US-063** choose light or dark; **US-064** fold the menu and use the profile menu |
| `03-analysis/test-cases.md` | §12 | TC-156..TC-162 | **TC-243..TC-249** (themes, auto, contrast in both themes, reduced motion, menu, profile menu, brand) |
| `04-design/design-system.md` | New | — | Colours, fonts, spacing, motion, themes, menus, components, logo (the build reference) |
| `04-design/brand/` | New | — | `logo-mark.svg` (full) and `logo-icon-small.svg` (≤ 32 px) |
| `04-design/adr/ADR-020` | New | — | Tokens as CSS variables + Tailwind `@theme`, `data-theme` from settings (no inline script, CSP unchanged), CSS-only motion, self-hosted fonts |
| `04-design/architecture.md` | Version 0.8; §8.4 | "a font with good Arabic and Latin coverage" | Fonts and themes per ADR-020; link to design-system.md |
| `04-design/data-model.md` | Version 0.9; `owner_settings`; new §2.7 | — | `owner_settings.ui_theme text not null default 'auto'` with a check (`light`, `dark`, `auto`); **designed, not applied** |
| `04-design/openapi.yaml` | `info` 0.3.1 → **0.3.2**; `Settings`, `SettingsPatch` | — | Optional `uiTheme` enum `light`, `dark`, `auto` (default `auto`); API-009/010 descriptions. No new path |
| `04-design/api-documentation.md` | Version 0.9; API-009, API-010 | — | `uiTheme` field, US-063 and FR-100 links |
| `traceability-matrix.md` | Intro; §1; §5; new §11 | — | CR-011 paragraph; rows for FR-100, FR-101, NFR-022; ADR-020 row; CR-011 map |
| `gates/03-analysis.approved` | `revision` | 6 | **7** |
| `gates/04-design.approved` | `revision`; deliverables | 8 | **9**; adds ADR-020 and design-system.md |

### 3.1 Decisions recorded (the owner approves them by merging)

| # | Decision | Proposed default |
|---|---|---|
| D-1 | Design direction | «ب» Night Studio, approved 2026-12-05 |
| D-2 | Logo | «فريق معاذ» (mix of options 1, 4 and 6), with a simplified «م» + orbit icon for sizes ≤ 32 px |
| D-3 | Default theme for a new owner and for signed-out pages | **Auto** (follows the device) |
| D-4 | Where the theme is saved | In the owner's settings, so it follows you to every device |
| D-5 | Where the folded/unfolded menu is saved | On each device (a small cookie), because a phone and a laptop may need different choices |
| D-6 | E-mails and Telegram | E-mails get the violet accent and the text wordmark (no images); Telegram unchanged. Uploading the logo as the bot photo is optional and done by you in BotFather |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | FR-100, FR-101, NFR-022, US-063, US-064, TC-243..TC-249 added; NFR-009 clarified; no other requirement changes |
| Design / API / data model | ADR-020 and design-system.md added; one optional settings field `uiTheme` (contract 0.3.2, no new path, no breaking change); one additive column `owner_settings.ui_theme` |
| Code already written | Every screen moves to the design tokens and new components; behaviour unchanged. Build in 3 PRs: (1) tokens, fonts, themes, motion, components, logo and icons, `ui_theme` migration and `uiTheme` field; (2) app shell: side menu, collapse, profile menu, drawer on phones; (3) screens restyled (chat, knowledge, coordinator, reports, agents, settings, sign-in) |
| Database | One additive migration, applied to staging by hand only with the owner's approval |
| Schedule / cost | About 3 build PRs before QA starts; cost none (open-source fonts, no new service) |

## 5. Affected IDs

FR-100, FR-101, NFR-022 (new); NFR-009 (clarified); US-063, US-064 (new); TC-243..TC-249 (new); API-009, API-010 (field
added); ADR-020 (new); ADR-001 (related); UC-020 (related).

## 6. Decision (owner)

Merging this CR PR = approval. Gate file(s) `revision:` bumped: `03-analysis` 6 → 7, `04-design` 8 → 9.
