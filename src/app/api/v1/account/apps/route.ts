import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { assertAdmin } from '@/lib/account-role';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { appSwitchSchema } from '@/modules/apps';

// API-268 (CR-035, US-153; RULE-154, EC-306): the owner or an admin switches the connected apps of the team on or off.
export const dynamic = 'force-dynamic';

export const PATCH = withApi('PATCH /api/v1/account/apps', async (request, ctx) => {
  const user = await requireOwner(request);
  assertAdmin(user);
  const { enabled } = await parseJsonBody(request, appSwitchSchema, { locale: ctx.locale });
  return jsonResponse(await container().apps.setTeamSwitch(user.accountId, enabled));
});
