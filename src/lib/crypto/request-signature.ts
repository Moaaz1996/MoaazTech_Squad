import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signed internal calls (ADR-007, openapi `internalHmac`): the scheduler tick from pg_cron and the job-run calls
 * from the tick. Signature = hex HMAC-SHA256(JOB_HMAC_SECRET, timestamp + '.' + raw body), sent with
 * `X-MSQ-Timestamp` (Unix seconds) and `X-MSQ-Signature`. A timestamp more than 60 s away is refused.
 */
export const SIGNATURE_HEADER = 'x-msq-signature';
export const TIMESTAMP_HEADER = 'x-msq-timestamp';
export const MAX_SKEW_SECONDS = 60;

export function signBody(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function signedHeaders(secret: string, body: string, now: Date): Record<string, string> {
  const timestamp = String(Math.floor(now.getTime() / 1000));
  return {
    'content-type': 'application/json',
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: signBody(secret, timestamp, body),
  };
}

/** Constant-time check of signature and timestamp skew. */
export function verifySignedRequest(
  secret: string,
  args: { timestamp: string | null; signature: string | null; body: string; now: Date },
): boolean {
  const { timestamp, signature } = args;
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature)) {
    return false;
  }
  if (Math.abs(args.now.getTime() / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const expected = Buffer.from(signBody(secret, timestamp, args.body), 'hex');
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

/**
 * Svix webhook signatures (Resend, API-101): base64 HMAC-SHA256 over `id.timestamp.body` with the secret
 * after its `whsec_` prefix (base64), header `svix-signature: v1,<sig> [v1,<sig> …]`, skew ≤ 5 minutes.
 */
export const SVIX_MAX_SKEW_SECONDS = 300;

export function svixSign(secret: string, id: string, timestamp: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  return createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
}

export function verifySvix(
  secret: string,
  args: { id: string | null; timestamp: string | null; signature: string | null; body: string; now: Date },
): boolean {
  const { id, timestamp, signature } = args;
  if (!id || !timestamp || !signature || !/^\d{1,12}$/.test(timestamp) || id.length > 200) return false;
  if (Math.abs(args.now.getTime() / 1000 - Number(timestamp)) > SVIX_MAX_SKEW_SECONDS) return false;
  const expected = Buffer.from(svixSign(secret, id, timestamp, args.body), 'base64');
  return signature.split(' ').some((part) => {
    const [version, value] = part.split(',', 2);
    if (version !== 'v1' || !value) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/**
 * Standard Webhooks (CR-017 API-123: the Supabase Auth Send Email Hook): headers `webhook-id`, `webhook-timestamp`,
 * `webhook-signature` (`v1,<base64>` …), HMAC-SHA256 over `id.timestamp.body` with the base64 secret, the same
 * scheme as Svix. Supabase shows the secret as `v1,whsec_<base64>`; several secrets may be joined with `|` for a
 * rotation. Skew ≤ 5 minutes. Checked in the Supabase Auth Hooks docs through Context7 on 2026-12-15.
 */
export function verifyStandardWebhook(
  secret: string,
  args: { id: string | null; timestamp: string | null; signature: string | null; body: string; now: Date },
): boolean {
  return secret
    .split('|')
    .map((part) => part.trim().replace(/^v1,/, ''))
    .filter((part) => part.length > 0)
    .some((key) => verifySvix(key.startsWith('whsec_') ? key : `whsec_${key}`, args));
}
