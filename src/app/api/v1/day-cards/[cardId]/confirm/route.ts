import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { dayCardConfirmSchema, idSchema } from '@/modules/coordinator';

// API-281 (CR-043, US-184; RULE-191, EC-384, EC-389): the person's Confirm saves the entry, once.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ cardId: string }> };

export const POST = withApi<Params>(
  'POST /api/v1/day-cards/{cardId}/confirm',
  async (request, ctx, { params }) => {
    const user = await requireCoordinator(request);
    const id = parseWith(idSchema, (await params).cardId, ctx.locale);
    const { calendarConnectionId } = await parseJsonBody(request, dayCardConfirmSchema, {
      locale: ctx.locale,
    });
    const { card } = await container().coordinator.cards.confirm(user.accountId, id, calendarConnectionId);
    return jsonResponse(card);
  },
);
