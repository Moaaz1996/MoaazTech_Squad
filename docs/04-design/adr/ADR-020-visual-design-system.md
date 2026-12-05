# ADR-020 — Visual design system "Night Studio": CSS tokens, light/dark/auto themes, CSS-only motion, self-hosted fonts

| Field | Value |
|---|---|
| Status | **Accepted** on merge of CR-011 (owner approved the design on 2026-12-05) |
| Date | 2026-12-05 |
| Deciders | The owner, solution-architect |
| Related | CR-011; FR-057, FR-100, FR-101; NFR-001, NFR-009, NFR-010, NFR-015, NFR-022; ADR-001 (frontend), ADR-014 (CSP); [design-system.md](../design-system.md) |

## Context
The app was built with a minimal look (one blue brand colour, IBM Plex Sans Arabic, light only). Before QA (phase 08) the owner
chose a full visual redesign, direction «ب» "Night Studio" (violet → magenta → pink gradient, agent colours, Readex Pro headings,
motion), asked for a dark theme, a collapsible side menu, a profile menu, and chose the logo «فريق معاذ». The look must stay
Arabic first (RTL), accessible (WCAG 2.1 AA in both themes, reduced motion), fast on phones, within the strict CSP (no inline
scripts without a nonce, no third-party font hosts) and free (no paid UI kit or font).

## Options considered
| Criterion | A. Tailwind 4 `@theme` + CSS custom properties per theme, CSS-only motion | B. Component library with its own theme (e.g. a React UI kit) | C. CSS-in-JS theme provider |
|---|---|---|---|
| Fits the current stack (ADR-001: Tailwind 4, Server Components) | Yes, no new runtime dependency | Partly; most kits need client components and their own styles | No; runtime styles in Server Components need extra setup |
| Dark/auto without a flash and without an inline script (CSP) | Yes: server renders `data-theme`; `auto` resolved by `prefers-color-scheme` in CSS | Usually an inline script or a client provider | Client provider; flash or inline script |
| RTL | Logical utilities already enforced by lint | Varies | Manual |
| Bundle and phone performance (NFR-001) | No JavaScript for theme or motion | Larger bundle | Runtime cost |
| Cost | Free | Free or paid | Free |

## Decision
**Option A.**
- **Tokens.** Colour, radius, shadow and font tokens are CSS custom properties defined in `src/styles/globals.css` and exposed to
  Tailwind through `@theme` (e.g. `--color-surface: var(--surface)`), so utilities like `bg-surface` and `text-ink` follow the theme.
  Values: [design-system.md §2–§4](../design-system.md). Components use tokens only; a lint rule rejects raw hex colours in
  `src/components` and `src/app` (except the brand SVGs).
- **Themes.** `owner_settings.ui_theme` (`light` | `dark` | `auto`, default `auto`) is read by the root layout, which renders
  `<html data-theme="…">`. Light values sit on `:root`; dark values on `:root[data-theme=dark]` and inside
  `@media (prefers-color-scheme: dark) { :root[data-theme=auto] { … } }`. The `dark:` variant is redefined with
  `@custom-variant dark` to match both cases (checked against the current Tailwind documentation). No inline script; CSP unchanged.
  Changing the theme in the profile menu sets `data-theme` on the client at once and saves it with API-010.
- **Side menu state** is per device in the cookie `msq_sidebar` read by the server layout (no layout shift, no database change).
- **Motion** is CSS transitions and keyframes only, with durations and easings from design-system.md §5, `transform`/`opacity`
  only, and a global `prefers-reduced-motion: reduce` rule that turns them off.
- **Fonts.** Readex Pro (headings) and IBM Plex Sans Arabic (body), both SIL OFL 1.1, self-hosted with `@fontsource` packages,
  only the weights in design-system.md §3, `font-display: swap`.
- **Brand assets** come from `docs/04-design/brand/*.svg`; the build PR generates the favicon, Apple and PWA icons into `public/`
  and `src/app/` (Next.js file-based icons).

## Consequences
- Positive: one place to change the look; dark mode and motion cost no JavaScript; CSP and RTL rules unchanged.
- Negative: every existing screen must move from raw Tailwind colours to tokens (a mechanical change across components; done in
  the build PRs, with the e2e suite and screenshots as the safety net).
- One additive database column (`owner_settings.ui_theme`) and one optional API field (`uiTheme`); applied to staging by hand with the
  owner's approval, like earlier migrations.
- Risks: contrast regressions in dark mode (mitigated by the axe check in both themes, TC-245); visual changes breaking e2e
  selectors (tests use roles and names, not classes).
