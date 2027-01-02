# Design system "Night Studio" — MoaazTech Squad

| Version | Date | Author | Status |
|---|---|---|---|
| 0.1 | 2026-12-05 | solution-architect (CR-011) | Approved by the owner on 2026-12-05 (direction «ب», logo «فريق معاذ»); effective when CR-011 is merged |
| 0.2 | 2026-12-06 | solution-architect (CR-012) | Agent colour keys and the owner's choice (§2.4, letter colour as built, DEV-127); display name in the profile menu (§7.3, DEV-125); toast with Undo, sortable and filterable tables, row selection, colour picker and the daily bar chart (§8.1–§8.5). Effective when CR-012 is merged |
| 0.3 | 2026-12-11 | business-analyst (CR-015) | Dictation language choice next to every mic button (§8.6, RULE-083). Effective when CR-015 is merged |
| 0.4 | 2026-12-14 | business-analyst (CR-016) | §8.6 aligned with the built component (ENH-012): selected option text is `--accent-ink`, not `--accent`. Effective when CR-016 is merged |
| 0.5 | 2026-12-26 | solution-architect (CR-029) | §11 Landing page. Effective when CR-029 is merged |
| 0.6 | 2026-12-30 | solution-architect (CR-034) | §12 More themes, movement, shorter menu, phone bar, Home. §5, §6, §7.1 and §7.3 noted. Effective when CR-034 is merged |
| 0.7 | 2027-01-02 | solution-architect (CR-046) | §16 Reports as PDF and e-mails. Effective when CR-046 is merged |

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

| Key (CR-012) | Colour | Default for | Letter on the avatar | Name (English / Arabic) |
|---|---|---|---|---|
| `violet` | `#6d4aff` | Coordinator | White | Violet / بنفسجي |
| `amber` | `#f59e0b` | Business Analyst | Deep ink `#16152b` | Amber / كهرماني |
| `pink` | `#ec4899` | Project Manager (built-in "Product Manager") | Deep ink | Pink / وردي |
| `rose` | `#e0567a` | Legal | Deep ink | Rose / زهري |
| `cyan` | `#06b6d4` | UX | Deep ink | Cyan / سماوي |
| `teal` | `#0ea5a4` | Finance | Deep ink | Teal / فيروزي |
| `lime` | `#84cc16` | HR | Deep ink | Lime / ليموني |
| `blue` | `#3b82f6` | Tech Lead | Deep ink | Blue / أزرق |

- The avatar shows the agent's colour with the first letter of the agent's name; the letter is white only on violet and deep ink
  on the other seven, so it keeps ≥ 4.5:1 in both themes (the avatar colour does not change with the theme; as built, DEV-127).
- **Automatic** (no stored colour): a built-in agent uses the colour of its role; an agent the owner creates gets one from this
  list chosen from its id (stable).
- **The owner's choice (CR-012, FR-103):** any agent can be given one of the 8 keys, or set back to Automatic, with the colour
  picker (§8.4). Only these 8 colours exist, so every avatar, reply edge and chip keeps the contrast above. Two agents may share a
  colour; the agent's name is always shown next to its colour, so colour is never the only cue (WCAG 1.4.1).
- Stored as `agent.colour` (the key, or null for Automatic); the CSS tokens stay `--agent-<role>` as built and the key maps to
  them (e.g. `teal` → `--agent-finance`), so no token is renamed.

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

- CR-034: slow movement without an end (glow, rings) and the switch for all movement are in §12.2.
- CSS only (transitions and keyframes); no animation library.
- `@media (prefers-reduced-motion: reduce)`: every animation and transition is reduced to ≤ 0.01 ms, loops stop, and the
  skeleton shows a static tint (TC-246).
- Animate only `transform` and `opacity` (and `grid-template-columns` for the menu) so motion stays smooth on phones (NFR-001).

## 6. Themes

- Choices: **Light**, **Dark**, **Auto** (follows the device). Default **Auto**. CR-034: seven more, §12.1.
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
- Items: CR-034 (§12.3): Home, Chat, Coordinator, Meetings, Reports, Knowledge, Agents, Notifications, Settings.

### 7.2 Tablet and phone (< 1024 px)

