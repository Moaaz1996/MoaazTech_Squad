import { getRequestConfig } from 'next-intl/server';

import { resolveRequestConfig } from '@/lib/i18n/request-config';

import { container } from './container';
import { currentUser } from './session';

/** next-intl request configuration: locale, messages and the signed-in owner's time zone (TD-008). */
export default getRequestConfig(({ requestLocale }) =>
  resolveRequestConfig(requestLocale, async () => {
    const user = await currentUser();
    return user ? (await container().settings.get(user.accountId)).timeZone : undefined;
  }),
);
