// ESLint flat config (project-structure.md §3).
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// RTL: physical direction utilities are banned; use logical ones (ms-, me-, ps-, pe-, start-, end-, text-start).
// ADR-020 (CR-011): components use design tokens, never raw hex colours, in class names, styles and SVG paint.
const RAW_HEX = '/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z_-])/';
const COLOUR_ATTRIBUTE = '/^(className|style|fill|stroke|color|stopColor)$/';

// CR-011 build PR 3 (TD-069): screens use the tokens, never Tailwind palette colours (`text-slate-600`, `bg-red-50`,
// `bg-white`, `hover:bg-brand-600` …) in any string in src/components and src/app (the dark theme no longer remaps them).
const PALETTE_CLASS =
  '/(^|[\\s:"\'`])!?(bg|text|border|border-[xyse]|border-[tb]|ring|ring-offset|divide|outline|fill|stroke|from|via|to|placeholder|decoration|shadow|accent|caret)-((slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand)-[0-9]{2,3}|white|black)(?![0-9a-zA-Z_-])/';
const PALETTE_MESSAGE =
  'Use the design tokens (bg-surface, text-ink, text-mute, border-line, bg-err-bg …), not Tailwind palette colours (CR-011, TD-069).';
const PALETTE_SELECTORS = [
  { selector: `Literal[value=${PALETTE_CLASS}]`, message: PALETTE_MESSAGE },
  { selector: `TemplateElement[value.raw=${PALETTE_CLASS}]`, message: PALETTE_MESSAGE },
];

const PHYSICAL_CLASS =
  '/(^|\\s)(-?(ml|mr|pl|pr|left|right|scroll-ml|scroll-mr|scroll-pl|scroll-pr)-|(border|rounded)-[lr](-|\\s|$)|rounded-(tl|tr|bl|br)(-|\\s|$)|text-(left|right)(\\s|$)|float-(left|right)(\\s|$)|clear-(left|right)(\\s|$))/';

// --- Import fences ---------------------------------------------------------------------------------------------
const FENCES = {
  // TD-012, data-model.md §7 / ADR-014: only the `ai` and `channels` modules may reveal secrets.
  secrets: {
    patterns: [
      {
        group: ['@/lib/crypto/secrets', '**/lib/crypto/secrets', './secrets', '../crypto/secrets'],
        message: 'Only the ai and channels modules may use the secret store (ADR-014).',
      },
    ],
  },
  // CR-020 C1 (ADR-022 §1): the BYPASSRLS connection only in the named platform steps of src/jobs/system.
  systemDb: {
    patterns: [
      {
        group: ['@/lib/db/system', '**/lib/db/system', '**/db/system'],
        message:
          'The system connection (msq_system) is only for the named steps in src/jobs/system (ADR-022).',
      },
    ],
  },
  jobsSystem: {
    patterns: [
      {
        group: ['@/jobs/system', '@/jobs/system/**', '**/jobs/system', '**/jobs/system/**'],
        message: 'System steps are wired only by the job runner and the container (ADR-022).',
      },
    ],
  },
  // CR-020 C1 (ADR-022 amendment rev 3): the login-level connection only where the container and guards wire it.
  globalDb: {
    patterns: [
      {
        group: ['@/lib/db/global', '**/lib/db/global'],
        message: 'The global connection (msq_global) is wired by src/app/_server only (ADR-022).',
      },
    ],
  },
  // CR-020 C3 (ADR-027 §2): the staff connection is wired by the container only.
  staffDb: {
    patterns: [
      {
        group: ['@/lib/db/staff', '**/lib/db/staff'],
        message: 'The staff connection (msq_staff) is wired by the container only (ADR-027).',
      },
    ],
  },
  // CR-022 (RULE-113, RULE-142; ADR-043 §3): the platform's own AI key is only for the admin host, never for a customer,
  // an account, its jobs or Telegram.
  platformAi: {
    patterns: [
      {
        group: [
          '@/modules/platform-ai',
          '@/modules/platform-ai/**',
          '**/modules/platform-ai',
          '../platform-ai',
        ],
        message: 'The platform AI connections are only for the admin host (RULE-113, ADR-043).',
      },
    ],
  },
  // CR-020 C1: no raw SQL client outside the database layer; every query goes through a Db port and its context.
  rawSql: {
    paths: [
      {
        name: '@/lib/db/client',
        importNames: ['getSql', 'createSqlClient', 'postgresDb', 'poolFor'],
        message: 'Use the Db port (getDb) so every query runs with its account context (ADR-022).',
      },
    ],
  },
};

function fence(files, names, ignores) {
  const patterns = names.flatMap((n) => FENCES[n].patterns ?? []);
  const paths = names.flatMap((n) => FENCES[n].paths ?? []);
  return {
    files,
    ...(ignores ? { ignores } : {}),
    rules: { 'no-restricted-imports': ['error', { patterns, paths }] },
  };
}

function importFences() {
  const all = ['secrets', 'systemDb', 'jobsSystem', 'globalDb', 'staffDb', 'rawSql', 'platformAi'];
  const without = (...allowed) => all.filter((n) => !allowed.includes(n));
  return [
    fence(['src/**/*.{ts,tsx}'], all),
    fence(
      ['src/modules/ai/**', 'src/modules/channels/**', 'src/channels/**', 'src/modules/apps/**'],
      without('secrets'),
    ),
    fence(['src/lib/crypto/**'], without('secrets')),
    fence(['src/lib/db/**'], without('systemDb', 'globalDb', 'staffDb', 'rawSql')),
    fence(['src/app/_server/**'], without('globalDb')),
    fence(['src/app/_server/container.ts'], without('globalDb', 'staffDb', 'jobsSystem', 'platformAi')),
    fence(['src/app/api/v1/admin/**', 'src/app/*/admin/**'], without('platformAi')),
    fence(['src/app/api/v1/health/route.ts'], without('globalDb')),
    fence(['src/app/api/v1/health/route.test.ts'], without('globalDb', 'rawSql')),
    fence(['src/jobs/**'], without('jobsSystem')),
    fence(['src/jobs/system/**'], without('jobsSystem', 'systemDb')),
  ];
}

