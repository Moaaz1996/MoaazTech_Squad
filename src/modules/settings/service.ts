import { canUseChannels } from '@/lib/channel-links';
import type { Db } from '@/lib/db/types';
import { toNumber } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { UiTheme } from '@/lib/theme';

import * as repo from './repo';
import {
  PREFERENCE_CHANNELS,
  PREFERENCE_TYPES,
  type NotificationPreferences,
  type SettingsPatch,
} from './schemas';

/** API-009 Settings response (openapi.yaml). */
export interface Settings {
  uiLanguage: 'ar' | 'en';
  reportLanguage: 'ar' | 'en';
  answerLanguage: 'auto' | 'ar' | 'en';
  timeZone: string;
  dailyReport: { enabled: boolean; time: string; channels: ('in_app' | 'email' | 'telegram' | 'teams')[] };
  retentionDays: number;
  telegramExpertAccess: boolean;
  teamsExpertAccess: boolean;
  lightModel: { connectionId: string; modelId: string } | null;
  budget: {
    unit: 'usd' | 'tokens';
    amountMicrosUsd: number | null;
    tokens: number | null;
    hardStop: boolean;
  } | null;
  semanticKbSearch: boolean;
  uiTheme: UiTheme;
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
    teamsExpertAccess: row.teams_expert_access,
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
    uiTheme: row.ui_theme,
  };
}

function withoutPersonal(
  values: Partial<Record<repo.SettingsColumn, unknown>>,
): Partial<Record<repo.SettingsColumn, unknown>> {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([column]) => !(repo.PERSONAL_COLUMNS as readonly string[]).includes(column),
    ),
  );
}

export class SettingsService {
  constructor(
    private readonly deps: {
      db: Db;
      /** RULE-027 / EC-027: schedules keep their local times in the new zone (scheduler). */
      onTimeZoneChanged?: (accountId: string) => Promise<void>;
    },
  ) {}

  async get(accountId: string): Promise<Settings> {
    const row = await repo.getSettings(this.deps.db, accountId);
    if (!row) throw new AppError('NOT_FOUND');
    return toApi(row);
  }

  /**
   * API-010. Returns the new settings and the names of the changed fields (for the activity log).
   * A time-zone change recomputes the next runs of tracking tasks (RULE-027); the daily report and reminders
   * read the zone when they are due. A report-time change after today's report applies tomorrow (RULE-021,
   * the report job of a local date is created once).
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
    if (patch.teamsExpertAccess !== undefined) values.teams_expert_access = patch.teamsExpertAccess;
    if (patch.semanticKbSearch !== undefined) values.semantic_kb_search = patch.semanticKbSearch;
    if (patch.uiTheme !== undefined) values.ui_theme = patch.uiTheme;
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
    const zoneBefore = patch.timeZone !== undefined ? (await this.get(accountId)).timeZone : null;
    await db.transaction(async (tx) => {
      await repo.updatePersonalSettings(tx, accountId, values);
      if (await repo.ownsWritableAccount(tx, accountId)) await repo.updateSettings(tx, accountId, values);
      else await repo.updateSettings(tx, accountId, withoutPersonal(values));
      // RULE-038: the daily report channels are the daily_report notification preferences (one truth).
      if (patch.dailyReport !== undefined) {
        for (const channel of ['email', 'telegram', 'teams'] as const) {
          await repo.setPreference(
            tx,
            accountId,
            'daily_report',
            channel,
            patch.dailyReport.channels.includes(channel),
          );
        }
      }
    });
    if (zoneBefore !== null && zoneBefore !== patch.timeZone) await this.deps.onTimeZoneChanged?.(accountId);
    return { settings: await this.get(accountId), changed: Object.keys(patch).sort() };
  }

  /** API-011: every type × channel; in-app is always on (RULE-038). */
  async getPreferences(accountId: string): Promise<NotificationPreferences> {
    const rows = await repo.preferences(this.deps.db, accountId);
    const on = new Set(rows.filter((r) => r.enabled).map((r) => `${r.type}:${r.channel}`));
    return {
      items: PREFERENCE_TYPES.flatMap((type) =>
        PREFERENCE_CHANNELS.map((channel) => ({
          type,
          channel,
          enabled: channel === 'in_app' || on.has(`${type}:${channel}`),
        })),
      ),
    };
  }

  /**
   * API-012: replaces the channels per type. Turning in-app off is ignored (RULE-038); Telegram needs an active
   * link (422 CHANNEL_NOT_LINKED). Types or channels not listed are switched off. The daily report channels in
   * the settings follow (US-039 "daily report to Telegram and e-mail").
   */
  async replacePreferences(
    accountId: string,
    input: NotificationPreferences,
  ): Promise<NotificationPreferences> {
    const { db } = this.deps;
    const wanted = new Set(
      input.items.filter((i) => i.enabled && i.channel !== 'in_app').map((i) => `${i.type}:${i.channel}`),
    );
    if (
      !(await canUseChannels(
        db,
        accountId,
        [...wanted].map((k) => k.split(':')[1] as string),
      ))
    ) {
      throw new AppError('CHANNEL_NOT_LINKED');
    }
    await db.transaction(async (tx) => {
      for (const type of PREFERENCE_TYPES) {
        await repo.setPreference(tx, accountId, type, 'in_app', true);
        for (const channel of ['email', 'telegram', 'teams'] as const) {
          await repo.setPreference(tx, accountId, type, channel, wanted.has(`${type}:${channel}`));
        }
      }
      await repo.updateSettings(tx, accountId, {
        daily_report_channels: [
          'in_app',
          ...(['email', 'telegram', 'teams'] as const).filter((c) => wanted.has(`daily_report:${c}`)),
        ],
      });
    });
    return this.getPreferences(accountId);
  }
}
