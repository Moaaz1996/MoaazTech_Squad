import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { staffSetupSchema } from '@/modules/staff-auth';

// API-214 (CR-020 C3; US-130, US-131; RULE-134, RULE-097, EC-240): one-time link and new password → e-mailed code.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/setup', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-setup');
  const body = await parseJsonBody(request, staffSetupSchema, { locale: ctx.locale });
  return jsonResponse(await container().staffAuth.startSetup(body, meta), { status: 202 });
});
