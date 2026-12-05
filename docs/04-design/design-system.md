# Design system "Night Studio" — MoaazTech Squad

| Version | Date | Author | Status |
|---|---|---|---|
| 0.1 | 2026-12-05 | solution-architect (CR-011) | Approved by the owner on 2026-12-05 (direction «ب», logo «فريق معاذ»); effective when CR-011 is merged |

> **Plain language:** this is the look of the app: colours, fonts, spacing, motion, light and dark themes, the side menu,
> the profile menu and the logo. It changes how the app **looks**, not what it **does**. The interactive reference page the
> owner approved is the design artifact "Night Studio" (shared in the CR-011 pull request); this document is the written
> source of truth for building it. Decision record: [ADR-020](adr/ADR-020-visual-design-system.md).

## 1. Principles

1. **Arabic first.** Every screen is designed right-to-left first and mirrors for English (NFR-010, logical utilities only).
2. **Calm surfaces, bright accents.** Neutral backgrounds and cards; colour is kept for actions, the brand and agent identity.
3. **Every agent has its own colour,** used for its avatar, its reply edge and its chips, so the owner can tell agents apart at a glance.
4. **Motion explains, never decorates.** Short (150–500 ms), and switched off when the device asks for reduced motion.
5. **Both themes are designed,** not inverted: the dark theme has its own palette with the same contrast targets (WCAG 2.1 AA, NFR-009).

## 2. Colour tokens

Tokens are CSS custom properties on `:root`, exposed to Tailwind through `@theme` (ADR-020). Components use tokens only; no
raw hex values in components (lint rule in the build PR).

### 2.1 Brand

| Token | Value | Use |
|---|---|---|
| `--brand-violet` | `#6d4aff` | Primary actions, focus ring, links |
| `--brand-magenta` | `#c04aff` | Gradient middle, highlights |
| `--brand-pink` | `#ff5fa2` | Gradient end, small accents |
| `--brand-gradient` | `linear-gradient(135deg, #6d4aff, #c04aff 55%, #ff5fa2)` | Logo, primary button, owner's message bubble, active nav marker, "Squad" in the wordmark |

### 2.2 Surfaces and text (light / dark)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f6f6fb` | `#0b0b1a` | Page background |
| `--surface` | `#ffffff` | `#131329` | Cards, side menu, panels |
| `--surface-2` | `#f0eff8` | `#1a1a35` | Hover, inputs, agent bubbles |
| `--line` | `#e4e2f0` | `#2a2950` | Borders, dividers |
| `--ink` | `#16152b` | `#ecebff` | Main text |
| `--mute` | `#5d5b78` | `#a5a3c8` | Secondary text, timestamps |
| `--accent` | `#6d4aff` | `#8f74ff` | Links, focus ring, active text (brighter in dark for contrast) |
| `--accent-soft` | `#eeeaff` | `#25204d` | Selected nav item, info chips |

### 2.3 Status

| Token | Light (text / background) | Dark (text / background) | Use |
|---|---|---|---|
| `--ok` | `#0f7a4f` / `#e3f6ec` | `#5ee0a5` / `#123326` | Done, connected |
| `--warn` | `#94600a` / `#fdf3dc` | `#f5c46b` / `#33280f` | Processing, waiting, knowledge question card |
| `--err` | `#b4233c` / `#fde7ea` | `#ff8a9c` / `#3a1620` | Failed, destructive actions |
| `--info` | `#3b3bb3` / `#eceafe` | `#b3a6ff` / `#25204d` | New, notices |

### 2.4 Agent colours

| Agent | Colour |
|---|---|
| Coordinator | `#6d4aff` |
| Business Analyst | `#f59e0b` |
| Project Manager | `#ec4899` |
| Legal | `#e0567a` |
| UX | `#06b6d4` |
| Finance | `#0ea5a4` |
| HR | `#84cc16` |
| Tech Lead | `#3b82f6` |

The avatar shows the agent's colour with the first letter of the agent's name in white. An agent the owner creates gets a colour
from this list chosen from its id (stable, no new data). Choosing an agent's colour is not part of CR-011.

### 2.5 Contrast

