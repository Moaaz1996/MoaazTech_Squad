import type { Db } from '@/lib/db/types';
import type { UiTheme } from '@/lib/theme';

export interface SettingsRow {
  ui_language: 'ar' | 'en';
  report_language: 'ar' | 'en';
  answer_language: 'auto' | 'ar' | 'en';
  time_zone: string;
  daily_report_time: string;
  daily_report_enabled: boolean;
  daily_report_channels: ('in_app' | 'email' | 'telegram')[];
  retention_days: number;
  telegram_expert_access: boolean;
  light_model_connection_id: string | null;
  light_model_id: string | null;
  budget_unit: 'usd' | 'tokens' | null;
  budget_amount: unknown;
  budget_hard_stop: boolean;
  semantic_kb_search: boolean;
  /** CR-011 FR-100. */
  ui_theme: UiTheme;
}

/** Language, time zone and theme are the member's own (CR-020 C2b); without an own value the account's. */
const COLUMNS = `coalesce(p.ui_language, s.ui_language) as ui_language, coalesce(p.time_zone, s.time_zone) as time_zone,
  coalesce(p.ui_theme, s.ui_theme) as ui_theme, report_language, answer_language, to_char(daily_report_time, 'HH24:MI') as daily_report_time,
  daily_report_enabled, daily_report_channels, retention_days, telegram_expert_access, light_model_connection_id,
  light_model_id, budget_unit, budget_amount, budget_hard_stop, semantic_kb_search`;

export async function getSettings(db: Db, accountId: string): Promise<SettingsRow | undefined> {
  const [row] = await db.query<SettingsRow>(
    `select ${COLUMNS} from public.owner_settings s
     left join public.member_settings p on p.account_id = s.account_id and p.user_id = (select app.current_user_id())
     where s.account_id = $1`,
    [accountId],
  );
  return row;
}

/** Allowed columns for updates; values are always bound parameters. */
export type SettingsColumn =
  | 'ui_language'
  | 'report_language'
  | 'answer_language'
  | 'time_zone'
  | 'daily_report_time'
  | 'daily_report_enabled'
  | 'daily_report_channels'
  | 'retention_days'
  | 'telegram_expert_access'
  | 'light_model_connection_id'
  | 'light_model_id'
  | 'budget_unit'
  | 'budget_amount'
  | 'budget_hard_stop'
  | 'semantic_kb_search'
  | 'ui_theme';

const ALLOWED = new Set<SettingsColumn>([
  'ui_language',
  'report_language',
  'answer_language',
  'time_zone',
  'daily_report_time',
  'daily_report_enabled',
  'daily_report_channels',
  'retention_days',
  'telegram_expert_access',
  'light_model_connection_id',
  'light_model_id',
  'budget_unit',
  'budget_amount',
  'budget_hard_stop',
  'semantic_kb_search',
  'ui_theme',
]);

export async function updateSettings(
  db: Db,
  accountId: string,
  values: Partial<Record<SettingsColumn, unknown>>,
) {
  const entries = Object.entries(values).filter(([column]) => ALLOWED.has(column as SettingsColumn));
  if (entries.length === 0) return;
  const assignments = entries.map(([column], i) => `${column} = $${i + 2}`).join(', ');
  await db.query(`update public.owner_settings set ${assignments} where account_id = $1`, [
    accountId,
    ...entries.map(([, value]) => value),
  ]);
}

/** The columns each member keeps for himself (`member_settings`), writable in every account state. */
export const PERSONAL_COLUMNS = ['ui_language', 'time_zone', 'ui_theme'] as const satisfies SettingsColumn[];

export async function updatePersonalSettings(
  db: Db,
  accountId: string,
  values: Partial<Record<SettingsColumn, unknown>>,
): Promise<void> {
  const given = PERSONAL_COLUMNS.map((column) => values[column] ?? null);
  if (given.every((value) => value === null)) return;
  await db.query(
    `insert into public.member_settings as p (account_id, user_id, ui_language, time_zone, ui_theme)
     values ($1, app.current_user_id(), $2, $3, $4)
     on conflict (account_id, user_id) do update set
       ui_language = coalesce(excluded.ui_language, p.ui_language),
       time_zone = coalesce(excluded.time_zone, p.time_zone),
       ui_theme = coalesce(excluded.ui_theme, p.ui_theme)`,
    [accountId, ...given],
  );
}

/** The account's own values follow its owner (monthly budget, nightly work, what a new member starts with). */
export async function ownsWritableAccount(db: Db, accountId: string): Promise<boolean> {
  const [row] = await db.query<{ yes: boolean }>(
    `select app.current_member_role() = 'owner' and app.account_writable($1) as yes`,
    [accountId],
  );
  return row?.yes === true;
}

export async function chatConnectionExists(
  db: Db,
  accountId: string,
  connectionId: string,
): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.ai_connection where id = $1 and account_id = $2 and purpose = 'chat'`,
    [connectionId, accountId],
  );
  return rows.length > 0;
}

// --- Notification preferences (API-011/012, RULE-038) -------------------------------------------------

export async function preferences(
  db: Db,
  accountId: string,
): Promise<{ type: string; channel: string; enabled: boolean }[]> {
  return db.query(`select type, channel, enabled from public.notification_preference where account_id = $1`, [
    accountId,
  ]);
}

export async function setPreference(
  db: Db,
  accountId: string,
  type: string,
  channel: string,
  enabled: boolean,
): Promise<void> {
  await db.query(
    `insert into public.notification_preference (account_id, type, channel, enabled) values ($1, $2, $3, $4)
     on conflict (account_id, type, channel) do update set enabled = excluded.enabled, updated_at = now()`,
    [accountId, type, channel, enabled],
  );
}

export async function telegramLinked(db: Db, accountId: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.channel_link where account_id = $1 and channel = 'telegram' and status = 'active'`,
    [accountId],
  );
  return rows.length > 0;
}
