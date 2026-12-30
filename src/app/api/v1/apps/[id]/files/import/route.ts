import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { appFileSchema, appIdSchema } from '@/modules/apps';

// API-263 (CR-035, US-148; RULE-150, EC-293, EC-294): copies one chosen file; the checks go on after the answer, as for an upload.
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

export const POST = withApi<Params>(
  'POST /api/v1/apps/{connectionId}/files/import',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'upload-url', rule: RATE_LIMITS.uploadUrl },
    });
    const id = parseWith(appIdSchema, (await params).id, ctx.locale);
    const body = await parseJsonBody(request, appFileSchema, { locale: ctx.locale });
    const out = await container().apps.importFile(user.accountId, id, body);
    return jsonResponse(out, { status: out.duplicate ? 200 : 202 });
  },
);
