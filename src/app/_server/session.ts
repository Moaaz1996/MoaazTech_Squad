import { cookies } from 'next/headers';
import { cache } from 'react';

import { SESSION_COOKIE } from '@/lib/cookies';
import { isAppError } from '@/lib/errors';
import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/**
 * Session for Server Components (pages and layouts). Same rules as the API (RULE-065 idle timeout);
 * returns null when signed out or expired. Framework glue, exercised by the e2e suite. Read once per request
 * (React `cache`): the root layout (theme, CR-011) and the page both ask.
 */
export const currentUser = cache(async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    return await container().auth.authenticate(token);
  } catch (error) {
    if (isAppError(error) && (error.code === 'UNAUTHENTICATED' || error.code === 'SESSION_IDLE_TIMEOUT'))
      return null;
    throw error;
  }
});
