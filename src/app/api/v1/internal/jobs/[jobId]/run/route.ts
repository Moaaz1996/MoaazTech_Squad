import { after } from 'next/server';
import { z } from 'zod';

import { container } from '@/app/_server/container';
import { verifyInternalCall } from '@/app/_server/internal';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';

// API-109 (ADR-007; RULE-028, RULE-044, RULE-052): runs one claimed job, idempotent by its lock token.
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Ctx = { params: Promise<{ jobId: string }> };

const bodySchema = z.strictObject({ lockToken: z.uuid() });

export const POST = withApi<Ctx>('POST /api/v1/internal/jobs/{jobId}/run', async (request, ctx, route) => {
  const body = await verifyInternalCall(request);
  const jobId = parseWith(z.uuid(), (await route.params).jobId, ctx.locale);
  let json: unknown = null;
  try {
    json = JSON.parse(body);
  } catch {
    // validated below
  }
  const { lockToken } = parseWith(bodySchema, json, ctx.locale);
  // TD-030 / DEF-017: the tick stops waiting after 10 s and disconnects. The run is also registered with
  // `after()` (waitUntil on Vercel), so it carries on to the end within maxDuration even if the platform
  // cancels requests on disconnect. Its outcome is recorded by the runner either way.
  const run = container().jobs.run(jobId, lockToken);
  try {
    after(() => run.then(noop, noop));
  } catch {
    // Outside a request scope (tests): nothing to keep alive.
  }
  return jsonResponse(await run);
});

function noop(): void {}
