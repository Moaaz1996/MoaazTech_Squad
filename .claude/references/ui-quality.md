# UI quality rules

Read this before designing, building, reviewing or testing any user interface. Skip it for products without a UI.

## Order of authority
1. The owner's brief, brand and examples they like.
2. The approved `docs/04-design/design-system.md`.
3. These rules.
4. Suggestions from the `ui-ux-pro-max` skill or the Impeccable checker. They are advice, never orders.

## Designing (phase 04)
- Use the `ui-ux-pro-max` skill (`--design-system`) for ideas. If the product already has a design system, extend it; do not
  generate a competing one.
- Show the owner 2 or 3 clearly different directions and wait for their choice.
- Record the choice in `docs/04-design/design-system.md`: colours as named tokens, fonts, type scale, spacing scale,
  corner and shadow rules, core components with all their states, tone of voice. Do not use the skill's `--persist` option;
  that file is the single source of truth.
- For Arabic or other right-to-left languages, search with `--rtl` and design both directions from the start.

## Building (phase 05)
- Tailwind 4 scans the whole repository, so example class names in `.claude` end up in the site's CSS (about 8 KB measured
  in one product). In the main CSS file, after the `@import` lines, add `@source not '<path to>/.claude';` with the path
  relative to that file, for example `'../../.claude'` from `src/styles/`.
- Use design tokens and existing components. No one-off colours, font sizes or spacing.
- Every screen handles: loading, empty, error, success, no permission, very long text, and small screens.
- Every control has hover, focus, active and disabled states. Keyboard focus is always visible.
- Use real HTML elements (`button`, `a`, `label`) before custom ones. Every input has a visible label.
- Use logical CSS (`margin-inline-start`, not `margin-left`) when the product may support right-to-left.
- Improving an existing screen: keep its features and content, and fix one layer at a time across the whole screen: spacing,
  colour, icons, text, fonts, layout, then details and motion.
- Do not invent testimonials, statistics, customer logos or claims to fill space. Ask for real content.

## Motion
- First ask if it should move at all. Things used all day (keyboard shortcuts, search, menus in a work tool) get little or no
  animation. Each animation needs a purpose: feedback, showing where something came from, or softening a sudden change.
- Keep it short: button press about 0.1–0.16 s, menus 0.15–0.25 s, dialogs and drawers 0.2–0.5 s. Closing is a little faster
  than opening. Use `ease-out` for things appearing, never `ease-in`.
- Animate `transform` and `opacity` (accordion height is the exception). Never `transition: all`. Never grow from
  `scale(0)`; start near 0.95.
- Use transitions, not keyframes, for anything the user can trigger twice quickly.
- Closed menus and dialogs cannot be clicked or reached with the keyboard.
- With `prefers-reduced-motion`, remove movement but keep simple fades. Apply hover movement only on devices with a mouse.
- Timings and curves are design tokens, like colours.

## Arabic and other right-to-left screens
Adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, CC BY 4.0, shortened and reworded.
- Put `lang="ar" dir="rtl"` on the page root. The whole layout mirrors: sidebar, logo, button order, progress bars.
- Mirror only icons that show direction (back, next, send, undo). Never mirror play, clock, checkmark, search or logos.
- Put names, English words, codes and user-typed text inside Arabic sentences in `<bdi>`. Put signed numbers in
  `<bdi dir="ltr">`, so `+12%` does not turn into `12%+`.
- Email, link, phone and code fields stay left-to-right inside, aligned to the right edge like the other fields.
- Use one digit style per product, `123` or `١٢٣`. The owner chooses. Format with `Intl.NumberFormat`, not by hand.
- Choose a font drawn for Arabic with real weights and a matching Latin font. Letter spacing is always 0, because it breaks
  joined letters. No italics.
- Arabic needs more room: body text 15 px or larger with line height 1.6–1.8, headings 1.3–1.4.
- Use Arabic punctuation (`،` `؛` `؟`). Write the Arabic as Arabic, not as a word-by-word translation, in one register.
- Copy Quran, hadith and other quoted text exactly from a source the owner approves. Never write it from memory.

## Dashboards, tables and forms
- Start from the decision or action the screen supports, and show that first. No welcome banner, and no row of number cards
  unless each number changes what the user does. No charts just to fill space.
- The main action is visible without hovering or opening a menu. Row actions stay reachable on a phone.
- Tables: numbers aligned to the end with equal-width digits, units shown, status in words and not colour only, headers visible
  while scrolling, and totals that match the active filter ("2 of 8").
- Before a change to access, money or data, the screen says exactly what will happen.
- On phones, redesign the layout; do not squeeze or endlessly stack the desktop one.

## Landing and marketing pages
- Within three seconds a visitor knows what is offered and what to do next. One main subject, one short paragraph.
- Each section answers one new question with evidence. Vary the layouts.
- Show the real product. Use only licensed or original images, and label samples as samples.
- Plain, specific words. Avoid "seamless", "unlock", "elevate", "revolutionary" and lines that fit any company.
- Never hide what people came for, such as price, address or hours. If it is missing, ask the owner.

## Test with realistic worst-case data (phases 05 and 08)
Demo data hides problems. Try the main screens with:
- very long and one-letter names, Arabic and accented names, emoji, long emails and file names without spaces;
- missing photo or optional fields; 0, 1 and 1,000+ items; large, negative and empty numbers;
- text about 30% longer, as in translations; 320 px width, 200% zoom, right-to-left, dark mode if supported.

Nothing may overlap, hide a button, show `null` or `NaN`, or say "1 members". Never cut off amounts or dates; when other text
is shortened, give a way to read it in full. Use made-up people and `example.com` addresses, and keep test data out of production.

## Avoid the "made by AI" look
Unless the owner chose it: purple-to-blue gradients, gradient text, cards inside cards, emoji as icons, everything centred,
the same rounded card repeated for every section, glow effects, tiny grey text, vague slogans,
a small capital-letter label above every heading, pill shapes everywhere.

## Automated check (phases 05, 06 and 08)
```bash
DO_NOT_TRACK=1 npx -y impeccable@4.13.22 detect <source folder or running URL>
```
- Exit code 0 = clean, 2 = findings, 1 = something could not be scanned (this is not a pass).
- Scan the running URL as well as the source: contrast and text size can only be checked on a rendered page.
- Accessibility findings (contrast, text size) must be fixed. Style findings are judged against the approved design system:
  if the owner chose that font or colour, ignore the finding and say so.
- Do not run `impeccable install`. It adds a hook after every edit and a second design workflow that conflicts with our gates.
