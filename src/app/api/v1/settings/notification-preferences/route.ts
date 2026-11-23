import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { notificationPreferencesSchema } from '@/modules/settings';

// API-011 / API-012 (US-039; FR-040; RULE-038): channels per notification type, in-app always on.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/settings/notification-preferences', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().settings.getPreferences(user.accountId));
});

export const PUT = withApi('PUT /api/v1/settings/notification-preferences', async (request, ctx) => {
  const user = await requireOwner(request);
  const body = await parseJsonBody(request, notificationPreferencesSchema, { locale: ctx.locale });
  const c = container();
  const saved = await c.settings.replacePreferences(user.accountId, body);
  await c.auth.activity(c.db, user.accountId, 'settings_changed', requestMeta(request), {
    fields: 'notificationPreferences',
  });
  return jsonResponse(saved);
});
