import { requireOwner } from '@/app/_server/guards';
import { profile } from '@/app/_server/profile';
import { jsonResponse, withApi } from '@/lib/http';

// API-008 (US-001)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/me', async (request) =>
  jsonResponse(await profile(await requireOwner(request))),
);
