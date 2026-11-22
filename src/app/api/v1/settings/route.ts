import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { settingsPatchSchema } from '@/modules/settings';

// API-009 / API-010 (US-050, US-052 …; RULE-018, RULE-027, RULE-054, RULE-057)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/settings', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().settings.get(user.accountId));
});

export const PATCH = withApi('PATCH /api/v1/settings', async (request, ctx) => {
  const user = await requireOwner(request);
  const patch = await parseJsonBody(request, settingsPatchSchema, { locale: ctx.locale });
  const c = container();
  const { settings, changed } = await c.settings.update(user.accountId, patch);
  await c.auth.activity(c.db, user.accountId, 'settings_changed', requestMeta(request), {
    fields: changed.join(','),
  });
  return jsonResponse(settings);
});
