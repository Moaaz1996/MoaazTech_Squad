# MoaazTech Squad

A private team of AI experts for one owner: chat with specialist agents, a Knowledge Base, a daily report, scheduled
tracking, a Coordinator (reminders, tasks, notes, meetings) and Telegram, in Arabic and English.

This repository follows the gated 9-phase delivery process in [CLAUDE.md](CLAUDE.md). Product documents are in
[`docs/`](docs/); the technical design is in [`docs/04-design/`](docs/04-design/) and development progress in
[`docs/05-development/progress.md`](docs/05-development/progress.md).

## Stack

Next.js (App Router) + TypeScript (strict) + Tailwind CSS + next-intl · Zod · Supabase Postgres · Vitest · Playwright.
See [architecture.md](docs/04-design/architecture.md) and the ADRs.

## Local development

Requirements: Node.js 22 (`.nvmrc`) and npm. Docker is only needed for the optional local Supabase stack.

```bash
nvm use
npm ci
cp .env.example .env.local    # names only in the example; put local values in .env.local (never committed)
npm run dev                   # http://localhost:3000 → redirects to /ar or /en
```

### Scripts

| Script | What it does |
|---|---|
| `npm run lint` | ESLint (module boundaries, RTL logical classes, a11y), Prettier check, ar/en message-key check, OpenAPI lint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit, contract and database tests (Vitest) with coverage thresholds (≥ 80 % lines; ≥ 85 % for `src/modules`) |
| `npm run build` | Production build |
| `npm run test:e2e` | Playwright smoke tests against a production server on port 3100 (Chromium desktop and 360 px) |
| `npm run format` | Prettier write |

CI (`.github/workflows/ci.yml`) runs `npm ci`, `lint`, `typecheck`, `test` and `build` on every pull request.

### Database

- Migrations live in [`supabase/migrations/`](supabase/migrations/) (timestamped SQL; never edit an applied migration,
  add a new one).
- `npm test` applies all migrations to an in-memory Postgres (PGlite) with a small test-only Supabase shim and checks
  tables, constraints and row-level security (`tests/integration/`). No Docker needed.
- Optional full local stack: `npx supabase start` then `npx supabase db reset` (needs Docker and access to Supabase's
  image registry). Set `DATABASE_URL` in `.env.local` to the local connection string.
- `GET /api/v1/health` answers `200` when the database is reachable and `503` problem+json otherwise.

### E2E tests

Playwright uses the browsers in `PLAYWRIGHT_BROWSERS_PATH` and never downloads them in this setup. On a fresh machine,
run `npx playwright install chromium` once.

### Changing dependencies

Versions are pinned exactly and must be at least two weeks old. Resolve with npm 11, which also avoids an npm 10
resolver crash on this dependency set:

```bash
npx npm@11.6.2 install --save-exact --before="$(date -u -d '14 days ago' +%Y-%m-%dT00:00:00Z)" <package>@<version>
npm ci && npm audit --omit=dev --audit-level=high
```

## Secrets

Never commit `.env` files, keys or tokens. Variable names are listed in [`.env.example`](.env.example); values live in
Vercel and GitHub environment secrets. The owner's AI and speech keys are entered in the app and stored encrypted.