Every text/background pair above reaches ≥ 4.5:1 (normal text) or ≥ 3:1 (large text, icons and focus ring) in its theme. The
build PR adds an automated contrast check (axe) on the main screens in both themes (TC-245).

## 3. Typography

| Role | Font | Weight | Size / line height (desktop) | Mobile |
|---|---|---|---|---|
| Display (page hero, empty states) | Readex Pro | 700 | 40 / 48 | 30 / 38 |
| H1 page title | Readex Pro | 700 | 28 / 36 | 24 / 32 |
| H2 section | Readex Pro | 600 | 21 / 30 | 19 / 28 |
| H3 card title | Readex Pro | 600 | 17 / 26 | 16 / 24 |
| Body | IBM Plex Sans Arabic | 400 | 15 / 26 | 15 / 26 |
| Small, labels | IBM Plex Sans Arabic | 500 | 13 / 20 | 13 / 20 |
| Code, keys (masked) | `ui-monospace` stack | 400 | 13.5 / 22 | 13.5 / 22 |

- Both fonts are open source (SIL OFL 1.1) and **self-hosted** through `@fontsource` packages (no request to a font CDN;
  CSP unchanged): `@fontsource/ibm-plex-sans-arabic` (already used) and `@fontsource/readex-pro` (added).
- Only the weights listed are loaded, Arabic and Latin subsets; `font-display: swap`.
- Digits stay Western 0–9 in both languages (RULE-057).

## 4. Spacing, radius, elevation

- Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 40, 56.
- Radius: 8 (chips, small buttons), 12 (inputs, buttons), 16 (cards, bubbles), 20 (panels, dialogs), 999 (pills, avatars).
- Elevation: light theme uses soft shadows (`0 1px 2px` + `0 8px 24px` at 6–10 % violet-black); dark theme uses a 1 px `--line`
  border and a faint inner highlight instead of shadows.

## 5. Motion

| Pattern | Duration | Easing | Where |
|---|---|---|---|
| Message appears | 280 ms | spring `cubic-bezier(.34,1.56,.64,1)` (translate 8 px + fade) | New owner or agent message |
| Typing dots | 1.2 s loop | ease-in-out | Agent is replying |
| Card enters | 360 ms | ease `cubic-bezier(.2,.8,.2,1)` | Knowledge question card, confirmation cards |
| Tab / segmented indicator slides | 260 ms | ease | Tabs, theme switch |
| Side menu collapse / expand | 300 ms | ease | Menu width and label fade |
| Popover, toast | 180–220 ms | ease | Profile menu, toasts |
| Skeleton shimmer | 1.4 s loop | linear | Loading lists |
| Button press | 150 ms | ease | Scale to 0.97 |

- CSS only (transitions and keyframes); no animation library.
- `@media (prefers-reduced-motion: reduce)`: every animation and transition is reduced to ≤ 0.01 ms, loops stop, and the
  skeleton shows a static tint (TC-246).
- Animate only `transform` and `opacity` (and `grid-template-columns` for the menu) so motion stays smooth on phones (NFR-001).

## 6. Themes

- Choices: **Light**, **Dark**, **Auto** (follows the device). Default **Auto**.
- Saved per owner in settings (`uiTheme`, API-009/010, `owner_settings.ui_theme`), so the choice follows the owner to every
  device; changing it applies at once without reloading.
- The server renders `<html data-theme="light|dark|auto">` from the saved setting; `auto` is resolved by CSS
  (`prefers-color-scheme`), so no inline script is needed and the CSP stays unchanged (ADR-020). Signed-out pages (sign-in,
  privacy policy) use Auto.
- `color-scheme` follows the theme so native controls (scrollbars, date inputs) match.

## 7. Layout and navigation

### 7.1 Side menu (desktop ≥ 1024 px)

- Expanded: 240 px with logo, wordmark and labels. Collapsed: 76 px, icons only.
- The collapse button sits next to the logo; its accessible name is «طيّ القائمة» / «فتح القائمة» (Collapse / Expand menu) and it
  carries `aria-expanded`.
