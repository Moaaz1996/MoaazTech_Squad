import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { platformSettingsPatchSchema } from '@/modules/staff';

// API-226, API-227 (CR-021; US-127; RULE-115, RULE-120): the automatic trial start. Any staff member reads it; only the
// platform owner changes it, with a reason.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/settings', async (request, ctx) => {
  await requireStaff(request, ctx, { bucket: 'settings' });
  return jsonResponse(await container().staff.settings());
});

export const PATCH = withApi('PATCH /api/v1/admin/settings', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'settings-change',
    rule: RATE_LIMITS.platformSettings,
    platformOwnerAction: 'settings.change',
  });
  const change = await parseJsonBody(request, platformSettingsPatchSchema, { locale: ctx.locale });
  const { requestId, locale } = ctx;
  return jsonResponse(await container().staff.changeSettings({ staffId, requestId, locale }, change));
});
