import { one, type Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { AgentService } from '@/modules/agents';

import type { AuthAdmin } from './auth-provider';
import { passwordRuleReasons, type LeakedPasswordCheck, type PasswordRuleReason } from './password-policy';
import { countOwners } from './repo';

/** Notification types that are always delivered in-app (RULE-038; data-model.md §8 seed defaults). */
export const NOTIFICATION_TYPES = ['reminder', 'daily_report', 'scheduled_report', 'system_alert'] as const;

export interface CreateOwnerInput {
  email: string;
  password: string;
  accountName: string;
  uiLanguage: 'ar' | 'en';
}

/**
 * CR-018 RULE-097 / RULE-098 (EC-163): `owner:create` applies the same rule definition as the app, including the
 * typed-twice check. Returns every failed rule (empty when the password may be used). Nothing is trimmed.
 */
export function ownerPasswordProblems(password: string, confirm: string): PasswordRuleReason[] {
  return passwordRuleReasons(password, confirm);
}

/**
 * One-time owner creation (ADR-004: no sign-up page; used by scripts/create-owner.ts). Creates the identity
 * in Supabase Auth, then the account, the owner user, default settings (Asia/Riyadh, 21:00 report, 365-day
 * retention, Telegram expert access off), default notification preferences (in-app on for every type) and the
 * 8 built-in agents with their instruction version 1 (FR-001, US-007).
 * Refuses when an owner already exists (single owner in v1, RULE-065).
 */
export async function createOwner(
  /** CR-020 C1: a system connection (`msq_system` or the migration role); the owner bootstrap is a named system step. */
  db: Db,
  admin: AuthAdmin,
  input: CreateOwnerInput,
  options: { leakedPasswords?: LeakedPasswordCheck } = {},
): Promise<{ accountId: string; userId: string }> {
  if ((await countOwners(db)) > 0) throw new AppError('CONFLICT', { detail: 'An owner already exists.' });
  // CR-018 EC-163: the same rules as every password screen, also when called without the script's own check.
  const reasons = passwordRuleReasons(input.password);
  if (reasons.length > 0) throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons } });
  // SEC-039 (CR-018 B3b security review): RULE-097 also says "not a known leaked password"; unreachable list →
  // accepted with a log line (Q-17 fail-open), as on every other password screen.
  if (options.leakedPasswords) {
    const leaked = await options.leakedPasswords.check(input.password);
    if (leaked === 'leaked')
      throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons: ['found_in_breach'] } });
    if (leaked === 'unavailable') logger.warn({ event: 'auth.leaked_password_check_unavailable' });
  }
  const { userId } = await admin.createUser(input.email.trim(), input.password);
  return db.transaction(async (tx) => {
    // CR-020 C1 (ADR-036 M2, M4): the owner's account is an active individual account in the EU, with his
    // membership as owner and his customer login in `identity.login`.
    const accountId = one(
      await tx.query<{ id: string }>(
        `insert into public.account (name, type, region, state, activated_at, state_changed_at)
         values ($1, 'individual', 'eu', 'active', now(), now()) returning id`,
        [input.accountName],
      ),
    ).id;
    await tx.query(`insert into public.app_user (id, email) values ($1, $2)`, [userId, input.email.trim()]);
    await tx.query(
      `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, 'owner', 'individual')`,
      [accountId, userId],
    );
    await tx.query(
      `insert into identity.login (user_id, email_norm, last_account_id) values ($1, lower(btrim($2)), $3)`,
      [userId, input.email, accountId],
    );
    // ADR-036, RULE-132: the platform's own account has the internal plan, which does not end.
    await tx.query(
      `insert into public.account_subscription (account_id, plan_id, status, starts_at, reason)
       select $1, p.id, 'active', now(), 'Owner bootstrap' from platform.plan p where p.code = 'internal'`,
      [accountId],
    );
    await seedAccountDefaults(tx, accountId, input.uiLanguage);
    return { accountId, userId };
  });
}

/**
 * What a new owner starts with: default settings in their language, in-app notifications for every type and the
 * 8 built-in agents. Also used after "delete everything" (RULE-062), so the empty account works as a new one.
 */
export async function seedAccountDefaults(tx: Db, accountId: string, uiLanguage: 'ar' | 'en'): Promise<void> {
  await seedPreferenceDefaults(tx, accountId, uiLanguage);
  await AgentService.seedBuiltins(tx, accountId);
}

/**
 * Default settings in the given language (report language the same) and in-app notifications for every type.
 * CR-017 RULE-093: re-created after "Delete everything" removed the Preferences category (the current UI language
 * kept); the caller has deleted the old rows in the same transaction.
 */
export async function seedPreferenceDefaults(
  tx: Db,
  accountId: string,
  uiLanguage: 'ar' | 'en',
): Promise<void> {
  await tx.query(
    `insert into public.owner_settings (account_id, ui_language, report_language) values ($1, $2, $2)`,
    [accountId, uiLanguage],
  );
  for (const type of NOTIFICATION_TYPES) {
    await tx.query(
      `insert into public.notification_preference (account_id, type, channel, enabled) values ($1, $2, 'in_app', true)`,
      [accountId, type],
    );
  }
}