- Collapsed items keep their accessible name (`aria-label`) and show a tooltip on hover and keyboard focus.
- The choice is remembered **per device** in a cookie `msq_sidebar` (`collapsed` | `expanded`; not sensitive, `SameSite=Lax`,
  1 year), read on the server so the page does not jump on load.
- Items: Chats (with unread count), Knowledge, Coordinator, Reports, Agents, Settings, as today.

### 7.2 Tablet and phone (< 1024 px)

- The menu becomes a slide-in drawer opened from a menu button in the top bar; it closes on selection, on Esc and on tapping
  outside; focus moves into the drawer and back to the button.
- On phones the chat composer stays fixed at the bottom; the top bar shows the thread title and the agents taking part.

### 7.3 Profile menu

- At the bottom of the side menu: avatar, owner name and role («مالك الحساب» / "Account owner"). In the collapsed menu, the avatar
  only.
- Opens a popover (button with `aria-haspopup="menu"`, `aria-expanded`; Esc and outside click close it; arrow keys move between items):
  1. Profile (name, e-mail: existing account screen)
  2. Security & sessions (existing security screen: second factor, sessions, activity)
  3. Appearance: Light / Dark / Auto (segmented control; saves `uiTheme`)
  4. Language: العربية / English (saves `uiLanguage`, as today)
  5. Sign out (existing sign-out)
- No new screens: the profile menu links to screens that already exist.

## 8. Components

The build PR provides these in `src/components/ui/` with tokens only:

| Component | Notes |
|---|---|
| Button | Primary (gradient), secondary (surface), ghost, danger; sizes S/M; loading state; press motion |
| Input, textarea, select | Token borders, focus ring `--accent`; no-autofill props unchanged (NFR-021) |
| Tabs | Sliding indicator (§5) |
| Segmented control | Theme switch, filters |
| Toggle | `role="switch"` |
| Chip / badge | Status colours §2.3; agent chips with the agent colour |
| Card | Surface, radius 16, theme elevation |
| Chat bubble | Owner: gradient, white text; agent: `--surface-2` with the agent colour on the inline-start edge |
| Knowledge question card | `--warn` tint, gradient edge, one row of Keep old / Use new / Keep both per line (FR-099) |
| Toast | Slide and fade; `role="status"` |
| Skeleton | Shimmer; static under reduced motion |
| Avatar, avatar group | Agent colour + letter; overlap group for multi-agent threads |
| Dialog, popover, drawer | Focus trap, Esc, return focus |
| Tooltip | On hover and focus; not the only source of a name |

## 9. Brand

### 9.1 Logo «فريق معاذ» (owner's choice, 2026-12-05)

A modern Arabic «م» (the first letter of Moaaz) in the centre, an orbit around it (technology that keeps working), two dots on the
orbit plus a spark (the agent team, one of them the AI spark), on the brand gradient in a rounded square.

| File | Use |
|---|---|
| [`brand/logo-mark.svg`](brand/logo-mark.svg) | Full mark: side menu, sign-in, empty states, sizes ≥ 40 px |
| [`brand/logo-icon-small.svg`](brand/logo-icon-small.svg) | Simplified mark («م» and orbit only, thicker strokes): favicon, browser tab, sizes ≤ 32 px |

The build PR generates from these: `favicon.ico` (16/32/48), `icon.svg`, `apple-icon.png` (180), Android/PWA icons (192, 512,
maskable 512) and a 512 px PNG the owner may upload as the Telegram bot photo (BotFather, manual and optional).

### 9.2 Wordmark

"MoaazTech **Squad**": Readex Pro 700, "MoaazTech" in `--ink`, "Squad" in the brand gradient. It is always written left-to-right,
also in the Arabic interface (`dir="ltr"` on the wordmark). Minimum clear space around the mark: ¼ of its size.

### 9.3 Don'ts

Do not stretch, rotate or recolour the mark outside the gradient; do not place it on busy images; do not use the full mark below
40 px (use the small icon).

## 10. Out of scope

- No change to behaviour, data rules, APIs or texts other than the theme setting, the menu and the profile menu.
- E-mails keep their layout; only the accent colour changes to violet and the header shows the text wordmark (no images, so
  e-mail clients do not block anything).
- Telegram messages are unchanged (Telegram controls their look).
