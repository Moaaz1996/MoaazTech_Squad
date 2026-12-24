import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signed, stateless tokens used by chat:
 *  - confirmation tokens (RULE-003): bind the owner's "Continue" to the exact message, thread and agents, valid
 *    5 minutes (API-041 409 CONFIRMATION_REQUIRED);
 *  - the read-only Realtime token (API-044, ADR-017): an HS256 JWT for Supabase Realtime, 10 minutes.
 */

export const CONFIRM_TOKEN_TTL_MS = 5 * 60 * 1000;
export const REALTIME_TOKEN_TTL_SECONDS = 10 * 60;

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

export interface ConfirmSubject {
  accountId: string;
  threadId: string;
  content: string;
  agentIds: string[];
  discuss: boolean;
}

function subjectDigest(s: ConfirmSubject): string {
  return createHmac('sha256', 'msq-confirm-subject')
    .update(JSON.stringify([s.accountId, s.threadId, s.content, [...s.agentIds].sort(), s.discuss]))
    .digest('base64url');
}

export function signConfirmToken(key: Buffer, subject: ConfirmSubject, now: Date): string {
  const payload = b64url(
    JSON.stringify({ e: now.getTime() + CONFIRM_TOKEN_TTL_MS, d: subjectDigest(subject) }),
  );
  return `${payload}.${hmac(key, `confirm.${payload}`).toString('base64url')}`;
}

/** True when the token was issued for this exact subject and has not expired. */
export function verifyConfirmToken(key: Buffer, token: string, subject: ConfirmSubject, now: Date): boolean {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  const expected = hmac(key, `confirm.${payload}`);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      e?: unknown;
      d?: unknown;
    };
    return typeof body.e === 'number' && body.e > now.getTime() && body.d === subjectDigest(subject);
  } catch {
    return false;
  }
}

export interface RealtimeClaims {
  sub: string;
  role: 'msq_realtime';
  aud: 'authenticated';
  iat: number;
  exp: number;
  /** The topics this token is meant for (the database policy is what enforces them). */
  topics: string[];
}

/**
 * HS256 JWT signed with the project's JWT secret, role `msq_realtime` (read Broadcast only). `notAfter`: the session's
 * own end, so live updates never outlive the session (CR-020 W-C2e).
 */
export function signRealtimeToken(
  secret: string,
  args: { userId: string; topics: string[]; now: Date; notAfter?: Date },
): { token: string; expiresAt: Date; claims: RealtimeClaims } {
  const iat = Math.floor(args.now.getTime() / 1000);
  const claims: RealtimeClaims = {
    sub: args.userId,
    role: 'msq_realtime',
    aud: 'authenticated',
    iat,
    exp: Math.min(
      iat + REALTIME_TOKEN_TTL_SECONDS,
      args.notAfter ? Math.floor(args.notAfter.getTime() / 1000) : Number.POSITIVE_INFINITY,
    ),
    topics: args.topics,
  };
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(claims));
  const signature = hmac(secret, `${head}.${body}`).toString('base64url');
  return { token: `${head}.${body}.${signature}`, expiresAt: new Date(claims.exp * 1000), claims };
}
