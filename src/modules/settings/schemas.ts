import { z } from 'zod';

import { UI_THEMES } from '@/lib/theme';
import { isValidTimeZone } from '@/lib/time/zones';

const channel = z.enum(['in_app', 'email', 'telegram', 'teams']);

export const dailyReportSchema = z.strictObject({
  enabled: z.boolean(),
  time: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/),
  channels: z.array(channel).max(3),
});

export const modelRefSchema = z.strictObject({
  connectionId: z.uuid(),
  modelId: z.string().min(1).max(200),
});

/** RULE-054: amount in USD micro-units or tokens, matching the unit. */
export const budgetSchema = z
  .strictObject({
    unit: z.enum(['usd', 'tokens']),
    amountMicrosUsd: z.number().int().min(1).nullable().optional(),
    tokens: z.number().int().min(1).nullable().optional(),
    hardStop: z.boolean(),
  })
  .superRefine((b, ctx) => {
    if (
      b.unit === 'usd' &&
      (b.amountMicrosUsd === null ||
        b.amountMicrosUsd === undefined ||
        (b.tokens !== null && b.tokens !== undefined))
    ) {
      ctx.addIssue({ code: 'custom', path: ['amountMicrosUsd'], message: 'required for unit usd' });
    }
    if (
      b.unit === 'tokens' &&
      (b.tokens === null ||
        b.tokens === undefined ||
        (b.amountMicrosUsd !== null && b.amountMicrosUsd !== undefined))
    ) {
      ctx.addIssue({ code: 'custom', path: ['tokens'], message: 'required for unit tokens' });
    }
  });

/** API-010 SettingsPatch (minProperties: 1). */
export const settingsPatchSchema = z
  .strictObject({
    uiLanguage: z.enum(['ar', 'en']).optional(),
    reportLanguage: z.enum(['ar', 'en']).optional(),
    answerLanguage: z.enum(['auto', 'ar', 'en']).optional(),
    timeZone: z.string().max(64).refine(isValidTimeZone, { message: 'invalid IANA time zone' }).optional(),
    dailyReport: dailyReportSchema.optional(),
    retentionDays: z.number().int().min(30).max(730).optional(), // RULE-018
    telegramExpertAccess: z.boolean().optional(), // RULE-043
    teamsExpertAccess: z.boolean().optional(), // RULE-043, RULE-173
    lightModel: modelRefSchema.nullable().optional(),
    budget: budgetSchema.nullable().optional(),
    semanticKbSearch: z.boolean().optional(),
    uiTheme: z.enum(UI_THEMES).optional(), // CR-011 FR-100
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one setting' });

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

/** CR-020 C2b: a change of nothing but the member's own preferences in this account (`member_settings`). */
export function isPersonalPatch(patch: SettingsPatch): boolean {
  return Object.keys(patch).every((key) => ['uiLanguage', 'timeZone', 'uiTheme'].includes(key));
}

/** API-011/012 NotificationPreferences (RULE-038). */
export const PREFERENCE_TYPES = ['reminder', 'daily_report', 'scheduled_report', 'system_alert'] as const;
export const PREFERENCE_CHANNELS = ['in_app', 'email', 'telegram', 'teams'] as const;

export const notificationPreferencesSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        type: z.enum(PREFERENCE_TYPES),
        channel: z.enum(PREFERENCE_CHANNELS),
        enabled: z.boolean(),
      }),
    )
    .max(PREFERENCE_TYPES.length * PREFERENCE_CHANNELS.length),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
