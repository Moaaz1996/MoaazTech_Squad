import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { idSchema } from '@/modules/coordinator';

// API-280 (CR-043, US-184; RULE-191): read or discard a card. Discarding is possible also without a Coordinator.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ cardId: string }> };

export const GET = withApi<Params>('GET /api/v1/day-cards/{cardId}', async (request, ctx, { params }) => {
  const user = await requireOwner(request);
  const id = parseWith(idSchema, (await params).cardId, ctx.locale);
  return jsonResponse(await container().coordinator.cards.get(user.accountId, id));
});

export const DELETE = withApi<Params>(
  'DELETE /api/v1/day-cards/{cardId}',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(idSchema, (await params).cardId, ctx.locale);
    return jsonResponse((await container().coordinator.cards.discard(user.accountId, id)).card);
  },
);
