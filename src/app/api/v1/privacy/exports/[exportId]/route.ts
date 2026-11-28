import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { exportIdSchema } from '@/modules/privacy';

// API-103 (US-055; FR-064; RULE-063): export status and a fresh download link (valid 15 minutes, CR-007 D-3)
// on every call until 7 days after the export was ready.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ exportId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/privacy/exports/{exportId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(exportIdSchema, (await route.params).exportId, ctx.locale);
  return jsonResponse(await container().dataRights.getExport(user.accountId, id));
});
