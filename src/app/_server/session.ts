import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';

import { SESSION_COOKIE } from '@/lib/cookies';
import { registerContextHolder, setRequestAccountContext, type AccountContext } from '@/lib/db/context';
import { isAppError } from '@/lib/errors';
import { hostConfigFromEnv, isAdminHost } from '@/lib/host-guard';
import type { LoginUser, SessionUser } from '@/modules/auth';

import { container } from './container';
import { workspaceUser } from './workspace';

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
 * Null, too, for a login without an open account (CR-020 C2b, EC-185, TC-400): {@link loginUser} knows it.
 */
export const sessionUser = cache(async function sessionUser(): Promise<SessionUser | null> {
  const login = await loginUser();
  if (!login?.accountId || !login.role) return null;
  const user = container().auth.withAccount(login);
  setRequestAccountContext({ userId: user.userId, accountId: user.accountId, actor: 'member' });
  return user;
});

/** CR-028 (ADR-045 §2): on the admin host only the staff session counts. */
const inPortal = cache(async () => isAdminHost(hostConfigFromEnv(), (await headers()).get('host')));

/** The signed-in person, with or without an open account. */
export const loginUser = cache(async function loginUser(): Promise<LoginUser | null> {
  if (await inPortal()) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    return await container().auth.authenticateLogin(token);
  } catch (error) {
    if (isAppError(error) && (error.code === 'UNAUTHENTICATED' || error.code === 'SESSION_IDLE_TIMEOUT'))
      return null;
    throw error;
  }
});

/**
 * Session for pages that show the owner's data. CR-017 RULE-096: a session opened with a password shorter than
 * 8 characters is sent to the change-password screen; nothing else renders for it (the API refuses it too, with
 * `403 PASSWORD_CHANGE_REQUIRED`). CR-020 C2b (EC-185, TC-400): a person without an open account is sent to the page
 * with their accounts and invitations. Framework glue, exercised by the e2e suite. CR-028: in the portal it is the person of
 * the platform owner's workspace, so that its pages are the pages of the user app.
 */
export async function currentUser(): Promise<SessionUser | null> {
  if (await inPortal()) return workspaceUser();
  const login = await loginUser();
  if (login?.passwordChangeRequired) redirect(`/${await getLocale()}/change-password`);
  // RULE-121, RULE-122: a login or an account that is being deleted shows only when, and "Restore".
  if (login?.loginDeleteAfter || login?.accountDeleteAfter) redirect(`/${await getLocale()}/deletion`);
  if (login && !login.accountId) redirect(`/${await getLocale()}/choose-account`);
  return sessionUser();
}

/**
 * CR-020 C2b (RULE-107): pages of the owner and the admins. A member who opens the address goes to the start page; the
 * menus do not show these pages to a member.
 */
export async function currentAdmin(): Promise<SessionUser | null> {
  const user = await currentUser();
  if (user?.role === 'member') redirect(`/${await getLocale()}`);
  return user;
}

/** CR-024 (RULE-148): pages of the Coordinator. In an account that did not choose it they go to the start page. */
export async function coordinatorUser(): Promise<SessionUser | null> {
  const user = await currentUser();
  if (user && !(await container().agents.hasCoordinator(user.accountId))) redirect(`/${await getLocale()}`);
  return user;
}
