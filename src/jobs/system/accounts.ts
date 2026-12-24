import { one, sqlState, type Db, type SystemDb } from '@/lib/db/types';
import { AppError, databaseRefusal } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { seedAccountDefaults, type AuthProvider, type FinishSignUp } from '@/modules/auth';
import type { CreateAccountStep } from '@/modules/accounts';

/**
 * CR-020 C2: the named system steps that create accounts (ADR-022 §1, ADR-037 §5, ADR-039 §1, §3). They need the
 * system connection because the account does not exist yet, so there is no account context to run in. Each is one
 * transaction: a login never exists without an account and an account never without its owner (RULE-107).
 */
interface NewAccount {
  id?: string;
  uiLanguage: 'ar' | 'en';
  timeZone: string;
}

/**
 * A new personal account waits: state `read_only`, region `eu` (RULE-119, RULE-120, RULE-102). Teams are never created here:
 * their payment creates them (CR-021, RULE-138).
 */
async function insertAccount(tx: Db, userId: string, account: NewAccount, now: Date): Promise<string> {
  const { id } = one(
    await tx.query<{ id: string }>(
      `insert into public.account (id, type, region, state, state_changed_at, created_at)
       values (coalesce($1::uuid, gen_random_uuid()), 'individual', 'eu', 'read_only', $2, $2) returning id`,
      [account.id ?? null, now],
    ),
  );
  await tx.query(
    `insert into public.membership (account_id, user_id, role, account_type, joined_at)
     values ($1, $2, 'owner', 'individual', $3)`,
    [id, userId, now],
  );
  await seedAccountDefaults(tx, id, account.uiLanguage);
  await tx.query(`update public.owner_settings set time_zone = $2 where account_id = $1`, [
    id,
    account.timeZone,
  ]);
  return id;
}

async function loginEvent(
  tx: Db,
  event: 'signed_up' | 'account_created',
  args: { userId: string; accountId: string | null; ipHash: string; userAgent: string | null; now: Date },
): Promise<void> {
  await tx.query(
    `insert into identity.login_activity (user_id, event, account_id, ip_hash, user_agent, created_at)
     values ($1, $2, $3, $4, $5, $6)`,
    [args.userId, event, args.accountId, args.ipHash, args.userAgent, args.now],
  );
}

export interface FinishedSignUp {
  /** The new account, the organization of the invitation, or null when that invitation does not work any more. */
  accountId: string | null;
  /** Who is told that the invited person joined (RULE-108). */
  joined?: { accountId: string; invitedBy: string; email: string };
  /** The trial of the new personal account started by itself (RULE-120): its end, for the notice after the commit. */
  trialEndsAt?: Date;
}

/**
 * RULE-120 (CR-021, ADR-040 §7): the trial of a new person starts by itself while the switch is on. The database decides; when
 * it does not start, or fails, the account waits and the sign-up is finished all the same (EC-254, EC-255).
 */
async function startAutomaticTrial(tx: Db, accountId: string): Promise<Date | undefined> {
  const { outcome, trial_ends_at: endsAt } = one(
    await tx.query<{ outcome: string; trial_ends_at: Date | null }>(
      `select outcome, trial_ends_at from app.start_automatic_trial($1)`,
      [accountId],
    ),
  );
  if (outcome === 'started' && endsAt) return new Date(endsAt);
  const event = { event: 'auth.automatic_trial_not_started', outcome };
  if (outcome === 'switched_off') logger.info(event);
  else logger.warn(event);
  return undefined;
}

/**
 * API-131: profile, login, accepted terms and the first account; the unfinished sign-up is gone afterwards. CR-020 C2b
 * (RULE-108): from an invitation, the person joins the organization in the same transaction instead. If the invitation
 * ended meanwhile, or is for another address, the login is still created, without an account (TC-400).
 */
export async function finishSignUp(db: SystemDb, input: FinishSignUp): Promise<FinishedSignUp> {
  try {
    return await finishOnce(db, input, true);
  } catch (error) {
    if (!databaseRefusal(error)) throw error;
    return finishOnce(db, input, false);
  }
}

