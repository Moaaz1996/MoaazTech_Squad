import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { clearedSessionCookie } from '@/lib/cookies';
import { withApi } from '@/lib/http';

// API-006 (US-001): revoke the session and clear the cookie. Allowed while a password change is forced (RULE-096).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/sign-out', async (request) => {
  const user = await requireLogin(request, { allowWhilePasswordChangeRequired: true });
  await container().auth.signOut(user, requestMeta(request));
  return new Response(null, {
    status: 204,
    headers: { 'Set-Cookie': clearedSessionCookie(), 'Cache-Control': 'private, no-store' },
  });
});
