import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { profile } from '@/app/_server/profile';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { updateMeSchema } from '@/modules/auth';

// API-008 (US-001, US-065) / API-113 (US-065; FR-102, RULE-081)
export const dynamic = 'force-dynamic';

// CR-017 RULE-096: GET is allowed while a password change is forced (the app shows the change screen); PATCH is not.
export const GET = withApi('GET /api/v1/me', async (request) =>
  jsonResponse(await profile(await requireOwner(request, { allowWhilePasswordChangeRequired: true }))),
);

export const PATCH = withApi('PATCH /api/v1/me', async (request, ctx) => {
  const user = await requireOwner(request);
  const { displayName } = await parseJsonBody(request, updateMeSchema, { locale: ctx.locale });
  await container().auth.setDisplayName(user, displayName, requestMeta(request));
  return jsonResponse(await profile(user));
});
