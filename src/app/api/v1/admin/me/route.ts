import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { staffSessionBody } from '@/modules/staff-auth';

// API-203 (CR-020 C3; US-128): who is signed in to the portal. The page asks by itself, so it is not activity.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/me', async (request, ctx) =>
  jsonResponse(
    staffSessionBody(
      await requireStaff(request, ctx, { bucket: 'me', allowEnrolmentOnly: true, background: true }),
    ),
  ),
);
