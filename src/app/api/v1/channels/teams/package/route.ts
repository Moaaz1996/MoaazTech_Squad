import { requireOwner } from '@/app/_server/guards';
import { currentTeamsPackage } from '@/app/_server/teams';
import { withApi } from '@/lib/http';

// API-270 (US-171; FR-192; RULE-173): the app package for the company's administrator, the same for every customer.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/channels/teams/package', async (request) => {
  await requireOwner(request);
  return new Response(await currentTeamsPackage(), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="moaaztech-squad-teams.zip"',
      'Cache-Control': 'private, no-store',
    },
  });
});