- The menu becomes a slide-in drawer opened from a menu button in the top bar; it closes on selection, on Esc and on tapping
  outside; focus moves into the drawer and back to the button.
- On phones the chat composer stays fixed at the bottom; the top bar shows the thread title and the agents taking part.

### 7.3 Profile menu

- At the bottom of the side menu: avatar, owner name and role («مالك الحساب» / "Account owner"). In the collapsed menu, the avatar
  only. CR-012 (FR-102): the name is the owner's **display name** (Settings → Profile, 1–60 characters); with no name the e-mail is
  shown, as built (DEV-125). The avatar letter is the first visible character (grapheme) of the name, or of the e-mail; the name is
  shown in its own direction (`<bdi>`).
- Opens a popover (button with `aria-haspopup="menu"`, `aria-expanded`; Esc and outside click close it; arrow keys move between items):
  1. Profile (CR-012: the **Profile** section at the top of Settings, with the display name field and the e-mail, read-only)
  2. Security & sessions (existing security screen: second factor, sessions, activity)
  3. Appearance: a round sample for each theme (saves `uiTheme`), and Movement on or off (CR-034, §12)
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
| Toast with action (CR-012) | §8.1 |
| Sortable table, filter bar (CR-012) | §8.2 |
| Row selection (CR-012) | §8.3 |
| Colour picker (CR-012) | §8.4 |
| Bar chart (CR-012) | §8.5 |
| Dictation language choice (CR-015) | §8.6 |

### 8.1 Toast with Undo (CR-012, FR-104, ADR-021)

- The existing toast (one region, `role="status"` while shown, 6 s, paused on hover and focus, Esc and a dismiss button,
  DEV-129) gains one optional **action button** after the text: «تراجع» / "Undo".
- The message names what happened: "Moved to the Trash" / «نُقل إلى سلة المهملات», "Task deleted" / «حُذفت المهمة».
- Undo is a real button in the tab order; the timer stops while the pointer is over the toast or focus is inside it (WCAG 2.2.1).
  After Undo, the toast says "Restored" / «استُعيد» for 6 s without an action, and focus goes to the restored item's row (or the
  list heading when the row cannot take focus).
- Reduced motion: no slide; the toast appears and leaves at once.

### 8.2 Sortable table and filter bar (CR-012, FR-105)

- A sortable column title is a `<button>` inside the `<th>`; the `<th>` carries `aria-sort="ascending" | "descending"` on the sorted
  column only (none on the others). An arrow icon shows the direction (up = ascending, down = descending, the same in both languages).
- First click: numbers and dates **descending** (largest, newest first), text **ascending** (Arabic and English collation of the UI
  language); second click reverses. Tabular numerals as today.
- Card mode on phones (DEV-132) shows a "Sort by" select above the cards with the same choices.
- **Filter bar** above the table: labelled selects (Agent, Model, Event) and date fields (From, To) using the shared field classes,
  plus "Clear filters". Filters apply at once; the result count is announced in a polite live region ("12 rows" / «12 صفًا»). Sort
  and filters are kept in the page address.

### 8.3 Row selection (CR-012, FR-107)

- First column: a checkbox named by the row ("Select Meeting notes 3 Dec" / «تحديد …»); header checkbox "Select all on this page"
  with the mixed state when some are selected.
- A bar above the table shows "n selected" and the primary button "Restore selected (n)"; disabled when none is selected.
- Results: a toast "n items restored"; items not restored stay ticked and a list next to the table (`role="alert"`) names each with
  its reason.

### 8.4 Colour picker (CR-012, FR-103)

- On the agent's page: a radio group «اللون» / "Colour" with 9 options: **Automatic** (shows the automatic colour) and the 8 swatches
  of §2.4, each a 32 px circle with its name as the accessible name and as a tooltip, the selected one with a check mark and a
  2 px ring in `--ink` (≥ 3:1 against the page in both themes); arrow keys move and select (native radios).
- A live avatar preview next to the group; the choice is saved at once (API-114) with the toast; a failed save puts the last saved
  choice back (as Appearance).

### 8.5 Daily bar chart (CR-012, FR-106)

