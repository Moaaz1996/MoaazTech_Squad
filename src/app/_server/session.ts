import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';

import { SESSION_COOKIE } from '@/lib/cookies';
import { registerContextHolder, setRequestAccountContext, type AccountContext } from '@/lib/db/context';
import { isAppError } from '@/lib/errors';
import type { SessionUser } from '@/modules/auth';

import { container } from './container';

/**
 * CR-020 C1 (ADR-022 §2): Server Components have no `withApi` scope, so the account context of a page request is
 * kept in one object per request (React `cache`). Outside a render the cache gives a fresh, empty object: no
 * context, so a tenant query fails closed (`TENANT_CONTEXT_MISSING`).
 */
const pageContext = cache((): { ctx?: AccountContext } => ({}));
registerContextHolder({
  get: () => pageContext().ctx,
  set: (ctx) => {
    pageContext().ctx = ctx;
  },
});

/**
 * Any live session for Server Components, including one marked "password change required" (CR-017 RULE-096).
 * Same rules as the API (RULE-065 idle timeout); null when signed out or expired. Read once per request (React
 * `cache`): the root layout (theme, CR-011), the i18n request config and the page all ask. Only the forced-change
 * screen, the sign-in page, the theme and the i18n config use it directly; pages with data use {@link currentUser}.
 */
export const sessionUser = cache(async function sessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const user = await container().auth.authenticate(token);
    setRequestAccountContext({ userId: user.userId, accountId: user.accountId, actor: 'member' });
    return user;
  } catch (error) {
    if (
      isAppError(error) &&
      (error.code === 'UNAUTHENTICATED' ||
        error.code === 'SESSION_IDLE_TIMEOUT' ||
        error.code === 'MEMBERSHIP_ENDED')
    )
      return null;
    throw error;
  }
});

/**
 * Session for pages that show the owner's data. CR-017 RULE-096: a session opened with a password shorter than
 * 8 characters is sent to the change-password screen; nothing else renders for it (the API refuses it too, with
 * `403 PASSWORD_CHANGE_REQUIRED`). Framework glue, exercised by the e2e suite.
 */
export async function currentUser(): Promise<SessionUser | null> {
  const user = await sessionUser();
  if (user?.passwordChangeRequired) redirect(`/${await getLocale()}/change-password`);
  return user;
}
