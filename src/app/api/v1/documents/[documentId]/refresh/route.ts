import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { documentIdSchema } from '@/modules/documents';

// API-264 (CR-035, US-148; RULE-150, EC-295): "Get newest version" of a copy from OneDrive or Google Drive; works like Replace.
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Params = { params: Promise<{ documentId: string }> };

export const POST = withApi<Params>(
  'POST /api/v1/documents/{documentId}/refresh',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'upload-url', rule: RATE_LIMITS.uploadUrl },
    });
    const id = parseWith(documentIdSchema, (await params).documentId, ctx.locale);
    const out = await container().apps.refreshFile(user.accountId, id);
    return jsonResponse(out, { status: out.duplicate ? 200 : 202 });
  },
);
