import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/integration/**/*.test.ts', 'tests/contract/**/*.test.ts'],
    exclude: ['node_modules/**', 'tests/e2e/**', 'spikes/**', '.next/**'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: { LOG_LEVEL: 'silent' },
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
      // Server-side code is measured here. Pages, layouts and client components are covered by the
      // Playwright smoke test (tests/e2e), not by unit coverage.
      include: [
        'src/lib/**/*.ts',
        'src/modules/**/*.ts',
        'src/app/api/**/*.ts',
        'src/app/_server/**/*.ts',
        'src/jobs/**/*.ts',
        'src/channels/**/*.ts',
      ],
      exclude: [
        '**/*.test.ts',
        '**/*.d.ts',
        '**/types.ts',
        // Next.js / next-intl glue that only runs inside the framework (react-server); exercised by the
        // production build and the Playwright smoke test. Its logic lives in tested modules.
        'src/lib/i18n/navigation.ts',
        'src/app/_server/i18n-request.ts',
        'src/app/_server/session.ts',
      ],
      // project-structure.md §5: >= 80 % lines overall, >= 85 % for domain modules, from the first slice.
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 75,
        'src/modules/**': { lines: 85, statements: 85 },
      },
    },
  },
});
