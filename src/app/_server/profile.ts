import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/**
 * API Me (openapi.yaml): owner profile with language and time zone from settings, and the display name
 * (CR-012 FR-102; null when none is set, the app then shows the e-mail).
 */
export async function profile(user: SessionUser) {
  const c = container();
  const [settings, displayName] = await Promise.all([
    c.settings.get(user.accountId),
    c.auth.displayName(user.userId),
  ]);
  return {
    id: user.userId,
    email: user.email,
    role: 'owner' as const,
    uiLanguage: settings.uiLanguage,
    timeZone: settings.timeZone,
    displayName,
  };
}

/** API Session (openapi.yaml). */
export async function sessionBody(user: SessionUser) {
  return { user: await profile(user), idleTimeoutSeconds: container().env.SESSION_IDLE_MINUTES * 60 };
}
