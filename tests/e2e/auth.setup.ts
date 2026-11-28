import { test as setup } from '@playwright/test';

import { signedInContext } from './support/helpers';

/**
 * TD-015: one Playwright setup project signs the owner in once, after the sign-in specs (01–04, which enrol TOTP
 * and test sign-in themselves), and saves the session for the specs that follow. Specs still share this one
 * session: the sign-in endpoint allows 10 attempts per minute per IP (API-002), and a session lasts at most
 * 12 hours (RULE-065), far longer than a run. `signedInContext` signs in again if the saved session has ended.
 */
setup('owner session for the signed-in specs', async ({ browser }) => {
  const context = await signedInContext(browser);
  await context.close();
});
