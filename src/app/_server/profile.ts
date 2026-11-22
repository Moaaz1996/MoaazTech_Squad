import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/** API Me (openapi.yaml): owner profile with language and time zone from settings. */
export async function profile(user: SessionUser) {
  const settings = await container().settings.get(user.accountId);
  return {
    id: user.userId,
    email: user.email,
    role: 'owner' as const,
    uiLanguage: settings.uiLanguage,
    timeZone: settings.timeZone,
  };
}

/** API Session (openapi.yaml). */
export async function sessionBody(user: SessionUser) {
  return { user: await profile(user), idleTimeoutSeconds: container().env.SESSION_IDLE_MINUTES * 60 };
}
