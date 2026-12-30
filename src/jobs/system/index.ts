import { withAccountContext, type AccountContext } from '@/lib/db/context';
import { getSystemDb } from '@/lib/db/system';
import type { SystemDb } from '@/lib/db/types';
import { logger } from '@/lib/logger';

/**
 * CR-020 C1 (ADR-022 §1): the named platform steps that use the system connection (`msq_system`, BYPASSRLS).
 * This folder is the only place allowed to import `@/lib/db/system` (ESLint allow-list). Each step only finds
 * which accounts have due work; the work itself runs on the tenant connection in that account's context, where
 * Row Level Security shows nothing of any other account.
 */
export { getSystemDb };
export * as jobRepo from './job-repo';
export { claimDailySummary, dailySummaryFacts, endDailySummary } from './daily-summary';
export { cleanUpAppLinks, deletionReminders, deletionReminderSent, purgeDeleted } from './deletion';
export { cleanUpSignUps, cleanUpStaffRecords, createAccountForLogin, finishSignUp } from './accounts';

/** A due account and the member its work runs as. */
export interface DueContext {
  account_id: string;
  user_id: string;
}

/** Accounts whose daily report is switched on; none while an account waits for activation or its plan has ended (the report runs as the account owner, ADR-022 §3). */
export function dailyReportAccounts(db: SystemDb): Promise<DueContext[]> {
  return db.query<DueContext>(
    `select s.account_id, app.account_owner(s.account_id) as user_id
     from public.owner_settings s join public.account a on a.id = s.account_id and a.status = 'active' and app.account_writable(a.id)
     where s.daily_report_enabled and app.account_owner(s.account_id) is not null`,
  );
}

/** Members of an active account with a live plan who have a tracking task that is due (each task runs as its owner). */
export function dueTaskOwners(db: SystemDb, now: Date): Promise<DueContext[]> {
  return db.query<DueContext>(
    `select distinct t.account_id, t.owner_user_id as user_id
     from public.scheduled_task t join public.account a on a.id = t.account_id and a.status = 'active' and app.account_writable(a.id)
     where t.status = 'active' and t.next_run_at <= $1 and app.can_open_account(t.owner_user_id, t.account_id)`,
    [now],
  );
}

/** RULE-125 (ADR-033 §3): puts new errors into their groups for the Logs page; at most this many in one tick. */
const ERRORS_PER_TICK = 5000;
export async function groupErrors(db: SystemDb, now: Date): Promise<void> {
  await db.query(`select platform.group_errors($1, $2)`, [now, ERRORS_PER_TICK]);
}

/** RULE-125: single errors go 7 days after they were grouped, groups after 90 days. */
export async function cleanUpErrorLog(db: SystemDb, now: Date): Promise<void> {
  await db.query(`select platform.clean_up_error_log($1)`, [now]);
}

export type TrialStage = 'three_days' | 'one_day' | 'ended';

/**
 * RULE-132: the account owners who are due a word about their trial: 3 days before it ends, 1 day before, and when it has
 * ended. A mark that lies before the start of a short trial is left out, and so is everything that is more than 3 days late.
 * An account that staff made read-only or deactivated hears nothing. Only the latest stage is returned.
 */
export function trialReminders(
  db: SystemDb,
  now: Date,
): Promise<(DueContext & { stage: TrialStage; ends_at: Date })[]> {
  return db.query<DueContext & { stage: TrialStage; ends_at: Date }>(
    `select t.account_id, t.user_id, t.stage, t.ends_at
     from (
       select s.account_id, app.account_owner(s.account_id) as user_id, s.starts_at, s.ends_at,
              case when s.ends_at <= $1::timestamptz then 'ended'
                   when s.ends_at <= $1::timestamptz + interval '1 day' then 'one_day'
                   else 'three_days' end as stage
       from public.account_subscription s
       join app.customer_account a on a.id = s.account_id and a.status = 'active' and a.state = 'active'
       where s.status = 'trial'
         and s.ends_at > $1::timestamptz - interval '3 days' and s.ends_at <= $1::timestamptz + interval '3 days'
     ) t
     where t.user_id is not null
       and t.starts_at < t.ends_at - case t.stage when 'three_days' then interval '3 days'
                                                  when 'one_day' then interval '1 day'
                                                  else interval '0' end
     order by t.ends_at`,
    [now],
  );
}

/** RULE-157, EC-310: teams whose parts became equal again and whose owner was not told yet. */
export async function partResets(db: SystemDb): Promise<(DueContext & { reset_at: Date })[]> {
  // A total also gets smaller without any change by a person: an add-on ends (RULE-135).
  await db.query(`select app.fit_parts_after_addons()`);
  return db.query<DueContext & { reset_at: Date }>(
    `select a.id as account_id, app.account_owner(a.id) as user_id, a.parts_reset_at as reset_at
     from app.customer_account a
     where a.parts_reset_at is not null and a.status = 'active' and app.account_owner(a.id) is not null`,
  );
}

/** Not when it happened again in the meantime: then there is one more word to say. */
export async function partResetTold(db: SystemDb, accountId: string, resetAt: Date): Promise<void> {
  await db.query(
    `update public.account set parts_reset_at = null
     where id = $1 and date_trunc('milliseconds', parts_reset_at) = date_trunc('milliseconds', $2::timestamptz)`,
    [accountId, resetAt],
  );
}

/** Runs `work` once per due context, each in its own account context; one failure does not stop the others. */
export async function forEachContext<Due extends DueContext>(
  step: string,
  contexts: readonly Due[],
  work: (ctx: AccountContext, due: Due) => Promise<unknown>,
): Promise<void> {
  for (const row of contexts) {
    const ctx: AccountContext = { accountId: row.account_id, userId: row.user_id, actor: 'job' };
    try {
      await withAccountContext(ctx, () => work(ctx, row));
    } catch (error) {
      logger.error({ event: 'jobs.system_step_failed', step, errorType: (error as Error).name });
    }
  }
}
