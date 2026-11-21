import createMiddleware from 'next-intl/middleware';

import { routing } from './lib/i18n/routing';

/** Locale detection and /ar · /en prefixes for pages. API routes and static files are not matched. */
export default createMiddleware(routing);

export const config = {
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
