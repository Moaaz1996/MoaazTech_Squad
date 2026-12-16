import { describe, expect, it } from 'vitest';

import { SupabaseAuthProvider } from './supabase-auth-provider';

interface Seen {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function fakeFetch(
  routes: Record<string, (body: unknown) => [number, unknown]>,
  seen: Seen[] = [],
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    seen.push({ url, method, headers: Object.fromEntries(new Headers(init?.headers).entries()), body });
    const key = `${method} ${new URL(url).pathname}${new URL(url).search}`;
    const route = routes[key];
    if (!route) return new Response('{}', { status: 404 });
    const [status, payload] = route(body);
    return new Response(JSON.stringify(payload), { status });
  }) as typeof fetch;
}

const base = 'https://proj.supabase.test';

describe('Supabase Auth adapter (ADR-004)', () => {
  it('password sign-in returns the user, token and factors; wrong passwords are not errors', async () => {
    const seen: Seen[] = [];
    const provider = new SupabaseAuthProvider({
      url: `${base}/`,
      secretKey: 'sb_secret_test',
      fetch: fakeFetch(
        {
          'POST /auth/v1/token?grant_type=password': (b) =>
            (b as { password: string }).password === 'right'
              ? [
                  200,
                  {
                    access_token: 'at',
                    user: {
                      id: 'u1',
                      factors: [
                        { id: 'f1', factor_type: 'totp', status: 'verified' },
                        { id: 'f2', status: 'unverified' },
                      ],
                    },
                  },
                ]
              : [400, { error: 'invalid_grant' }],
        },
        seen,
      ),
    });
    await expect(provider.signInWithPassword('o@x.test', 'right')).resolves.toEqual({
      ok: true,
      userId: 'u1',
      accessToken: 'at',
      factors: [
        { id: 'f1', type: 'totp', status: 'verified' },
        { id: 'f2', type: 'unknown', status: 'unverified' },
      ],
    });
    await expect(provider.signInWithPassword('o@x.test', 'wrong')).resolves.toEqual({ ok: false });
    expect(seen[0]?.headers.apikey).toBe('sb_secret_test');
    expect(seen[0]?.headers.authorization).toBeUndefined();
  });

  it('provider outages become SERVICE_UNAVAILABLE', async () => {
    const down = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: (async () => {
        throw new Error('net');
      }) as typeof fetch,
    });
    await expect(down.signInWithPassword('a', 'b')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    const err = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: fakeFetch({ 'POST /auth/v1/token?grant_type=password': () => [500, {}] }),
    });
    await expect(err.signInWithPassword('a', 'b')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });

  it('enrolment removes abandoned unverified factors, then enrols TOTP', async () => {
    const seen: Seen[] = [];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: fakeFetch(
        {
          'GET /auth/v1/user': () => [
            200,
            { factors: [{ id: 'old', factor_type: 'totp', status: 'unverified' }] },
          ],
          'DELETE /auth/v1/factors/old': () => [200, {}],
          'POST /auth/v1/factors': () => [200, { id: 'new', totp: { uri: 'otpauth://totp/x?secret=ABC' } }],
        },
        seen,
      ),
    });
    await expect(provider.enrollTotp('at')).resolves.toEqual({
      factorId: 'new',
      otpauthUri: 'otpauth://totp/x?secret=ABC',
    });
    expect(seen.map((s) => `${s.method} ${new URL(s.url).pathname}`)).toEqual([
      'GET /auth/v1/user',
      'DELETE /auth/v1/factors/old',
      'POST /auth/v1/factors',
    ]);
    expect(seen[2]?.headers.authorization).toBe('Bearer at');
    expect(seen[2]?.body).toEqual({
      factor_type: 'totp',
      friendly_name: 'MoaazTech Squad',
      issuer: 'MoaazTech Squad',
    });
  });

  it('enrolment fails cleanly without a TOTP uri', async () => {
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: fakeFetch({
        'GET /auth/v1/user': () => [200, {}],
        'POST /auth/v1/factors': () => [200, { id: 'x' }],
      }),
    });
    await expect(provider.enrollTotp('at')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });

  it('TOTP verification: challenge then verify; wrong codes return false', async () => {
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: fakeFetch({
        'POST /auth/v1/factors/f1/challenge': () => [200, { id: 'c1' }],
        'POST /auth/v1/factors/f1/verify': (b) =>
          (b as { code: string }).code === '123456'
            ? [200, { access_token: 'aal2' }]
            : [400, { error_code: 'mfa_verification_failed' }],
        'POST /auth/v1/factors/gone/challenge': () => [404, {}],
      }),
    });
    await expect(provider.verifyTotp('at', 'f1', '123456')).resolves.toBe(true);
    await expect(provider.verifyTotp('at', 'f1', '000000')).resolves.toBe(false);
    await expect(provider.verifyTotp('at', 'gone', '123456')).resolves.toBe(false);
  });

  it('US-096 CR-017 listFactorsAsAdmin reads every factor with the secret key; a refusal throws', async () => {
    const seen: Seen[] = [];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch(
        {
          'GET /auth/v1/admin/users/u1/factors': () => [
            200,
            [
              { id: 'f1', factor_type: 'totp', status: 'verified' },
              { id: 'f2', factor_type: 'totp', status: 'unverified' },
            ],
          ],
          'GET /auth/v1/admin/users/u2/factors': () => [500, {}],
        },
        seen,
      ),
    });
    await expect(provider.listFactorsAsAdmin('u1')).resolves.toEqual([
      { id: 'f1', type: 'totp', status: 'verified' },
      { id: 'f2', type: 'totp', status: 'unverified' },
    ]);
    expect(seen[0]?.headers.apikey).toBe('sb_secret_x');
    expect(seen[0]?.headers.authorization).toBeUndefined();
    await expect(provider.listFactorsAsAdmin('u2')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });

  it('US-096 CR-017 mintSession exchanges the admin magic-link hashed token for a session; nothing is e-mailed and the token never leaves', async () => {
    const seen: Seen[] = [];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch(
        {
          'POST /auth/v1/admin/generate_link': () => [
            200,
            { hashed_token: 'h-token', email_otp: '123456', action_link: 'https://x' },
          ],
          'POST /auth/v1/verify': (b) =>
            (b as { token_hash: string }).token_hash === 'h-token'
              ? [200, { access_token: 'minted', refresh_token: 'r' }]
              : [403, {}],
        },
        seen,
      ),
    });
    await expect(provider.mintSession('owner@example.test')).resolves.toBe('minted');
    expect(seen.map((r) => [r.method, new URL(r.url).pathname, r.body])).toEqual([
      ['POST', '/auth/v1/admin/generate_link', { type: 'magiclink', email: 'owner@example.test' }],
      ['POST', '/auth/v1/verify', { type: 'magiclink', token_hash: 'h-token' }],
    ]);
    const failing = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: fakeFetch({ 'POST /auth/v1/admin/generate_link': () => [200, {}] }),
    });
    await expect(failing.mintSession('owner@example.test')).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('SEC-020 deleteFactorAsAdmin sends the admin DELETE with the secret key and no user token; 404 is fine, other refusals throw', async () => {
    const seen: Seen[] = [];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch(
        {
          'DELETE /auth/v1/admin/users/u1/factors/f1': () => [200, { id: 'f1' }],
          'DELETE /auth/v1/admin/users/u1/factors/f3': () => [500, {}],
        },
        seen,
      ),
    });
    await expect(provider.deleteFactorAsAdmin('u1', 'f1')).resolves.toBeUndefined();
    expect(seen[0]?.method).toBe('DELETE');
    expect(seen[0]?.headers.apikey).toBe('sb_secret_x');
    expect(seen[0]?.headers.authorization).toBeUndefined();
    await expect(provider.deleteFactorAsAdmin('u1', 'gone')).resolves.toBeUndefined(); // 404: already removed
    await expect(provider.deleteFactorAsAdmin('u1', 'f3')).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('US-099 CR-017 updatePassword is PUT /user with the user session; same_password and weak_password become reasons; anything else throws', async () => {
    const seen: Seen[] = [];
    let answer: [number, unknown] = [200, { id: 'u1' }];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch({ 'PUT /auth/v1/user': () => answer }, seen),
    });
    await expect(provider.updatePassword('user-token', 'new passphrase')).resolves.toEqual({ ok: true });
    expect(seen[0]?.method).toBe('PUT');
    expect(seen[0]?.headers.authorization).toBe('Bearer user-token');
    expect(seen[0]?.body).toEqual({ password: 'new passphrase' });
    answer = [422, { error_code: 'same_password' }];
    await expect(provider.updatePassword('user-token', 'x')).resolves.toEqual({
      ok: false,
      reasons: ['same_as_current'],
    });
    answer = [422, { error_code: 'weak_password', weak_password: { reasons: ['length', 'pwned'] } }];
    await expect(provider.updatePassword('user-token', 'x')).resolves.toEqual({
      ok: false,
      reasons: ['too_short', 'found_in_breach'],
    });
    // A character-class rule has no reason in the contract: a configuration error (C-4), never a silent pass;
    // the password certainly did not change (SEC-031).
    answer = [422, { error_code: 'weak_password', weak_password: { reasons: ['characters'] } }];
    await expect(provider.updatePassword('user-token', 'x')).resolves.toEqual({ ok: false, reasons: [] });
    answer = [400, { error_code: 'reauthentication_needed' }];
    await expect(provider.updatePassword('user-token', 'x')).resolves.toEqual({ ok: false, reasons: [] });
    // Only an unknown outcome throws (DEV-170).
    answer = [502, {}];
    await expect(provider.updatePassword('user-token', 'x')).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('SEC-031 TC-375 a definite 4xx refusal (AAL2 required, validation, expired session, unknown user) means "not changed", never an unknown outcome', async () => {
    let answer: [number, unknown] = [401, { error_code: 'insufficient_aal' }];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch(
        { 'PUT /auth/v1/user': () => answer, 'PUT /auth/v1/admin/users/u1': () => answer },
        [],
      ),
    });
    for (const refusal of [
      [401, { error_code: 'insufficient_aal' }],
      [400, { error_code: 'validation_failed' }],
      [403, { error_code: 'session_not_found' }],
      [404, {}],
    ] as [number, unknown][]) {
      answer = refusal;
      await expect(provider.updatePassword('user-token', 'x')).resolves.toEqual({ ok: false, reasons: [] });
      await expect(provider.setPasswordAsAdmin('u1', 'x')).resolves.toEqual({ ok: false, reasons: [] });
    }
  });

  it('TC-374 TC-376 CR-018 RULE-099 408, 409, 429 and 5xx count as no answer (the call may have been applied) and throw', async () => {
    let answer: [number, unknown] = [429, {}];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch({ 'PUT /auth/v1/admin/users/u1': () => answer }, []),
    });
    for (const status of [408, 409, 429, 500, 502, 503, 504]) {
      answer = [status, { error_code: 'over_request_rate_limit' }];
      await expect(provider.setPasswordAsAdmin('u1', 'x')).rejects.toMatchObject({
        code: 'SERVICE_UNAVAILABLE',
      });
    }
    // A per-call time-out is passed to the request (CR-018 §3.6: the request answers within 30 s).
    const slow = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: ((_: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('timeout', 'TimeoutError')));
        })) as typeof fetch,
    });
    await expect(slow.setPasswordAsAdmin('u1', 'x', { timeoutMs: 20 })).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('US-100 CR-017 setPasswordAsAdmin is PUT /admin/users/{id} with the secret key and no user token', async () => {
    const seen: Seen[] = [];
    const provider = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch(
        {
          'PUT /auth/v1/admin/users/u1': () => [200, { id: 'u1' }],
          'PUT /auth/v1/admin/users/u2': () => [503, {}],
        },
        seen,
      ),
    });
    await expect(provider.setPasswordAsAdmin('u1', 'new passphrase')).resolves.toEqual({ ok: true });
    expect(seen[0]?.headers.apikey).toBe('sb_secret_x');
    expect(seen[0]?.headers.authorization).not.toBe('Bearer user-token');
    expect(seen[0]?.body).toEqual({ password: 'new passphrase' });
    await expect(provider.setPasswordAsAdmin('u2', 'x')).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('sign-out is best effort; admin user creation sends the legacy key as bearer only when needed', async () => {
    const seen: Seen[] = [];
    const legacy = new SupabaseAuthProvider({
      url: base,
      secretKey: 'eyJlegacy',
      fetch: fakeFetch(
        {
          'POST /auth/v1/admin/users': () => [200, { id: 'new-user' }],
          'POST /auth/v1/logout?scope=local': () => [204, {}],
        },
        seen,
      ),
    });
    await expect(legacy.createUser('o@x.test', 'pw')).resolves.toEqual({ userId: 'new-user' });
    expect(seen[0]?.headers.authorization).toBe('Bearer eyJlegacy');
    expect(seen[0]?.body).toEqual({ email: 'o@x.test', password: 'pw', email_confirm: true });
    await expect(legacy.signOut('at')).resolves.toBeUndefined();

    const failing = new SupabaseAuthProvider({
      url: base,
      secretKey: 'k',
      fetch: (async () => {
        throw new Error('x');
      }) as typeof fetch,
    });
    await expect(failing.signOut('at')).resolves.toBeUndefined();
    const refused = new SupabaseAuthProvider({
      url: base,
      secretKey: 'sb_secret_x',
      fetch: fakeFetch({ 'POST /auth/v1/admin/users': () => [422, {}] }),
    });
    await expect(refused.createUser('a', 'b')).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(refused.listFactors('at')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
