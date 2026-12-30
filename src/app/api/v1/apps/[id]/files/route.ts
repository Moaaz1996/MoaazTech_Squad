import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { appFolderQuerySchema, appIdSchema } from '@/modules/apps';

// API-262 (CR-035, US-148; RULE-150): the names in one folder of the person's own OneDrive.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const GET = withApi<Params>(
  'GET /api/v1/apps/{connectionId}/files',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).id, ctx.locale);
    const { folder } = parseWith(
      appFolderQuerySchema,
      Object.fromEntries(new URL(request.url).searchParams),
      ctx.locale,
    );
    return jsonResponse(await container().apps.folder(user.accountId, id, folder ?? null));
  },
);
