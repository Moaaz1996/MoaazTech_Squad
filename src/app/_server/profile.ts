import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/**
 * API Me (openapi.yaml): owner profile with language and time zone from settings, the display name
 * (CR-012 FR-102; null when none is set, the app then shows the e-mail), the authenticator-app setting (CR-017
 * RULE-091) and the forced password change (CR-017 RULE-096).
 */
export async function profile(user: SessionUser) {
  const c = container();
  const [settings, displayName, authenticatorAppEnabled] = await Promise.all([
    c.settings.get(user.accountId),
    c.auth.displayName(user.userId),
    c.auth.authenticatorAppEnabled(user.userId),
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
    // CR-017 (RULE-096): the session was opened with a password under 8 characters; only the change is allowed.
    passwordChangeRequired: user.passwordChangeRequired === true,
    displayName,
  };
}

/** API Session (openapi.yaml). */
export async function sessionBody(user: SessionUser) {
  return { user: await profile(user), idleTimeoutSeconds: container().env.SESSION_IDLE_MINUTES * 60 };
}
