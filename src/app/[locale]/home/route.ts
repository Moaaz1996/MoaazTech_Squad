import { loginUser } from '@/app/_server/session';
import { clearedSessionCookie } from '@/lib/cookies';
import { toLocale } from '@/lib/i18n/config';

export const dynamic = 'force-dynamic';

/**
 * CR-031 (EC-325): the way of the logo when the browser still has the cookie of an ended session. The dead cookie goes away, so
 * the bare address shows the landing page. A session that is still alive is not touched: the app opens.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const headers = new Headers({
    Location: `/${toLocale(locale)}`,
    'Cache-Control': 'private, no-store',
  });
  if (!(await loginUser())) headers.set('Set-Cookie', clearedSessionCookie());
  return new Response(null, { status: 307, headers });
}
