import { describe, expect, it } from 'vitest';

import { UI_THEMES } from '@/lib/theme';

import { configuredProcessors } from './processors';
import { settingsPatchSchema } from './schemas';
import { toApi } from './service';

const row = {
  ui_language: 'ar' as const,
  report_language: 'ar' as const,
  answer_language: 'auto' as const,
  time_zone: 'Asia/Riyadh',
  daily_report_time: '21:00',
  daily_report_enabled: true,
  daily_report_channels: ['in_app' as const],
  retention_days: 365,
  telegram_expert_access: false,
  teams_expert_access: true,
  light_model_connection_id: null,
  light_model_id: null,
  budget_unit: null,
  budget_amount: null,
  budget_hard_stop: false,
  semantic_kb_search: false,
  ui_theme: 'auto' as const,
};

describe('settings mapping', () => {
  it('RULE-054 maps the budget amount to the field of its unit (bigint or string from the driver)', () => {
    expect(
      toApi({ ...row, budget_unit: 'usd', budget_amount: '20000000', budget_hard_stop: true }).budget,
    ).toEqual({ unit: 'usd', amountMicrosUsd: 20_000_000, tokens: null, hardStop: true });
    expect(toApi({ ...row, budget_unit: 'tokens', budget_amount: 5n }).budget).toEqual({
      unit: 'tokens',
      amountMicrosUsd: null,
      tokens: 5,
      hardStop: false,
    });
    expect(toApi(row).budget).toBeNull();
    expect(toApi({ ...row, light_model_connection_id: 'c', light_model_id: 'm' }).lightModel).toEqual({
      connectionId: 'c',
      modelId: 'm',
    });
  });

  it('API-010 patch schema needs at least one known field', () => {
    expect(settingsPatchSchema.safeParse({}).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ timeZone: 'Asia/Dubai' }).success).toBe(true);
    expect(settingsPatchSchema.safeParse({ timeZone: 'Nowhere/City' }).success).toBe(false);
  });

  it('TC-243 FR-100 uiTheme maps from ui_theme and the patch accepts only the themes of the list', () => {
    expect(toApi(row).uiTheme).toBe('auto');
    expect(toApi({ ...row, ui_theme: 'dark' }).uiTheme).toBe('dark');
    for (const uiTheme of UI_THEMES) {
      expect(settingsPatchSchema.safeParse({ uiTheme }).success).toBe(true);
    }
    for (const uiTheme of ['Dark', 'system', '', null, 1]) {
      expect(settingsPatchSchema.safeParse({ uiTheme }).success).toBe(false);
    }
  });

  it('NFR-007 processors come from configuration', () => {
    expect(configuredProcessors({}).map((p) => p.key)).toEqual(['supabase', 'vercel']);
    expect(
      configuredProcessors({
        R2_BUCKET: 'b',
        SENTRY_DSN: 'x',
        TELEGRAM_BOT_TOKEN: 't',
        TAVILY_API_KEY: 'k',
        BRAVE_SEARCH_API_KEY: 'k',
      }).map((p) => p.key),
    ).toEqual(['supabase', 'vercel', 'r2', 'sentry', 'telegram', 'tavily', 'brave']);
  });

  it('NFR-007 CR-008 with Supabase Storage chosen, files are listed under Supabase Storage, not R2', () => {
    expect(
      configuredProcessors({
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_STORAGE_BUCKET: 'msq',
        R2_BUCKET: 'b',
      }).map((p) => p.key),
    ).toEqual(['supabase', 'vercel', 'supabaseStorage']);
    expect(configuredProcessors({ STORAGE_PROVIDER: 'supabase' }).map((p) => p.key)).toEqual([
      'supabase',
      'vercel',
    ]);
  });
});
