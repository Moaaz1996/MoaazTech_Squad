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

/** Runs `work` once per due context, each in its own account context; one failure does not stop the others. */
export async function forEachContext(
  step: string,
  contexts: readonly DueContext[],
  work: (ctx: AccountContext) => Promise<unknown>,
): Promise<void> {
  for (const row of contexts) {
    const ctx: AccountContext = { accountId: row.account_id, userId: row.user_id, actor: 'job' };
    try {
      await withAccountContext(ctx, () => work(ctx));
    } catch (error) {
      logger.error({ event: 'jobs.system_step_failed', step, errorType: (error as Error).name });
    }
  }
}
