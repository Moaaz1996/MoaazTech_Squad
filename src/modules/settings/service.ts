import type { Db } from '@/lib/db/types';
import { toNumber } from '@/lib/db/types';
import { AppError } from '@/lib/errors';

import * as repo from './repo';
import type { SettingsPatch } from './schemas';

/** API-009 Settings response (openapi.yaml). */
export interface Settings {
  uiLanguage: 'ar' | 'en';
  reportLanguage: 'ar' | 'en';
  answerLanguage: 'auto' | 'ar' | 'en';
  timeZone: string;
  dailyReport: { enabled: boolean; time: string; channels: ('in_app' | 'email' | 'telegram')[] };
  retentionDays: number;
  telegramExpertAccess: boolean;
  lightModel: { connectionId: string; modelId: string } | null;
  budget: {
    unit: 'usd' | 'tokens';
    amountMicrosUsd: number | null;
    tokens: number | null;
    hardStop: boolean;
  } | null;
  semanticKbSearch: boolean;
}

export function toApi(row: repo.SettingsRow): Settings {
  const amount =
    row.budget_amount === null || row.budget_amount === undefined ? null : toNumber(row.budget_amount);
  return {
    uiLanguage: row.ui_language,
    reportLanguage: row.report_language,
    answerLanguage: row.answer_language,
    timeZone: row.time_zone,
    dailyReport: {
      enabled: row.daily_report_enabled,
      time: row.daily_report_time,
      channels: row.daily_report_channels,
    },
    retentionDays: row.retention_days,
    telegramExpertAccess: row.telegram_expert_access,
    lightModel:
      row.light_model_connection_id && row.light_model_id
        ? { connectionId: row.light_model_connection_id, modelId: row.light_model_id }
        : null,
    budget: row.budget_unit
      ? {
          unit: row.budget_unit,
          amountMicrosUsd: row.budget_unit === 'usd' ? amount : null,
          tokens: row.budget_unit === 'tokens' ? amount : null,
          hardStop: row.budget_hard_stop,
        }
      : null,
    semanticKbSearch: row.semantic_kb_search,
  };
}

export class SettingsService {
  constructor(private readonly deps: { db: Db }) {}

  async get(accountId: string): Promise<Settings> {
    const row = await repo.getSettings(this.deps.db, accountId);
    if (!row) throw new AppError('NOT_FOUND');
    return toApi(row);
  }

  /**
   * API-010. Returns the new settings and the names of the changed fields (for the activity log).
   * Hooks for later slices: a time-zone change will recompute schedules (RULE-027, slice 7) and a report-time
   * change applies from the next day (RULE-021, slice 7).
   */
  async update(accountId: string, patch: SettingsPatch): Promise<{ settings: Settings; changed: string[] }> {
    const { db } = this.deps;
    const values: Partial<Record<repo.SettingsColumn, unknown>> = {};
    if (patch.uiLanguage !== undefined) values.ui_language = patch.uiLanguage;
    if (patch.reportLanguage !== undefined) values.report_language = patch.reportLanguage;
    if (patch.answerLanguage !== undefined) values.answer_language = patch.answerLanguage;
    if (patch.timeZone !== undefined) values.time_zone = patch.timeZone;
    if (patch.dailyReport !== undefined) {
      values.daily_report_enabled = patch.dailyReport.enabled;
      values.daily_report_time = patch.dailyReport.time;
      values.daily_report_channels = [...new Set(patch.dailyReport.channels)];
    }
    if (patch.retentionDays !== undefined) values.retention_days = patch.retentionDays;
    if (patch.telegramExpertAccess !== undefined) values.telegram_expert_access = patch.telegramExpertAccess;
    if (patch.semanticKbSearch !== undefined) values.semantic_kb_search = patch.semanticKbSearch;
    if (patch.lightModel !== undefined) {
      if (
        patch.lightModel &&
        !(await repo.chatConnectionExists(db, accountId, patch.lightModel.connectionId))
      ) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: [{ field: 'lightModel.connectionId', message: 'Unknown chat connection.' }],
        });
      }
      values.light_model_connection_id = patch.lightModel?.connectionId ?? null;
      values.light_model_id = patch.lightModel?.modelId ?? null;
    }
    if (patch.budget !== undefined) {
      values.budget_unit = patch.budget?.unit ?? null;
      values.budget_amount = patch.budget
        ? patch.budget.unit === 'usd'
          ? patch.budget.amountMicrosUsd
          : patch.budget.tokens
        : null;
      values.budget_hard_stop = patch.budget?.hardStop ?? false;
    }
    await repo.updateSettings(db, accountId, values);
    return { settings: await this.get(accountId), changed: Object.keys(patch).sort() };
  }
}