- Drawn by the app as **inline SVG in a React component**, no chart library and no outside service; the CSP and the bundle stay as
  they are (ADR-020). Colours are tokens through classes (`fill-accent` for bars, `stroke-line` for the grid, `text-mute` for axis
  labels), so both themes work and the lint rule (no raw colours) still applies.
- One bar per day of the selected month, zero days drawn as a 1 px baseline mark; Y axis with 3–4 rounded steps (US$ or tokens);
  X axis labels every 5 days; Western digits (RULE-057); days run right-to-left in Arabic (the SVG is mirrored with logical
  layout, text is not mirrored).
- The SVG has `role="img"` and an accessible name from the summary sentence; bars are not focusable. The summary sentence is visible
  under the title ("This month: US$ 4.20 in total, highest on 12 Dec (US$ 0.90), US$ 0.35 per day used") and the **per-day table
  below is the full text equivalent** (NFR-009). Hovering a bar shows its value as a tooltip; the table is the keyboard path.
- A segmented control "Cost / Tokens" (default Cost) switches bars, axis and summary. Reduced motion: no grow animation (otherwise
  bars grow 300 ms with `transform`).
- At 390 px the chart scales to the card width (no sideways scroll); bars keep ≥ 2 px width.

### 8.6 Dictation language choice (CR-015, FR-013, RULE-083)

- Placed **directly before** each mic button (chat message box, Coordinator Notes, Coordinator Reminders), in the same row; a
  compact segmented control built as a native radio group named «لغة الإملاء» / "Dictation language" (visible label on desktop,
  visually hidden label on phones, the group name is always announced).
- Two options, each written in its own language and marked with `lang`: «العربية» (`lang="ar"`) and "English" (`lang="en"`);
  on phones the short forms «ع» / "EN" with the full name as the accessible name and tooltip. Selected option: `--accent-soft`
  background and **`--accent-ink`** text (CR-016: `--accent` on `--accent-soft` is 4.38:1 in the light theme and 4.39:1 in the dark theme, below AA 4.5:1; `--accent-ink` gives 5.54:1 light and 8.77:1 dark; the built component already uses it), as other segmented controls; same height and touch target as the mic button.
- Keyboard: one tab stop for the group, arrow keys change the choice, visible focus ring `--accent`. Order follows the page
  direction (Arabic first on the right in RTL, English first on the left in LTR).
- While recording and while "Writing it down…": the control is disabled (not hidden), and the stop button reads
  "Stop 0:12 / 5:00 · Arabic" / «إيقاف 0:12 / 5:00 · العربية»; its accessible name includes the language.
- At 360 px the control, mic, attach and send buttons fit without sideways scrolling; if they do not, the row wraps and the
  control stays next to the mic.
- Contrast and reduced motion as §2.5 and §5 (the indicator does not slide under reduced motion).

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

- No change to behaviour, data rules, APIs or texts other than the theme setting, the menu and the profile menu (CR-011) and the
  CR-012 items of §2.4, §7.3 and §8.1–§8.5.
- Not in CR-012 (owner decision 2026-12-06): a shorter side menu with a "More" group (the §7.1 list stays as built, DEV-124) and
  keyboard shortcuts.
- E-mails keep their layout; only the accent colour changes to violet and the header shows the text wordmark (no images, so
  e-mail clients do not block anything).
- Telegram messages are unchanged (Telegram controls their look).

## 11. Landing page (CR-029, FR-179)

- **Idea:** the orbit of the logo. The agents travel on it; when somebody asks, they leave the orbit, talk, and come back with one answer.
- **Always dark** (the dark tokens of §2, whatever the theme of the device), fonts of §3, agent colours of §2.4. One colour gradient, kept for
  the orbit and the main button.
- **Movement:** transform and opacity only, or one canvas behind the text. The scenes (discussion, squad, day) play by themselves while they are on
  the screen, start again after their end, and stop with the pause button; scrolling only moves the page (CR-031). Buttons and planets follow the
  pointer. All of it is off with "less movement". Text is in the page from the server and never waits for a script.