async function finishOnce(db: SystemDb, input: FinishSignUp, accept: boolean): Promise<FinishedSignUp> {
  return db.transaction(async (tx) => {
    const pending = one(
      await tx.query<{
        email_norm: string;
        invitation_token_hash: string | null;
        ui_language: 'ar' | 'en';
        time_zone: string;
        terms_version: string;
        terms_accepted_at: Date;
      }>(
        `delete from identity.signup_pending where id = $1 and auth_user_id = $2
         returning email_norm, invitation_token_hash, ui_language, time_zone, terms_version, terms_accepted_at`,
        [input.pendingId, input.userId],
      ),
    );
    await tx.query(`insert into public.app_user (id, email) values ($1, $2)`, [
      input.userId,
      pending.email_norm,
    ]);
    await tx.query(`insert into identity.login (user_id, email_norm, created_at) values ($1, $2, $3)`, [
      input.userId,
      pending.email_norm,
      input.now,
    ]);
    let accountId: string | null = null;
    let joined: FinishedSignUp['joined'];
    let trialEndsAt: Date | undefined;
    if (!pending.invitation_token_hash) {
      accountId = await insertAccount(
        tx,
        input.userId,
        { uiLanguage: pending.ui_language, timeZone: pending.time_zone },
        input.now,
      );
      trialEndsAt = await startAutomaticTrial(tx, accountId);
    } else if (accept) {
      const member = one(
        await tx.query<{ account_id: string; invited_by: string }>(
          `select account_id, invited_by from app.accept_invitation($1, $2, $3)`,
          [pending.invitation_token_hash, input.userId, input.now],
        ),
      );
      accountId = member.account_id;
      joined = { accountId, invitedBy: member.invited_by, email: pending.email_norm };
      await tx.query(
        `update public.member_settings set ui_language = $3, time_zone = $4 where account_id = $1 and user_id = $2`,
        [accountId, input.userId, pending.ui_language, pending.time_zone],
      );
    }
    await tx.query(`update identity.login set last_account_id = $2 where user_id = $1`, [
      input.userId,
      accountId,
    ]);
    await tx.query(
      `insert into identity.terms_acceptance (user_id, version, accepted_at) values ($1, $2, $3)`,
      [input.userId, pending.terms_version, pending.terms_accepted_at],
    );
    await loginEvent(tx, 'signed_up', { ...input.meta, userId: input.userId, accountId, now: input.now });
    return { accountId, joined, trialEndsAt };
  });
}

/**
 * API-136: the personal account of a login that has none; no trial (EC-252). The account id comes from the login and the Idempotency-Key, so a
 * repeated request finds the account it already made, whichever account the session points to by then.
 */
export const createAccountForLogin =
  (db: SystemDb): CreateAccountStep =>
  async (input) => {
    try {
      return await db.transaction(async (tx) => {
        const [existing] = await tx.query<{ mine: boolean }>(
          `select a.type = 'individual' and app.open_account_role(m.user_id, a.id) = 'owner' as mine
           from public.account a join public.membership m on m.account_id = a.id and m.user_id = $2
           where a.id = $1`,
          [input.accountId, input.userId],
        );
        if (existing) {
          if (!existing.mine) throw new AppError('IDEMPOTENCY_KEY_REUSED');
          return { accountId: input.accountId };
        }
        const [zone] = await tx.query<{ time_zone: string }>(
          `select time_zone from app.member_preferences($1, $2)`,
          [input.userId, input.fromAccountId],
        );
        const accountId = await insertAccount(
          tx,
          input.userId,
          {
            id: input.accountId,
            uiLanguage: input.uiLanguage,
            timeZone: zone?.time_zone ?? 'Asia/Riyadh',
          },
          input.now,
        );
        await loginEvent(tx, 'account_created', {
          ...input.meta,
          userId: input.userId,
          accountId,
          now: input.now,
        });
        return { accountId };
      });
    } catch (error) {
      if (sqlState(error) !== '23505') throw error;
      // Two equal requests at the same moment meet on the account id; a second individual account on the membership.
      const constraint = String(
        (error as { constraint_name?: unknown; constraint?: unknown }).constraint_name ??
          (error as { constraint?: unknown }).constraint ??
          '',
      );
      throw new AppError(constraint === 'account_pkey' ? 'CONFLICT' : 'INDIVIDUAL_ACCOUNT_EXISTS');
    }
  };

/** How many unfinished Supabase users one hourly run removes. */
const CLEAN_UP_BATCH = 100;

/**
 * RULE-101, W-C2b, EC-234: hourly. Unfinished sign-ups older than 24 hours are deleted with their Supabase user, and so
 * is a Supabase user without a login that a crash left behind. A sign-up that is still valid is never touched. The
 * provider's answer decides nothing else: a user it could not delete is tried again an hour later.
 */
export async function cleanUpSignUps(
  db: SystemDb,
  provider: Pick<AuthProvider, 'deleteUser'>,
  now: Date,
): Promise<number> {
  const before = new Date(now.getTime() - 24 * 3_600_000);
  await db.query(`delete from identity.signup_pending where expires_at <= $1`, [now]);
  const users = await db.query<{ user_id: string }>(
    `select user_id from app.unfinished_auth_users($1, $2, $3)`,
    [before, now, CLEAN_UP_BATCH],
  );
  let deleted = 0;
  for (const { user_id: userId } of users) {
    try {
      await provider.deleteUser(userId);
      deleted += 1;
    } catch (error) {
      logger.warn({ event: 'auth.sign_up_clean_up_failed', errorType: (error as Error).name });
      break; // the provider is down: the next run goes on
    }
  }
  if (deleted > 0) logger.info({ event: 'auth.sign_up_clean_up', deleted });
  return deleted;
}

/** CR-020 C3: ended staff sessions, sign-in steps and links after a day, the staff audit log after two years (RULE-117). */
export async function cleanUpStaffRecords(db: SystemDb): Promise<void> {
  await db.query(`select platform.clean_up_staff_records()`);
}
