import { describe, expect, it } from 'vitest';

import { signBody, signedHeaders, svixSign, verifySignedRequest, verifySvix } from './request-signature';

const SECRET = 'test-only-hmac-secret-0123456789abcdef';
const now = new Date('2026-11-23T10:00:00Z');
const ts = String(now.getTime() / 1000);

describe('internal HMAC (API-108/109, ADR-007)', () => {
  it('accepts a correct signature within 60 s', () => {
    const headers = signedHeaders(SECRET, '{}', now);
    expect(
      verifySignedRequest(SECRET, {
        timestamp: headers['x-msq-timestamp']!,
        signature: headers['x-msq-signature']!,
        body: '{}',
        now: new Date(now.getTime() + 59_000),
      }),
    ).toBe(true);
  });

  it('matches the pg_cron function format: hex HMAC of timestamp.body', () => {
    // Same construction as ops.jobs_tick(): encode(hmac(ts || '.' || body, secret, 'sha256'), 'hex').
    expect(signBody(SECRET, '1795412660', '{}')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a wrong secret, a changed body, a stale timestamp and malformed headers', () => {
    const sig = signBody(SECRET, ts, '{}');
    const base = { timestamp: ts, signature: sig, body: '{}', now };
    expect(verifySignedRequest('other-secret', base)).toBe(false);
    expect(verifySignedRequest(SECRET, { ...base, body: '{"a":1}' })).toBe(false);
    expect(verifySignedRequest(SECRET, { ...base, now: new Date(now.getTime() + 61_000) })).toBe(false);
    expect(verifySignedRequest(SECRET, { ...base, signature: null })).toBe(false);
    expect(verifySignedRequest(SECRET, { ...base, timestamp: 'abc' })).toBe(false);
    expect(verifySignedRequest(SECRET, { ...base, signature: 'zz' })).toBe(false);
  });
});

describe('Svix webhook signature (API-101)', () => {
  const secret = `whsec_${Buffer.from('test-only-webhook-key').toString('base64')}`;

  it('accepts any matching v1 signature in the header', () => {
    const sig = svixSign(secret, 'msg_1', ts, '{"type":"email.bounced"}');
    expect(
      verifySvix(secret, {
        id: 'msg_1',
        timestamp: ts,
        signature: `v1,AAAA v1,${sig}`,
        body: '{"type":"email.bounced"}',
        now,
      }),
    ).toBe(true);
  });

  it('refuses tampering, old timestamps and missing headers', () => {
    const sig = svixSign(secret, 'msg_1', ts, '{}');
    const base = { id: 'msg_1', timestamp: ts, signature: `v1,${sig}`, body: '{}', now };
    expect(verifySvix(secret, { ...base, body: '{"x":1}' })).toBe(false);
    expect(verifySvix(secret, { ...base, id: 'msg_2' })).toBe(false);
    expect(verifySvix(secret, { ...base, now: new Date(now.getTime() + 301_000) })).toBe(false);
    expect(verifySvix(secret, { ...base, signature: `v2,${sig}` })).toBe(false);
    expect(verifySvix(secret, { ...base, id: null })).toBe(false);
  });
});
