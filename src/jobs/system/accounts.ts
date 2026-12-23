import { one, sqlState, type Db, type SystemDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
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
  type: 'individual' | 'organization';
  organizationName: string | null;
  uiLanguage: 'ar' | 'en';
  timeZone: string;
}

/** A new account waits for activation: state `read_only`, region `eu` (RULE-119, RULE-120, RULE-102). */
async function insertAccount(tx: Db, userId: string, account: NewAccount, now: Date): Promise<string> {
  const { id } = one(
    await tx.query<{ id: string }>(
      `insert into public.account (id, name, type, region, state, state_changed_at, created_at)
       values (coalesce($1::uuid, gen_random_uuid()), $2, $3, 'eu', 'read_only', $4, $4) returning id`,
      [account.id ?? null, account.organizationName, account.type, now],
    ),
  );
  await tx.query(
    `insert into public.membership (account_id, user_id, role, account_type, joined_at)
     values ($1, $2, 'owner', $3, $4)`,
    [id, userId, account.type, now],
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
  args: { userId: string; accountId: string; ipHash: string; userAgent: string | null; now: Date },
): Promise<void> {
  await tx.query(
    `insert into identity.login_activity (user_id, event, account_id, ip_hash, user_agent, created_at)
     values ($1, $2, $3, $4, $5, $6)`,
    [args.userId, event, args.accountId, args.ipHash, args.userAgent, args.now],
  );
}

/** API-131: profile, login, accepted terms and the first account; the unfinished sign-up is gone afterwards. */
export async function finishSignUp(db: SystemDb, input: FinishSignUp): Promise<{ accountId: string }> {
  return db.transaction(async (tx) => {
    const pending = one(
      await tx.query<{
        email_norm: string;
        account_type: 'individual' | 'organization';
        organization_name: string | null;
        ui_language: 'ar' | 'en';
        time_zone: string;
        terms_version: string;
        terms_accepted_at: Date;
      }>(
        `delete from identity.signup_pending where id = $1 and auth_user_id = $2
         returning email_norm, account_type, organization_name, ui_language, time_zone, terms_version,
                   terms_accepted_at`,
        [input.pendingId, input.userId],
      ),
    );
    await tx.query(`insert into public.app_user (id, email) values ($1, $2)`, [
      input.userId,
      pending.email_norm,
    ]);
    const accountId = await insertAccount(
      tx,
      input.userId,
      {
        type: pending.account_type,
        organizationName: pending.organization_name,
        uiLanguage: pending.ui_language,
        timeZone: pending.time_zone,
      },
      input.now,
    );
    await tx.query(
      `insert into identity.login (user_id, email_norm, last_account_id, created_at) values ($1, $2, $3, $4)`,
      [input.userId, pending.email_norm, accountId, input.now],
    );
    await tx.query(
      `insert into identity.terms_acceptance (user_id, version, accepted_at) values ($1, $2, $3)`,
      [input.userId, pending.terms_version, pending.terms_accepted_at],
    );
    await loginEvent(tx, 'signed_up', { ...input.meta, userId: input.userId, accountId, now: input.now });
    return { accountId };
  });
}

/**
 * API-136: another account for an existing login. The account id comes from the login and the Idempotency-Key, so a
 * repeated request finds the account it already made, whichever account the session points to by then.
 */
export const createAccountForLogin =
  (db: SystemDb): CreateAccountStep =>
  async (input) => {
    try {
      return await db.transaction(async (tx) => {
        const [existing] = await tx.query<{ type: string; name: string | null; mine: boolean }>(
          `select a.type, a.name, app.open_account_role(m.user_id, a.id) = 'owner' as mine
           from public.account a join public.membership m on m.account_id = a.id and m.user_id = $2
           where a.id = $1`,
          [input.accountId, input.userId],
        );
        if (existing) {
          const same = existing.type === input.type && (existing.name ?? null) === input.organizationName;
          if (!same || !existing.mine) throw new AppError('IDEMPOTENCY_KEY_REUSED');
          return { accountId: input.accountId };
        }
        const [zone] = await tx.query<{ time_zone: string }>(
          `select time_zone from public.owner_settings where account_id = $1`,
          [input.fromAccountId],
        );
        const accountId = await insertAccount(
          tx,
          input.userId,
          {
            id: input.accountId,
            type: input.type,
            organizationName: input.organizationName,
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
