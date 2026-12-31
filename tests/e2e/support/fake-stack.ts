/**
 * Local stack for the Playwright suite (no network, no Docker):
 *   - Postgres: PGlite with the real migrations, served over TCP by pglite-socket (the app uses postgres.js
 *     exactly as in production);
 *   - Supabase Auth: a small fake of the GoTrue endpoints the app calls (password, factors, TOTP verify);
 *   - AI providers and OpenRouter: fake endpoints under /<provider>/… (keys "sk-valid…" pass);
 *   - a seeded owner (e2e-owner@example.test). The TOTP code of the owner's verified factor is available
 *     at /__test/totp so tests can sign in after the enrolment test;
 *   - Knowledge Base fixtures until the KB slice exists: POST /__test/kb-item?slug=<agent> adds an item only
 *     that agent can see; GET /__test/kb-summary?slug=<agent> counts its items and the trashed ones;
 *   - POST/DELETE /__test/notification adds / removes unread notifications while a page is open (CR-016, DEF-038);
 *   - GET /__test/broadcasts?topic=thread:<id> counts the Realtime Broadcast messages the app published;
 *   - object storage (S3 API) under /r2/… or /storage/v1/s3/… (Supabase Storage, CR-008) for presigned browser
 *     uploads, and Tavily / Brave search;
 *   - POST /__test/old-notice makes every data-transfer acknowledgement one of the version before (DEF-046);
 *   - the Resend e-mail API (POST /emails; GET /__test/emails lists the subjects sent; GET /__test/email-code
 *     returns the newest e-mailed one-time code, CR-017);
 *   - POST /__test/password sets the owner's password at the fake identity provider (CR-017 B3, TC-358); the fake
 *     Pwned Passwords range API (GET /range/{prefix}) comes from the shared fake upstream;
 *   - POST /__test/password-save {mode} sets how the admin password update answers (CR-018 RULE-099): `normal`
 *     (sets it), `refuse` (a definite 400 refusal: not set) or `silent` (503, not set: no answer);
 *   - the admin user endpoints of a sign-up (CR-020 C2: create, confirm, delete), mirrored to `auth.users`, and
 *     Cloudflare Turnstile's siteverify: a token `e2e-good…` passes once;
 *   - pg_cron: every second a signed tick (API-108, JOB_HMAC_SECRET) is posted to the app, like the 15 s
 *     pg_cron job on Supabase.
 * Run with: node --import tsx tests/e2e/support/fake-stack.ts
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

import { createOwner } from '../../../src/modules/auth/owner-setup';
import { pgliteDb } from '../../integration/support/pglite-db';
import { signedHeaders } from '../../../src/lib/crypto/request-signature';
import { teamsActivity } from '../../support/fake-bot-service';
import {
  calendars,
  PICKED,
  type FakeEvent,
  type FakeFile,
  type FakeProvider,
} from '../../support/fake-calendars';
import {
  broadcasts,
  emails,
  teamsBot,
  telegramBot,
  transcriptionResponse,
  upstreamResponse,
} from '../../support/fake-upstream';
import { keepExchangesTogether } from '../../support/pglite-exchange';
import { newTotpSecret, totp, verifyTotp } from '../../support/totp';
import { E2E } from './config';

const root = path.resolve(import.meta.dirname, '../../..');

interface Factor {
  id: string;
  status: 'verified' | 'unverified';
  secret: string;
}
interface User {
  id: string;
  email: string;
  password: string;
  factors: Factor[];
}

const users = new Map<string, User>();
let updateId = 1000;
const tokens = new Map<string, string>();
/** CR-018 RULE-099: how the admin password update answers (POST /__test/password-save). */
let passwordSaveMode: 'normal' | 'refuse' | 'silent' = 'normal';
const challenges = new Map<string, string>(); // challenge id → factor id
/** Tokens at AAL2 (issued by a successful factor verify), as GoTrue tells them apart by the JWT `aal` claim. */
const aal2 = new Set<string>();
/** CR-017: admin magic-link hashed tokens (generate_link) waiting for POST /verify; no e-mail is ever sent. */
const hashedTokens = new Map<string, string>(); // hashed token → user id
/** CR-020 C2: a Turnstile token works once. */
const usedBotTokens = new Set<string>();
/** Index in `emails` of the newest code mail already handed to a test (see /__test/email-code). */
let lastHandedCodeMail = -1;

