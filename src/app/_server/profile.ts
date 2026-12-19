import { withAccountContext } from '@/lib/db/context';
import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/**
 * API Me (openapi.yaml): owner profile with language and time zone from settings, the display name
 * (CR-012 FR-102; null when none is set, the app then shows the e-mail), the authenticator-app setting (CR-017
 * RULE-091), the forced password change (CR-017 RULE-096, amended by CR-018) and a pending password save (CR-018
 * RULE-099).
 */
export async function profile(user: SessionUser) {
  const c = container();
  const [settings, displayName, authenticatorAppEnabled, passwordSavePending] = await Promise.all([
    // C1: right after sign-in no request context exists yet; the answer is read in the session's account.
    withAccountContext({ accountId: user.accountId, userId: user.userId, actor: 'member' }, () =>
      c.settings.get(user.accountId),
    ),
    c.auth.displayName(user.userId),
    c.auth.authenticatorAppEnabled(user.userId),
    c.auth.passwordSavePending(user.userId),
  ]);
  return {
    id: user.userId,
    email: user.email,
    role: 'owner' as const,
    uiLanguage: settings.uiLanguage,
    timeZone: settings.timeZone,
    // CR-017 (RULE-091): the Settings switch and the code choice of the re-authentication forms read it; the
    // server decides in every case.
    authenticatorAppEnabled,
    // CR-017 (RULE-096, amended by CR-018): the session's password does not meet RULE-097; only the change is allowed.
    passwordChangeRequired: user.passwordChangeRequired === true,
    // CR-018 (RULE-099): a password save of this person is still being checked in the background.
    passwordSavePending,
    displayName,
  };
}

/** API Session (openapi.yaml). */
export async function sessionBody(user: SessionUser) {
  return { user: await profile(user), idleTimeoutSeconds: container().env.SESSION_IDLE_MINUTES * 60 };
}
