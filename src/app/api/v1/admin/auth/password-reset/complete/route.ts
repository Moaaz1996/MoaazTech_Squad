import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { staffPasswordResetCompleteSchema } from '@/modules/staff-auth';

// API-225 (CR-020 C3; US-135; RULE-134, RULE-137, EC-251): the e-mailed code and the app code or a backup code, then the new
// password twice. It ends every session of the person and starts none.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/password-reset/complete', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-password-reset-complete');
  const input = await parseJsonBody(request, staffPasswordResetCompleteSchema, { locale: ctx.locale });
  await container().staffAuth.completePasswordReset(input, meta);
  return new Response(null, { status: 204 });
});
