import { verifySignedRequest, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '@/lib/crypto/request-signature';
import { AppError } from '@/lib/errors';
import { readTextCapped } from '@/lib/request';

import { container } from './container';

/** Internal endpoints (API-108/109): HMAC over timestamp + body with JOB_HMAC_SECRET. Returns the raw body. */
export async function verifyInternalCall(request: Request): Promise<string> {
  const c = container();
  const body = await readTextCapped(request, 4_096);
  const secret = c.env.JOB_HMAC_SECRET;
  if (
    !secret ||
    body === null ||
    !verifySignedRequest(secret, {
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
      body,
      now: c.clock.now(),
    })
  ) {
    throw new AppError('WEBHOOK_SIGNATURE_INVALID');
  }
  return body;
}