- **No new library, no request to another company**, no video. The security policy of the pages stays as it is.
- **Address:** `/ar` and `/en` show the page to a visitor without a session cookie; the address does not change. With a session cookie the app
  answers as before. Search engines may list this page only; every other page stays unlisted.
- **Logo:** on the signed-out pages it opens the landing page, also when a session has ended (CR-031).
- **Contact address:** from the settings of the admin portal (CR-031, ADR-040 §12); without it none is shown.

## 12. More themes, movement and a shorter menu (CR-034, FR-187..FR-191)

### 12.1 Themes

A theme is one block of tokens (`[data-theme='<name>']`). It changes background, surfaces, lines, text, accent and the two brand gradients. Agent
colours, spacing, fonts and radius stay. Light themes start from the values of §2 (light), dark ones from the dark status colours and shadows.

| Theme | Kind | Background | Surface | Accent | Gradient of the main button |
|---|---|---|---|---|---|
| Sky (`sky`) | Light | `#eef6fd` | `#ffffff` | `#0b66c3` | `#0b5fc0 #0a6f9e #0c7a72` |
| Sand (`sand`) | Light | `#faf6ef` | `#fffdf9` | `#a8480f` | `#b34a10 #9c5a0c #b63a34` |
| Blossom (`blossom`) | Light | `#fdf3f7` | `#ffffff` | `#b8245f` | `#c02463 #b52a6d #8431c4` |
| Midnight blue (`midnight`) | Dark | `#071229` | `#0d1c3d` | `#6aa5ff` | `#1d5fe0 #1a6cc4 #0c7a9c` |
| Deep ocean (`ocean`) | Dark | `#04181c` | `#0a262c` | `#3fd0c0` | `#0a7a72 #0a7588 #147a50` |
| Sunset (`sunset`) | Dark | `#1a0a1e` | `#28112e` | `#ff8a72` | `#c9304f #b8481c #9b2fd0` |
| Black and gold (`gold`) | Dark | `#0d0c0a` | `#181613` | `#e6b54a` | `#8a5f10 #96690f #7f6420` |

- Every pair of text and background has at least 4.5 to 1, also on the glow (14 % accent), on a lit card (10 % accent) and on the gradient; a test
  computes it for all themes (TC-564).
- The block works on any element, so the small pictures in Settings show the real colours.
- A new theme opens as a circle from the pressed picture (View Transitions of the browser, 620 ms). Without support it changes at once.

### 12.2 Movement

| Where | What |
|---|---|
| Background of the app, the portal and the pages before sign-in | Two soft glows that drift (from 1024 px width); before sign-in also two thin rings that turn |
| A new page | Its parts come in one after the other (460 ms, at most 210 ms later) |
| Cards | Light follows the pointer; links lift by 4 px |
| Menu and tabs | The mark slides to the open page |
| Main button | A shine on hover |
| Numbers and bars of the dashboard | Count and grow once |
| Home | The agents turn around the logo (70 s), and stand still while the pointer or the keyboard is on them |

- CSS only, position and opacity; three small helpers in the page (pointer light, counting, circle). No library.
- Off when the device asks for less movement (`prefers-reduced-motion`), or when the person switches it off: cookie `msq_motion` (`on` | `off`, not
  sensitive, `SameSite=Lax`, 1 year), read on the server (`<html data-movement>`), so nothing moves first.

### 12.3 Menu, tabs, phone

- Nine entries: Home, Chat, Coordinator, Meetings, Reports, Knowledge, Agents, Notifications, Settings.
- Tabs over the page: **Settings** (General, AI connections, Members, Connected apps, Plan, Usage, Security, Privacy and data, Trash; each tab as wide as its name) and **Reports** (Daily report,
  Tracking). They are links to the unchanged addresses. On a phone the row scrolls inside itself and shows the open tab.
- Below 640 px a bar at the bottom (68 px and the safe area): Home, Chat, Coordinator, Knowledge, Notifications; in the portal Dashboard, Accounts,
  Agents, Plans, Chat. The drawer (§7.2) has all entries. Toasts and the composer stay above the bar.

### 12.4 Home

Greeting by the time of day, "What shall we work on?", New conversation, the ring of up to eight agents, the next step while the AI connection or the
agents are missing, and the last three conversations. More than five agents on a phone: letters without names (the name stays for screen readers).