export default tseslint.config(
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
      'spikes/**',
      'docs/**',
      'templates/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.{ts,tsx,mjs,js}'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['src/**/*.tsx'],
    ...react.configs.flat.recommended,
    ...react.configs.flat['jsx-runtime'],
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      globals: { ...globals.browser },
    },
    settings: { react: { version: 'detect' } },
    plugins: { react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y, '@next/next': nextPlugin },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat['jsx-runtime'].rules,
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      'react/no-danger': 'error', // only the sanitised Markdown renderer may opt out, with a comment
      'react/prop-types': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name='className'] Literal[value=${PHYSICAL_CLASS}]`,
          message: 'Use logical Tailwind utilities (ms-/me-/ps-/pe-/start-/end-/text-start) for RTL support.',
        },
        {
          selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=${PHYSICAL_CLASS}]`,
          message: 'Use logical Tailwind utilities (ms-/me-/ps-/pe-/start-/end-/text-start) for RTL support.',
        },
        {
          selector: `JSXAttribute[name.name=${COLOUR_ATTRIBUTE}] Literal[value=${RAW_HEX}]`,
          message:
            'Use the design tokens (bg-surface, text-ink, text-accent …), not raw hex colours (ADR-020).',
        },
        {
          selector: `JSXAttribute[name.name=${COLOUR_ATTRIBUTE}] TemplateElement[value.raw=${RAW_HEX}]`,
          message:
            'Use the design tokens (bg-surface, text-ink, text-accent …), not raw hex colours (ADR-020).',
        },
        ...PALETTE_SELECTORS,
      ],
    },
  },
  {
    // The same palette rule for class constants in the .ts files of the components (e.g. components/ui/field.ts).
    files: ['src/components/**/*.ts', 'src/app/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-syntax': ['error', ...PALETTE_SELECTORS] },
  },
  {
    // Domain and library code: no wall-clock reads outside the injected Clock (project-structure.md §2).
    files: [
      'src/modules/**/*.ts',
      'src/lib/**/*.ts',
      'src/jobs/**/*.ts',
      'src/channels/**/*.ts',
      'src/apps/**/*.ts',
    ],
    ignores: ['src/lib/time/**', '**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'Use the injected Clock (src/lib/time/clock.ts) instead of new Date().',
        },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: 'Use the injected Clock (src/lib/time/clock.ts) instead of Date.now().',
        },
      ],
    },
  },
  {
    // Module boundaries (project-structure.md §1): API routes import only module entry points and lib;
    // modules talk to each other only through index.ts.
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { typescript: { alwaysTryTypes: true, project: './tsconfig.json' } },
      'boundaries/include': ['src/**/*'],
      'boundaries/elements': [
        { type: 'api', pattern: 'src/app/api/**', partialMatch: false },
        { type: 'server', pattern: 'src/app/_server/**', partialMatch: false },
        { type: 'page', pattern: 'src/app/**', partialMatch: false },
        { type: 'module', pattern: 'src/modules/*', capture: ['name'] },
        { type: 'jobs', pattern: 'src/jobs/**', partialMatch: false },
        { type: 'channels', pattern: 'src/channels/**', partialMatch: false },
        { type: 'apps', pattern: 'src/apps/**', partialMatch: false },
        { type: 'component', pattern: 'src/components/**', partialMatch: false },
        { type: 'lib', pattern: 'src/lib/**', partialMatch: false },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            { from: { element: { type: 'lib' } }, allow: { to: { element: { type: 'lib' } } } },
            {
              from: { element: { type: 'api' } },
              allow: [
                { to: { element: { type: ['lib', 'api', 'server'] } } },
                { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
              ],
            },
            {
              from: { element: { type: 'page' } },
              allow: [
                { to: { element: { type: ['lib', 'component', 'page', 'server'] } } },
                { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
              ],
            },
            {
              // Composition root: wires module entry points, the job runner and channel adapters.
              from: { element: { type: 'server' } },
              allow: [
                { to: { element: { type: ['lib', 'server', 'jobs', 'channels', 'apps'] } } },
                { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
              ],
            },
            {
              from: { element: { type: 'component' } },
              allow: { to: { element: { type: ['lib', 'component'] } } },
            },
            {
              from: { element: { type: 'module' } },
              allow: [
                { to: { element: { type: 'lib' } } },
                { to: { element: { type: 'module', captured: { name: '{{from.captured.name}}' } } } },
                { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
              ],
            },
            {
              from: { element: { type: ['jobs', 'channels', 'apps'] } },
              allow: [
                { to: { element: { type: ['lib', 'jobs', 'channels', 'apps'] } } },
                { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
              ],
            },
          ],
        },
      ],
    },
  },
  // Import fences (TD-012 / ADR-014 secrets; CR-020 C1 / ADR-022 §1 database planes). One `no-restricted-imports`
  // rule applies per file, so each zone below lists every fence that still holds there (the last matching zone wins).
  ...importFences(),
  {
    files: ['scripts/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.test.ts', 'tests/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  prettier,
);
