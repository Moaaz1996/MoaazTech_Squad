import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { assertAdmin } from '@/lib/account-role';
import { assertAccountWritable, currentAccountAccess } from '@/lib/account-state';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { isPersonalPatch, settingsPatchSchema } from '@/modules/settings';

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
  // CR-020 C2b: language, time zone and appearance are each member's own, in every account state (RULE-119); the rest
  // belongs to the account (RULE-107).
  if (!isPersonalPatch(patch)) {
    assertAdmin(user);
    assertAccountWritable(await currentAccountAccess(c.db));
  }
  const { settings, changed } = await c.settings.update(user.accountId, patch);
  // A member's own preferences are not a change of the account.
  if (user.role !== 'member')
    await c.auth.activity(c.db, user.accountId, 'settings_changed', requestMeta(request), {
      fields: changed.join(','),
    });
  return jsonResponse(settings);
});