async function startDatabase(): Promise<PGlite> {
  const db = keepExchangesTogether(await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } }));
  await db.exec(readFileSync(path.join(root, 'tests/integration/support/supabase-shim.sql'), 'utf8'));
  const dir = path.join(root, 'supabase/migrations');
  const { readdirSync } = await import('node:fs');
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    await db.exec(readFileSync(path.join(dir, file), 'utf8'));
  }
  // CR-020 C3: an account that a test sets to active by hand gets a plan (the portal's own activation gives a trial).
  await db.exec(readFileSync(path.join(root, 'tests/support/live-subscriptions.sql'), 'utf8'));
  const server = new PGLiteSocketServer({ db, port: E2E.dbPort, host: '127.0.0.1', maxConnections: 8 });
  await server.start();
  sharedDb = db;
  return db;
}

/**
 * CR-020 C1: test seeds run on the shared PGlite session, which the app also uses through the socket server. Since
 * C1 the app wraps its statements in short tenant transactions; a seed that started inside one of them would vanish
 * with its rollback. So a seed first waits until no transaction is open on the session (the app's statements
 * themselves are queued by pglite-socket; `keepExchangesTogether` keeps the messages of one query together).
 */
const seed = {
  async query<T extends object = Record<string, unknown>>(
    text: string,
    params: unknown[] = [],
  ): Promise<{ rows: T[] }> {
    const db = sharedDb!;
    for (let waited = 0; db.isInTransaction() && waited < 5_000; waited += 10) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return db.query<T>(text, params);
  },
};
let sharedDb: PGlite | undefined;

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function bearer(req: IncomingMessage): string {
  return (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
}

function userFromToken(req: IncomingMessage): User | undefined {
  const token = bearer(req);
  const id = tokens.get(token);
  return id ? users.get(id) : undefined;
}

function publicFactors(user: User) {
  return user.factors.map((f) => ({ id: f.id, factor_type: 'totp', status: f.status }));
}

async function handleAuth(req: IncomingMessage, res: ServerResponse, url: URL) {
  const body = req.method === 'GET' ? '' : await readBody(req);
  const json = body ? (JSON.parse(body) as Record<string, string>) : {};
  const p = url.pathname.replace('/auth/v1', '');

  if (p === '/token' && url.searchParams.get('grant_type') === 'password') {
    const user = [...users.values()].find((u) => u.email === String(json.email).toLowerCase());
    if (!user || user.password !== json.password) return send(res, 400, { error: 'invalid_grant' });
    const token = randomUUID();
    tokens.set(token, user.id);
    return send(res, 200, { access_token: token, user: { id: user.id, factors: publicFactors(user) } });
  }
  if (p === '/admin/users' && req.method === 'POST') {
    const id = randomUUID();
    const email = String(json.email).toLowerCase();
    if ([...users.values()].some((u) => u.email === email))
      return send(res, 422, { error_code: 'email_exists' });
    users.set(id, { id, email, password: String(json.password), factors: [] });
    const confirmed = (json as { email_confirm?: unknown }).email_confirm === true;
    await seed.query(
      `insert into auth.users (id, email, email_confirmed_at) values ($1, $2, case when $3 then now() end)`,
      [id, email, confirmed],
    );
    return send(res, 200, { id });
  }
  // CR-017: GoTrue admin factor list (secret key, no user session).
  const adminFactors = /^\/admin\/users\/([^/]+)\/factors$/.exec(p);
  if (adminFactors && req.method === 'GET') {
    const target = users.get(decodeURIComponent(adminFactors[1]!));
    return target ? send(res, 200, publicFactors(target)) : send(res, 404, {});
  }
  // CR-017: admin generate_link (magiclink) returns a hashed token and sends nothing; POST /verify exchanges it.
  if (p === '/admin/generate_link' && req.method === 'POST') {
    const target = [...users.values()].find((u) => u.email === String(json.email).toLowerCase());
    if (!target || json.type !== 'magiclink') return send(res, 422, {});
    const hashed = randomUUID();
    hashedTokens.set(hashed, target.id);
    return send(res, 200, { hashed_token: hashed, email_otp: '000000', action_link: 'https://unused.test' });
  }
  if (p === '/verify' && req.method === 'POST') {
    const id = hashedTokens.get(String(json.token_hash));
    if (!id || json.type !== 'magiclink') return send(res, 403, { error_code: 'otp_expired' });
    hashedTokens.delete(String(json.token_hash));
    const token = randomUUID();
    tokens.set(token, id);
    return send(res, 200, { access_token: token, refresh_token: randomUUID() });
  }
  // GoTrue admin factor delete (SEC-020): secret key, no user session.
  const adminFactor = /^\/admin\/users\/([^/]+)\/factors\/([^/]+)$/.exec(p);
  if (adminFactor && req.method === 'DELETE') {
    const target = users.get(decodeURIComponent(adminFactor[1]!));
    if (!target) return send(res, 404, {});
    target.factors = target.factors.filter((f) => f.id !== decodeURIComponent(adminFactor[2]!));
    return send(res, 200, {});
  }
  // CR-017 B3: GoTrue admin user update (forgot password, API-128): sets the password, ends every provider session.
  const adminUser = /^\/admin\/users\/([^/]+)$/.exec(p);
  if (adminUser && req.method === 'PUT') {
    const target = users.get(decodeURIComponent(adminUser[1]!));
    if (!target) return send(res, 404, {});
    // CR-018 RULE-099 (TC-375, TC-376): a definite refusal, or no answer (the password is not set either way).
    if (passwordSaveMode === 'refuse') return send(res, 400, { error_code: 'validation_failed' });
    if (passwordSaveMode === 'silent') return send(res, 503, {});
    if ((json as { email_confirm?: unknown }).email_confirm === true) {
      await seed.query(`update auth.users set email_confirmed_at = now() where id = $1`, [target.id]);
      return send(res, 200, { id: target.id });
    }
    if (typeof json.password === 'string') target.password = json.password;
    for (const [token, id] of tokens) if (id === target.id) tokens.delete(token);
    return send(res, 200, { id: target.id });
  }
  // CR-020 C2 (SEC-061): GoTrue admin user delete (an unfinished sign-up).
  if (adminUser && req.method === 'DELETE') {
    const id = decodeURIComponent(adminUser[1]!);
    if (!users.delete(id)) return send(res, 404, {});
    await seed.query(`delete from auth.users where id = $1`, [id]);
    return send(res, 200, {});
  }
  if (p === '/logout') return send(res, 204, {});
  const user = userFromToken(req);
  if (!user) return send(res, 401, { error: 'unauthorized' });
  // CR-017 B3: GoTrue PUT /user (change password, API-124): same password refused; the other sessions end.
  if (p === '/user' && req.method === 'PUT') {
    if (typeof json.password === 'string') {
      if (json.password === user.password)
        return send(res, 422, { error_code: 'same_password', msg: 'New password should be different.' });
      user.password = json.password;
      for (const [token, id] of tokens) if (id === user.id && token !== bearer(req)) tokens.delete(token);
    }
    return send(res, 200, { id: user.id });
  }
  if (p === '/user') return send(res, 200, { id: user.id, factors: publicFactors(user) });
  const verified = user.factors.some((f) => f.status === 'verified');
  // GoTrue: enrolling another factor while a verified one exists, or unenrolling a verified factor, needs AAL2.
  const insufficientAal = () => send(res, 422, { error_code: 'insufficient_aal' });
  if (p === '/factors' && req.method === 'POST') {
    if (verified && !aal2.has(bearer(req))) return insufficientAal();
    const factor: Factor = { id: randomUUID(), status: 'unverified', secret: newTotpSecret() };
    user.factors.push(factor);
    const uri = `otpauth://totp/MoaazTech%20Squad:${encodeURIComponent(user.email)}?secret=${factor.secret}&issuer=MoaazTech%20Squad`;
    return send(res, 200, { id: factor.id, type: 'totp', totp: { uri, secret: factor.secret, qr_code: '' } });
  }
  const m = /^\/factors\/([^/]+)(?:\/(challenge|verify))?$/.exec(p);
  const factor = m ? user.factors.find((f) => f.id === m[1]) : undefined;
  if (m && !factor) return send(res, 404, {});
  if (m && factor && req.method === 'DELETE') {
    if (factor.status === 'verified' && !aal2.has(bearer(req))) return insufficientAal();
    user.factors = user.factors.filter((f) => f.id !== factor.id);
    return send(res, 200, {});
  }
  if (m && factor && m[2] === 'challenge') {
    const id = randomUUID();
    challenges.set(id, factor.id);
    return send(res, 200, { id });
  }
  if (m && factor && m[2] === 'verify') {
    if (challenges.get(json.challenge_id ?? '') !== factor.id)
      return send(res, 422, { error_code: 'mfa_challenge_expired' });
    if (!verifyTotp(factor.secret, String(json.code), new Date()))
      return send(res, 400, { error_code: 'mfa_verification_failed' });
    factor.status = 'verified';
    // GoTrue deletes the user's other unverified factors once one is verified.
    user.factors = user.factors.filter((f) => f.status === 'verified');
    const token = randomUUID();
    tokens.set(token, user.id);
    aal2.add(token);
    return send(res, 200, { access_token: token });
  }
  return send(res, 404, {});
}

/**
 * Fake S3 API (R2, or Supabase Storage's S3 protocol with CR-008) for browser uploads with presigned URLs: PUT, GET,
 * DELETE and CORS, bytes kept as-is.
 */
const objects = new Map<string, Buffer>();

async function handleStorage(req: IncomingMessage, res: ServerResponse, url: URL) {
  const cors = {
    'access-control-allow-origin': req.headers.origin ?? '*',
    'access-control-allow-methods': 'PUT, GET, DELETE',
    'access-control-allow-headers': 'content-type',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  const key = url.pathname;
  // ListObjectsV2 on the bucket (delete everything, slice 9): keys relative to the bucket.
  if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
    const bucket = `${key.replace(/\/+$/, '')}/`;
    const prefix = url.searchParams.get('prefix') ?? '';
    const keys = [...objects.keys()]
      .filter((k) => k.startsWith(bucket))
      .map((k) => decodeURIComponent(k.slice(bucket.length)))
      .filter((k) => k.startsWith(prefix));
    const xml = `<ListBucketResult>${keys.map((k) => `<Contents><Key>${k.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</Key></Contents>`).join('')}<IsTruncated>false</IsTruncated></ListBucketResult>`;
    res.writeHead(200, { ...cors, 'content-type': 'application/xml' });
    return res.end(xml);
  }
  if (req.method === 'PUT') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    objects.set(key, Buffer.concat(chunks));
    res.writeHead(200, cors);
    return res.end();
  }
  if (req.method === 'DELETE') {
    objects.delete(key);
    res.writeHead(204, cors);
    return res.end();
  }
  const body = objects.get(key);
  if (!body) {
    res.writeHead(404, cors);
    return res.end();
  }
  // CR-037: a player asks for ranges, and the size of a file comes from the headers.
  const type = url.searchParams.get('response-content-type') ?? 'application/octet-stream';
  const range = /^bytes=(\d+)-(\d*)$/u.exec(req.headers.range ?? '');
  const from = Number(range?.[1] ?? 0);
  const to = Math.min(Number(range?.[2] || body.length - 1), body.length - 1);
  if (range && from >= body.length) {
    res.writeHead(416, { ...cors, 'content-range': `bytes */${body.length}` });
    return res.end();
  }
  res.writeHead(range ? 206 : 200, {
    ...cors,
    'content-type': type,
    'accept-ranges': 'bytes',
    'content-length': to - from + 1,
    ...(range ? { 'content-range': `bytes ${from}-${to}/${body.length}` } : {}),
  });
  return res.end(req.method === 'HEAD' ? undefined : body.subarray(from, to + 1));
}

async function main() {
  const db = await startDatabase();

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      // Slice 9: objects stored for an account (delete everything removes them all).
      if (url.pathname === '/__test/storage') {
        // Without an account: every stored object of the customers (one owner in the e2e stack). The training files of the
        // platform's agents belong to no customer (CR-023).
        const account = url.searchParams.get('account');
        const keys = [...objects.keys()].filter((k) => !k.includes('/platform-agents/'));
        return send(res, 200, {
          count: account ? keys.filter((k) => k.includes(`/${account}/`)).length : keys.length,
        });
      }
      // CR-017 B3 (TC-358): the owner's password set directly at the fake identity provider, as an operator would
      // in the dashboard (a password shorter than 8 characters cannot be chosen in the app).
      if (url.pathname === '/__test/password' && req.method === 'POST') {
        const owner = [...users.values()].find((u) => u.email === E2E.ownerEmail);
        const { password } = JSON.parse(await readBody(req)) as { password: string };
        if (!owner || typeof password !== 'string') return send(res, 400, {});
        owner.password = password;
        return send(res, 200, {});
      }
      if (url.pathname === '/__test/password-save' && req.method === 'POST') {
        const { mode } = JSON.parse(await readBody(req)) as { mode: string };
        if (mode !== 'normal' && mode !== 'refuse' && mode !== 'silent') return send(res, 400, {});
        passwordSaveMode = mode;
        return send(res, 200, {});
      }
      if (url.pathname === '/__test/totp') {
        const owner = [...users.values()].find((u) => u.email === E2E.ownerEmail);
        const factor = owner?.factors.find((f) => f.status === 'verified');
        return factor ? send(res, 200, { code: totp(factor.secret, new Date()) }) : send(res, 404, {});
      }
      if (url.pathname === '/__test/kb-item' && req.method === 'POST') {
        const slug = url.searchParams.get('slug') ?? '';
        // One statement (the deferred RULE-017 check runs at its end); no explicit transaction on the shared
        // PGlite instance, which the app also uses through the socket server.
        const inserted = await seed.query(
          `with g as (select set_config('msq.kb_owner_action', 'on', true) as owner_action), -- RULE-016
                a as (select id, account_id from public.agent, g where slug = $1 and g.owner_action = 'on'),
                k as (insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, content_hash)
                      select a.account_id, m.user_id, 'E2E fact for ' || $1, 'agents', 'manual', $2
                      from a join public.membership m
                        on m.account_id = a.account_id and m.role = 'owner' and m.state = 'active'
                      returning id, account_id)
           insert into public.kb_item_agent (account_id, kb_item_id, agent_id)
           select k.account_id, k.id, a.id from k, a returning kb_item_id`,
          [slug, randomUUID()],
        );
        if (inserted.rows.length === 0) return send(res, 404, {});
        return send(res, 201, {});
      }
      // Slice 8: the owner's Telegram (user 424242). Messages the bot sent, and updates posted to the app's webhook
      // with the secret token, as Telegram would.
      if (url.pathname === '/__test/telegram') return send(res, 200, { messages: telegramBot.messages });
      if (url.pathname === '/__test/telegram/update' && req.method === 'POST') {
        const input = JSON.parse(await readBody(req)) as { text?: string; data?: string; from?: number };
        const from = input.from ?? 424242;
        updateId += 1;
        const user = {
          id: from,
          is_bot: false,
          first_name: 'Owner',
          username: 'e2e_owner',
          language_code: 'en',
        };
        const update = input.data
          ? {
              update_id: updateId,
              callback_query: {
                id: `cb${updateId}`,
                from: user,
                message: { message_id: updateId, chat: { id: from, type: 'private' } },
                data: input.data,
              },
            }
          : {
              update_id: updateId,
              message: {
                message_id: updateId,
                from: user,
                chat: { id: from, type: 'private' },
                text: input.text,
              },
            };
        const answer = await fetch(`http://127.0.0.1:${E2E.appPort}/api/v1/channels/telegram/webhook`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-telegram-bot-api-secret-token': process.env.TELEGRAM_WEBHOOK_SECRET ?? '',
          },
          body: JSON.stringify(update),
        });
        return send(res, 200, { status: answer.status });
      }
      // CR-036: what the app sent to Teams, and a message of a person there, signed as Microsoft's service does.
      if (url.pathname === '/__test/teams') return send(res, 200, { texts: teamsBot.texts });
      if (url.pathname === '/__test/teams/message' && req.method === 'POST') {
        const { text } = JSON.parse(await readBody(req)) as { text: string };
        const now = new Date();
        const answer = await fetch(`http://127.0.0.1:${E2E.appPort}/api/v1/channels/teams/webhook`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${await teamsBot.token({ now })}`,
          },
          body: JSON.stringify(teamsActivity({ at: now, id: `e2e-${now.getTime()}`, text })),
        });
        return send(res, 200, { status: answer.status });
      }
      if (url.pathname === '/__test/calendar' && req.method === 'POST') {
        const { provider, events, files } = JSON.parse(await readBody(req)) as {
          provider: FakeProvider;
          events?: FakeEvent[];
          files?: (Omit<FakeFile, 'bytes'> & { text?: string })[];
        };
        if (files)
          calendars[provider].files = files.map(({ text, ...file }) => ({
            ...file,
            ...(text === undefined ? {} : { bytes: Buffer.from(text) }),
          }));
        if (events) calendars[provider].events = events;
        return send(res, 200, { events: calendars[provider].events });
      }
      if (url.pathname === '/__test/mail-plan' && req.method === 'POST') {
        const { on } = JSON.parse(await readBody(req)) as { on?: boolean };
        if (on !== undefined)
          await seed.query(
            `update platform.plan set app_mail = $1 where not (kind = 'trial' and account_type = 'organization')`,
            [on],
          );
        return send(res, 200, { sent: calendars.microsoft.changes });
      }
      if (url.pathname === '/__test/old-notice' && req.method === 'POST') {
        await seed.query(`delete from public.data_transfer_ack where notice_version = 1`);
        await seed.query(`update public.data_transfer_ack set notice_version = 1 where notice_version = 2`);
        return send(res, 200, {});
      }
      if (url.pathname === '/__test/app-card' && req.method === 'POST') {
        // CR-035: what the tool `prepare_event` stores under the last answer of a conversation; the fake model calls no tools.
        const card = JSON.parse(await readBody(req)) as {
          threadId: string;
          kind: string;
          payload: unknown;
          before: unknown;
        };
        const { rows } = await seed.query(
          `insert into public.app_action (account_id, owner_user_id, connection_id, message_id, kind, payload, before, expires_at)
           select c.account_id, c.owner_user_id, c.id, m.id, $2, $3::text::jsonb, $4::text::jsonb, now() + interval '1 day'
           from public.message m join public.app_connection c on c.account_id = m.account_id
           where m.thread_id = $1 and m.author_type = 'agent' order by m.created_at desc limit 1 returning id`,
          [
            card.threadId,
            card.kind,
            JSON.stringify(card.payload),
            card.before ? JSON.stringify(card.before) : null,
          ],
        );
        return send(res, rows.length ? 201 : 404, {});
      }
      if (url.pathname === '/__test/emails')
        return send(res, 200, { subjects: emails.map((e) => e.subject) });
      // CR-017: the newest e-mailed one-time code NOT yet handed out (the fake mailbox is the only place a test can
      // read it). Each mail is returned once, so a test never reuses a stale code; 404 until a new one arrives.
      if (url.pathname === '/__test/email-code') {
        const index = emails.findLastIndex((e) => /\b[0-9]{6}\b/.test(e.text) && /code/i.test(e.subject));
        if (index < 0 || index <= lastHandedCodeMail) return send(res, 404, {});
        const mail = emails[index]!;
        lastHandedCodeMail = index;
        return send(res, 200, { code: /\b([0-9]{6})\b/.exec(mail.text)![1], subject: mail.subject });
      }
      // CR-020 C2b: the newest mail to one address (the link of an invitation).
      if (url.pathname === '/__test/mail') {
        const to = url.searchParams.get('to');
        const mail = emails.findLast((e) => e.to.includes(to ?? ''));
        return mail ? send(res, 200, { subject: mail.subject, text: mail.text }) : send(res, 404, {});
      }
      // CR-020 C3 (US-130): the platform owner's set-up link, as he makes it in the SQL editor; his row gets the id the
      // app is configured with.
      if (url.pathname === '/__test/staff-link' && req.method === 'POST') {
        await seed.query(
          `insert into platform.staff (id, email_norm, role)
           select $1, $2, 'platform_owner' from (select set_config('msq.platform_owner_change', 'on', true) as v) c
           where c.v = 'on' on conflict do nothing`,
          [E2E.platformOwnerId, E2E.platformOwnerEmail],
        );
        const link = await seed.query<{ setup_path: string }>(
          `select setup_path from platform.owner_setup_link($1)`,
          [E2E.platformOwnerEmail],
        );
        return send(res, 200, { path: link.rows[0]!.setup_path });
      }
      if (url.pathname === '/__test/staff-audit') {
        const log = await seed.query<{ action: string }>(
          `select action from platform.staff_audit order by at, id`,
        );
        return send(res, 200, { actions: log.rows.map((r) => r.action) });
      }
      // CR-021 (RULE-138): a team exists only after its payment, which is not built yet. A waiting organization for a person,
      // next to the personal account, or `instead` of it (somebody who has only a team).
      if (url.pathname === '/__test/organization' && req.method === 'POST') {
        const { email, name, instead } = JSON.parse(await readBody(req)) as {
          email: string;
          name: string;
          instead?: boolean;
        };
        if (instead) {
          const mine = `(select m.account_id from public.membership m join identity.login l using (user_id)
                         where l.email_norm = $1 and m.account_type = 'individual')`;
          await seed.query(`delete from public.account_subscription where account_id in ${mine}`, [email]);
          await seed.query(
            `update public.account set type = 'organization', name = $2, state = 'read_only', activated_at = null
             where id in ${mine}`,
            [email, name],
          );
          await seed.query(
            `update public.membership set account_type = 'organization' where account_id in ${mine}`,
            [email],
          );
        } else {
          await seed.query(
            `with a as (insert into public.account (name, type, region, state) values ($2, 'organization', 'eu', 'read_only')
                        returning id),
                  m as (insert into public.membership (account_id, user_id, role, account_type)
                        select a.id, l.user_id, 'owner', 'organization' from a, identity.login l where l.email_norm = $1)
             insert into public.owner_settings (account_id, ui_language) select a.id, 'en' from a`,
            [email, name],
          );
        }
        return send(res, 200, { ok: true });
      }
      // CR-020 C2b: a test that is not about the admin portal activates an account by hand.
      if (url.pathname === '/__test/activate' && req.method === 'POST') {
        const { organization } = JSON.parse(await readBody(req)) as { organization: string };
        await seed.query(
          `update public.account set state = 'active', activated_at = now() where name = $1 and state = 'read_only'`,
          [organization],
        );
        return send(res, 200, { ok: true });
      }
      // CR-017 test harness: forget the owner's e-mailed-code history (ops.auth_email_code) so the RULE-090 limits
      // (60 s resend, 5 per hour) of earlier specs do not starve later ones. Test-only (this fake stack only); the
      // app's limits are untouched. The e2e app runs on the real clock, so there is no clock to move.
      if (url.pathname === '/__test/email-codes' && req.method === 'DELETE') {
        await seed.query(`delete from ops.auth_email_code`);
        // All specs come from one address: the sign-ins and codes of earlier specs do not count for the next one either.
        await seed.query(`delete from ops.rate_limit_bucket where key like 'ip:%'`);
        lastHandedCodeMail = emails.length - 1; // codes e-mailed before this point are stale
        return send(res, 200, {});
      }
      if (url.pathname === '/__test/broadcasts') {
        const topic = url.searchParams.get('topic');
        return send(res, 200, { count: broadcasts.filter((b) => !topic || b.topic === topic).length });
      }
      // CR-012 build PR 3 (TC-270..TC-273): metered AI use and security activity of a past month, seeded for the
      // Usage sorting, filters and chart and the activity filters; marked so DELETE removes exactly these rows.
      if (url.pathname === '/__test/usage' && req.method === 'POST') {
        const input = JSON.parse(await readBody(req)) as {
          rows: {
            slug: string | null;
            model: string;
            at: string;
            micros: number;
            tokensIn: number;
            tokensOut: number;
          }[];
        };
        for (const row of input.rows) {
          await seed.query(
            `insert into public.ai_usage (account_id, agent_id, job_kind, model_id, tokens_in, tokens_out,
               cost_micros_usd, usage_month, created_at)
             select acc.id, (select id from public.agent where account_id = acc.id and slug = $1), 'e2e_seed', $2, $3,
                    $4, $5, date_trunc('month', $6::timestamptz at time zone 'UTC')::date, $6::timestamptz
             from (select id from public.account order by created_at limit 1) acc`,
            [row.slug, row.model, row.tokensIn, row.tokensOut, row.micros, row.at],
          );
        }
        return send(res, 201, {});
      }
      if (url.pathname === '/__test/usage' && req.method === 'DELETE') {
        await seed.query(`delete from public.ai_usage where job_kind = 'e2e_seed'`);
        return send(res, 200, {});
      }
      if (url.pathname === '/__test/activity' && req.method === 'POST') {
        const input = JSON.parse(await readBody(req)) as { entries: { event: string; at: string }[] };
        for (const entry of input.entries) {
          await seed.query(
            `insert into public.activity_log (account_id, event, user_agent, created_at)
             select id, $1, 'E2E seeded entry', $2::timestamptz from public.account order by created_at limit 1`,
            [entry.event, entry.at],
          );
        }
        return send(res, 201, {});
      }
      if (url.pathname === '/__test/activity' && req.method === 'DELETE') {
        await seed.query(`delete from public.activity_log where user_agent = 'E2E seeded entry'`);
        return send(res, 200, {});
      }
      // CR-016 (DEF-038, TC-319, TC-320): unread notifications created while a page is open, marked so DELETE removes
      // exactly these rows. POST {count, title?} inserts them for the first account, as a job would.
      if (url.pathname === '/__test/notification' && req.method === 'POST') {
        const input = JSON.parse(await readBody(req)) as { count?: number; title?: string };
        for (let i = 0; i < (input.count ?? 1); i++) {
          await seed.query(
            `insert into public.notification (account_id, owner_user_id, type, title, body, source_type)
             select a.id, m.user_id, 'reminder', $1, 'E2E seeded notification', 'e2e_seed'
             from public.account a
             join public.membership m on m.account_id = a.id and m.role = 'owner' and m.state = 'active'
             order by a.created_at limit 1`,
            [`${input.title ?? 'E2E reminder'} ${i + 1}`],
          );
        }
        return send(res, 201, {});
      }
      if (url.pathname === '/__test/notification' && req.method === 'DELETE') {
        await seed.query(`delete from public.notification where source_type = 'e2e_seed'`);
        return send(res, 200, {});
      }
      if (url.pathname === '/__test/kb-summary') {
        const r = await seed.query<{ items: number; trashed: number }>(
          `select count(*) filter (where k.trashed_at is null)::int as items,
                  (select count(*)::int from public.kb_item where trashed_at is not null) as trashed
           from public.kb_item k join public.kb_item_agent ka on ka.kb_item_id = k.id
           join public.agent a on a.id = ka.agent_id where a.slug = $1`,
          [url.searchParams.get('slug') ?? ''],
        );
        return send(res, 200, r.rows[0] ?? { items: 0, trashed: 0 });
      }
      if (url.pathname === '/turnstile/v0/siteverify' && req.method === 'POST') {
        const { response } = JSON.parse(await readBody(req)) as { response?: string };
        const good = Boolean(response?.startsWith('e2e-good')) && !usedBotTokens.has(response!);
        if (good) usedBotTokens.add(response!);
        return send(
          res,
          200,
          good
            ? { success: true, action: 'sign_up' }
            : { success: false, 'error-codes': ['invalid-input-response'] },
        );
      }
      if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url);
      // R2 (default) or Supabase Storage's S3 path (CR-008, E2E_STORAGE_PROVIDER=supabase): same fake.
      if (url.pathname.startsWith('/r2/') || url.pathname.startsWith('/storage/v1/s3/')) {
        return await handleStorage(req, res, url);
      }
      if (/^\/(ms|google)-apps\/.*(\/authorize|\/v2\/auth)$/u.test(url.pathname)) {
        // The person allows the access at Microsoft or Google: back with a code and our one-time state.
        const back = new URL(url.searchParams.get('redirect_uri') ?? '');
        back.searchParams.set('code', 'good-code');
        back.searchParams.set('state', url.searchParams.get('state') ?? '');
        if (url.searchParams.has('trigger_onepick')) back.searchParams.set('picked_file_ids', PICKED);
        res.writeHead(302, { location: back.toString() });
        return res.end();
      }
      if (url.pathname === '/openrouter/auth') {
        // Simulates the owner approving on OpenRouter: back to the callback with a code.
        const callback = new URL(url.searchParams.get('callback_url') ?? '');
        callback.searchParams.set('code', 'good-code');
        res.writeHead(302, { location: callback.toString() });
        return res.end();
      }
      if (req.method === 'POST' && url.pathname.endsWith('/audio/transcriptions')) {
        // Speech-to-text (slice 6): multipart body read as bytes and parsed like the provider would.
        const raw: Buffer[] = [];
        for await (const chunk of req) raw.push(chunk as Buffer);
        const form = await new Request('http://fake.test/', {
          method: 'POST',
          headers: { 'content-type': String(req.headers['content-type'] ?? '') },
          body: Buffer.concat(raw),
        }).formData();
        const answer = await transcriptionResponse(
          new Headers({ authorization: String(req.headers.authorization ?? '') }),
          form,
        );
        return send(res, answer.status, await answer.json());
      }
      const body = req.method === 'GET' ? null : await readBody(req);
      const headers = new Headers(
        Object.entries(req.headers).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])) as [
          string,
          string,
        ][],
      );
      const upstream = upstreamResponse(url.toString(), req.method ?? 'GET', headers, body);
      res.writeHead(upstream.status, {
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
        ...(upstream.headers.has('location') ? { location: upstream.headers.get('location')! } : {}),
      });
      if (!upstream.body) return res.end();
      // Stream the body as it is produced (server-sent events for replies); a broken stream drops the socket.
      const reader = upstream.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        return res.end();
      } catch {
        return res.destroy();
      }
    } catch (error) {
      // Test harness only: say why a fixture failed (the message is the database's or the fake's own).
      process.stderr.write(`[fake-stack] ${req.method} ${req.url} ${(error as Error).message}\n`);
      return send(res, 500, { error: 'fake stack error' });
    }
  });
  await new Promise<void>((resolve) => server.listen(E2E.upstreamPort, '127.0.0.1', resolve));

  // Seed the owner through the real owner-setup code, with the fake Auth admin endpoint.
  const admin = {
    async createUser(email: string, password: string) {
      const id = randomUUID();
      users.set(id, { id, email: email.toLowerCase(), password, factors: [] });
      // Created with email_confirm, as scripts/create-owner.ts does: a verified address (RULE-046).
      await seed.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [
        id,
        email,
      ]);
      return { userId: id };
    },
  };
  await createOwner(pgliteDb(db), admin, {
    email: E2E.ownerEmail,
    password: E2E.ownerPassword,
    accountName: 'E2E owner',
    uiLanguage: 'en',
  });
  process.stdout.write(`fake stack ready: db ${E2E.dbPort}, upstream ${E2E.upstreamPort}\n`);
  startTicks();
}

/** pg_cron stand-in: a signed tick every second once the app answers (errors before that are ignored). */
function startTicks(): void {
  const secret = process.env.JOB_HMAC_SECRET;
  if (!secret) return;
  const url = `http://127.0.0.1:${E2E.appPort}/api/v1/internal/jobs/tick`;
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    void fetch(url, { method: 'POST', headers: signedHeaders(secret, '{}', new Date()), body: '{}' })
      .catch(() => undefined)
      .finally(() => {
        running = false;
      });
  }, 1_000).unref();
}

void main();