## 13. Home, lists and numbered pages (CR-042, FR-202..FR-204)

| Part | Rule |
|---|---|
| Numbers on Home | A card with icon, name, number (counts up once, not with reduced movement) and one line that compares with the week before. No comparison when that week was empty |
| Chart | Bars in the accent colour, one for each day, 4 px round at the top; the number appears on pointing and is read as text; one sentence above says the total and the highest day |
| Busiest agents | Avatar, name, number and a bar in the agent's colour. The number says it, the bar only repeats it |
| Actions of a row (`RowActions`) | Icons of 40 px with a tooltip; each name contains the title of the row. On a phone one button "⋯" of 44 px opens the same actions as a menu |
| Agent labels (`AgentLabels`) | Chip with the agent's colour and name, at most 4, then "+n" with the other names |
| Pages (`Pagination`) | Previous, numbers, Next; first and last page always, "…" for a gap; the current one has `aria-current="page"`. Hidden when there is only one page |

## 14. My day (CR-043, FR-205..FR-207)

| Part | Rule |
|---|---|
| Box | One line with microphone and "Add"; what was understood appears below as a small form, never saved without "Save" |
| Row | Round tick of 40 px, title, details (2 lines), time, kind, source; change and delete as icons whose names contain the title. An event of the calendar has a calendar icon instead of the tick |
| Parts | Late in the error colour, with the word "Late" beside it; empty parts are not shown |
| View | A switch List, Day, Week, Month that answers at once; the list follows when it has loaded |
| Month | Every day is one link, read as the full date with the number of entries. At most 3 entries, then "+n"; on a phone dots and the number. Weeks are one column on a phone |
| Card of the Coordinator | Same look as the card of an event: what will be saved, "Nothing is saved before you press Confirm", Confirm, Discard; the result stays readable |

## 15. Reports, Knowledge and rows on a page (CR-044, CR-045, FR-209..FR-214)

| Part | Rule |
|---|---|
| Rows on a page (`Pagination` with `rows`) | A small list "Rows per page" with 10, 20, 50 and 100 beside the page numbers, shown when there are more than 10 entries. The choice is remembered for each list in the browser; the first entry that was in sight stays in sight |
| Report list | Entries below the name of their month: day, number of conversations, and a chip only when suggestions wait. A tick box before each entry; Export and Delete appear when one is ticked. On a phone the list and the report are one after the other, with "All reports" to go back |
| Closed card | The whole heading is one button with `aria-expanded` and a chevron; below it at most two lines of the text. Open, the text has its headings, lists and bold words |
| Agent labels on knowledge (`AccessLabels`) | The chips of §13 under "Used by", or one chip "All agents" |
| Trash of the knowledge | The same list as the page Trash, with its own tab beside the other parts of Knowledge |

## 16. Reports as PDF and e-mails (CR-046, FR-215, FR-216)

The owner chose design 1 of 5 for both on 2027-01-02. Both use the light colours of §2 in every theme of the app.

| Part | Report (PDF, A4) | E-mail (at most 640 px) |
|---|---|---|
| Header | `--brand-gradient-strong`, white text, white logo mark with the name beside it | The same, with the plain colour `#5a36f0` below it for programs without colour mixes |
| Ground and cards | `--bg` with white cards, 1 px `--line`, round corners | One white card on `--bg` |
| Numbers | Four white tiles that overlap the header, number in `--accent-ink` | Not used |
| Text | IBM Plex Sans Arabic, headings Readex Pro | Fonts of the device (Segoe UI, Tahoma, Arial): mail programs do not load ours reliably |
| Agents | Name in the agent's colour (§2.4), dark enough to read | Not used |
| Button, code | Not used | Button `#5a36f0` with white text, 48 px high; code 36 px on `--accent-soft`, always left to right |
| Arabic | Everything mirrored; the logo and its name stay left to right | The same |
| Logo | Drawn into the file | A small PNG from our own address, with the name as text beside it |

Sizes: report text at least 11 pt, small text 9 pt; e-mail text 16 px, small text 12 px. All text has at least 4.5:1 contrast.
