import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/**
 * API Me (openapi.yaml): owner profile with language and time zone from settings, the display name
 * (CR-012 FR-102; null when none is set, the app then shows the e-mail) and the second-factor setting (CR-016).
 */
export async function profile(user: SessionUser) {
  const c = container();
  const [settings, displayName, secondFactorEnabled] = await Promise.all([
    c.settings.get(user.accountId),
    c.auth.displayName(user.userId),
    c.auth.secondFactorEnabled(user.userId),
  ]);
  return {
    id: user.userId,
    email: user.email,
    role: 'owner' as const,
    uiLanguage: settings.uiLanguage,
    timeZone: settings.timeZone,
    // CR-016 (RULE-088): the Settings switch and the re-authentication forms read it; the server decides.
    secondFactorEnabled,
    displayName,
  };
}

/** API Session (openapi.yaml). */
export async function sessionBody(user: SessionUser) {
  return { user: await profile(user), idleTimeoutSeconds: container().env.SESSION_IDLE_MINUTES * 60 };
}
