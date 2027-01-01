import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { setContainerForTests } from '@/app/_server/container';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';

import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedAccount, type SeededAccount } from './support/db';
import { accountTables, seedEveryArea } from './support/slice9';

/**
 * CR-020 slice C1, TC-444 (US-119, FR-137, NFR-032, RULE-118, EC-207): every customer API route, called by a member
 * of account B with the identifiers of account A's items, answers without a 2xx and without any of A's data, and A's
 * rows are byte-for-byte unchanged afterwards. The route list is read from `src/app/api/v1` at run time: a new route
 * with a path parameter that has no case below fails this test (the build fails, as TC-444 requires).
 */

const API_DIR = path.resolve(import.meta.dirname, '../../src/app/api/v1');

/** Login-level, internal and provider routes: no account ids in the path (covered by their own tests). */
const NOT_ACCOUNT_ROUTES = [
  /^\/auth\//u,
  /^\/internal\//u,
  /^\/webhooks\//u,
  /^\/health$/u,
  /\/webhook$/u,
  /^\/invitations\//u,
];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** Which of account A's tables each path parameter names (by route prefix where one name has two meanings). */
const PARAM_TABLES: Record<string, string | ((route: string) => string)> = {
  agentId: 'public.agent',
  connectionId: 'public.ai_connection',
  linkId: 'public.channel_link',
  reportId: 'public.daily_report',
  documentId: 'public.document',
  kbItemId: 'public.kb_item',
  proposalId: 'public.proposal',
  meetingId: 'public.meeting',
  messageId: 'public.message',
  noteId: 'public.note',
  notificationId: 'public.notification',
  exportId: 'public.export_job',
  reminderId: 'public.reminder',
  taskId: (route) => (route.startsWith('/scheduled-tasks/') ? 'public.scheduled_task' : 'public.task'),
  threadId: 'public.thread',
  turnId: 'public.chat_turn',
  itemId: 'public.note',
  invitationId: 'public.invitation',
  placeId: 'public.account_place',
  memoryId: 'public.agent_memory',
  actionId: 'public.app_action',
  cardId: 'public.app_action',
  id: 'public.app_connection',
};
const PARAM_LITERALS: Record<string, string> = {
  seq: '0',
  itemType: 'note',
  role: 'primary',
  // CR-023: rows of the platform, not of an account.
  versionId: randomUUID(),
  catalogueAgentId: randomUUID(),
  knowledgeId: randomUUID(),
  planId: randomUUID(),
  staffId: randomUUID(),
  version: '1',
};
/** Members are named by their login id, which is no row of an account's table. */
const OWNER_PARAM = 'userId';
/** CR-020 C3: the staff routes take the account itself; a customer session opens none of them. */
const ACCOUNT_PARAM = 'accountId';

/** Valid bodies, so that a write reaches the ownership check instead of stopping at validation. */
const BODIES: Record<string, unknown> = {
  'PATCH /agents/[agentId]': { enabled: false },
  'PATCH /apps/[id]': { inToday: false },
  'POST /apps/[id]/files/import': { fileId: 'file-1', purpose: 'knowledge' },
  'POST /apps/[id]/files/window': { place: 'knowledge' },
  'PATCH /app-actions/[actionId]': { version: 1, scope: 'one' },
  'POST /app-actions/[actionId]/confirm': { version: 1 },
  'POST /day-cards/[cardId]/confirm': {},
  'PUT /agents/[agentId]/colour': { colour: 'lime' },
  'POST /agents/[agentId]/instruction-versions': { text: 'Hijacked instructions' },
  'PATCH /account/members/[userId]': { role: 'member' },
  'PATCH /account/places/[placeId]': { tokenLimit: 1 },
  'PUT /account/agents/[agentId]/availability': { mode: 'all' },
  'PUT /account/agents/[agentId]/web-search': { mode: 'off' },
  'PATCH /ai/connections/[connectionId]': { label: 'Hijacked' },
  'PUT /documents/[documentId]/access': { scope: 'shared' },
  'PUT /documents/[documentId]/sharing': { scope: 'private' },
  'PUT /kb/items/[kbItemId]/sharing': { scope: 'private' },
  'PATCH /kb/items/[kbItemId]': { title: 'Hijacked' },
  'PATCH /memories/[memoryId]': { content: 'Hijacked' },
  'POST /kb/proposals/[proposalId]/answer': { choice: 'keep_both' },
  'POST /kb/proposals/[proposalId]/decision': { decision: 'reject' },
  'PATCH /meetings/[meetingId]': { title: 'Hijacked' },
  'POST /meetings/[meetingId]/chunks/upload-url': { seq: 0, sizeBytes: 1000, durationSeconds: 10 },
  'POST /meetings/[meetingId]/people': new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), // a JPEG
  'POST /meetings/[meetingId]/finish': { reason: 'stopped' },
  'PUT /meetings/[meetingId]/mom': {
    status: 'saved',
    title: 'Hijacked',
    participants: [],
    topics: [],
    decisions: [],
    actionItems: [],
    openIssues: [],
    language: 'en',
  },
  'POST /meetings/[meetingId]/mom/tasks': { actionItemIndexes: [0] },
  'PUT /messages/[messageId]/rating': { rating: 'good' },
  'PATCH /reminders/[reminderId]': { text: 'Hijacked' },
  'POST /reminders/[reminderId]/actions': { action: 'done' },
  'PATCH /scheduled-tasks/[taskId]': { topic: 'Hijacked' },
  'PATCH /tasks/[taskId]': { title: 'Hijacked' },
  'PATCH /threads/[threadId]': { title: 'Hijacked' },
  'POST /threads/[threadId]/messages': { content: 'Hijack' },
};

function routeFiles(dir = API_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? routeFiles(path.join(dir, e.name))
      : e.name === 'route.ts'
        ? [path.join(dir, e.name)]
        : [],
  );
}

/** `/notes/[noteId]` for `src/app/api/v1/notes/[noteId]/route.ts`. */
const routeOf = (file: string) => `/${path.relative(API_DIR, path.dirname(file)).split(path.sep).join('/')}`;

describe('US-119 TC-444 two-account sweep over every customer API route (NFR-032, RULE-118, EC-207)', () => {
  let app: TestApp;
  let attacker: SeededAccount;
  let cookie: string;
  const victimIds = new Map<string, string>();

  /** A fingerprint of every row of account A in every table with an account id. */
  async function snapshot(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const t of await accountTables(app)) {
      const [row] = await app.db.query<{ h: string }>(
        `select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from ${t} x where account_id = $1`,
        [app.owner.accountId],
      );
      out[t] = row!.h;
    }
    return out;
  }

  async function victimId(table: string): Promise<string> {
    const hit = victimIds.get(table);
    if (hit) return hit;
    const [row] = await app.db.query<{ id: string }>(
      `select id from ${table} where account_id = $1 order by created_at desc limit 1`,
      [app.owner.accountId],
    );
    if (!row) throw new Error(`seed account A with a row in ${table} for the sweep`);
    victimIds.set(table, row.id);
    return row.id;
  }

  /** Calls one route as account B and checks the answer holds nothing of account A. */
  async function callAsAttacker(
    route: string,
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ status: number; text: string }> {
    await app.db.query('delete from ops.rate_limit_bucket'); // the sweep makes more calls than the per-minute limit
    const mod = (await import(path.join(API_DIR, route, 'route.ts'))) as Record<string, unknown>;
    const handler = mod[method] as Parameters<typeof call>[0];
    const request = apiRequest(method, url, {
      cookie,
      body: method === 'GET' || method === 'DELETE' ? undefined : (body ?? {}),
      headers: { 'idempotency-key': randomUUID(), 'x-account-id': attacker.accountId },
    });
    if (body instanceof Uint8Array) request.headers.set('content-type', 'image/jpeg');
    const sentRequest =
      body instanceof Uint8Array
        ? new Request(request.url, { method, headers: request.headers, body: new Uint8Array(body) })
        : request;
    const res = await call(handler, sentRequest, pathParams(route, url));
    const text = await res.text();
    // An id the caller sent itself may be echoed back (e.g. "not_found" per item); any other id of A is a leak.
    const sent = JSON.stringify(body ?? {});
    for (const id of [app.owner.accountId, app.owner.userId, ...victimIds.values()].filter(
      (v) => !sent.includes(v),
    )) {
      expect(text.includes(id), `${method} ${url} leaks an id of account A`).toBe(false);
    }
    return { status: res.status, text };
  }

  function pathParams(route: string, url: string): Record<string, string> {
    const r = route.split('/');
    const u = url.split('/');
    const out: Record<string, string> = {};
    r.forEach((seg, i) => {
      const m = /^\[([a-zA-Z]+)\]$/u.exec(seg);
      if (m) out[m[1]!] = u[i]!;
    });
    return out;
  }

  beforeAll(async () => {
    app = await createTestApp();
    await seedEveryArea(app);
    attacker = await seedAccount(app.pg, 'Attacker', 'attacker@example.test');
    // CR-020 C2b: both are organizations, so the member and invitation routes reach their look-up.
    await app.db.query(`update public.account set type = 'organization', name = coalesce(name, 'Org')`);
    await app.db.query(`update public.membership set account_type = 'organization'`);
    await app.db.query(
      `insert into public.invitation (account_id, email_norm, role, token_hash, invited_by, created_at, expires_at)
       values ($1, 'invited@example.test', 'member', $2, $3, $4, $4::timestamptz + interval '72 hours')`,
      [app.owner.accountId, sha256Hex(randomUUID()), app.owner.userId, app.clock.now()],
    );
    const token = randomUUID() + randomUUID();
    await app.db.query(
      `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
       values ($1, $2, $3, $4, $4)`,
      [attacker.accountId, attacker.userId, sha256Hex(token), app.clock.now()],
    );
    cookie = `${SESSION_COOKIE}=${token}`;
    setContainerForTests(app.container);
  }, 180_000);
  afterAll(async () => app.close());

  it('US-119 TC-444 every route with an id of account A answers without 2xx or data, and A is unchanged', async () => {
    const before = await snapshot();
    const answers: string[] = [];
    const routes = routeFiles()
      .map(routeOf)
      .filter((r) => r.includes('[') && !NOT_ACCOUNT_ROUTES.some((re) => re.test(r)))
      .sort();
    expect(routes.length).toBeGreaterThan(30);
    for (const route of routes) {
      const segments = await Promise.all(
        route.split('/').map(async (seg) => {
          const m = /^\[([a-zA-Z]+)\]$/u.exec(seg);
          if (!m) return seg;
          const name = m[1]!;
          if (name === OWNER_PARAM) return app.owner.userId;
          if (name === ACCOUNT_PARAM) return app.owner.accountId;
          if (PARAM_LITERALS[name]) return PARAM_LITERALS[name];
          const table = PARAM_TABLES[name];
          if (!table) throw new Error(`TC-444: add a case for path parameter "${name}" of ${route}`);
          return victimId(typeof table === 'function' ? table(route) : table);
        }),
      );
      const url = segments.join('/');
      const mod = (await import(path.join(API_DIR, route, 'route.ts'))) as Record<string, unknown>;
      for (const method of METHODS.filter((m) => typeof mod[m] === 'function')) {
        const { status } = await callAsAttacker(route, method, url, BODIES[`${method} ${route}`]);
        answers.push(`${method} ${route} ${status}`);
        expect(status >= 200 && status < 300, `${method} ${route} answered ${status}`).toBe(false);
        expect(status, `${method} ${route}`).not.toBe(429);
        expect(status, `${method} ${route}`).not.toBe(500);
      }
    }
    expect(answers.length).toBeGreaterThan(50);
    // The sweep reaches the ownership check: every answer is 404, except deletions that ask for a fresh
    // re-authentication first (`403 REAUTH_REQUIRED`, checked before any look-up), the agent routes that belong to the
    // catalogue (403 for everybody, RULE-114), and the staff routes, which do not know a customer session at all
    // (CR-020 C3, ADR-042).
    expect(answers.filter((a) => !a.endsWith(' 404'))).toEqual([
      'POST /admin/accounts/[accountId]/add-ons 401',
      'GET /admin/accounts/[accountId]/agents 401',
      'POST /admin/accounts/[accountId]/agents/swap 401',
      'PUT /admin/accounts/[accountId]/discount 401',
      'DELETE /admin/accounts/[accountId]/discount 401',
      'PUT /admin/accounts/[accountId]/subscription 401',
      'PUT /admin/ai-connections/[role] 401',
      'DELETE /admin/ai-connections/[role] 401',
      'POST /admin/ai-connections/[role]/test 401',
      'GET /admin/catalogue/agents/[catalogueAgentId] 401',
      'PATCH /admin/catalogue/agents/[catalogueAgentId] 401',
      'DELETE /admin/catalogue/agents/[catalogueAgentId] 401',
      'PUT /admin/catalogue/agents/[catalogueAgentId]/accounts 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/knowledge/[knowledgeId]/complete 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/knowledge/[knowledgeId]/withdraw 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/versions 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/versions/[version]/knowledge 401',
      'DELETE /admin/catalogue/agents/[catalogueAgentId]/versions/[version]/knowledge/[knowledgeId] 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/versions/[version]/language-check 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/versions/[version]/publish 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/versions/[version]/reject 401',
      'POST /admin/catalogue/agents/[catalogueAgentId]/versions/[version]/test 401',
      'POST /admin/logins/[userId]/state 401',
      'PATCH /admin/plans/[planId] 401',
      'PATCH /admin/staff/[staffId] 401',
      'DELETE /admin/staff/[staffId] 401',
      'POST /admin/staff/[staffId]/authenticator-reset 401',
      'DELETE /agents/[agentId] 403',
      'GET /agents/[agentId]/instruction-versions 403',
      'POST /agents/[agentId]/instruction-versions 403',
      'POST /agents/[agentId]/instruction-versions/[versionId]/restore 403',
      'DELETE /ai/connections/[connectionId] 403',
      'GET /apps/[id]/callback 400', // `id` is the name of a provider here
      'POST /apps/[id]/start 403',
      'DELETE /channels/[linkId] 403',
      'GET /staff/accounts/[accountId] 401',
      'GET /staff/accounts/[accountId]/agent-usage 401',
      'PUT /staff/accounts/[accountId]/limits 401',
      'GET /staff/accounts/[accountId]/members 401',
      'POST /staff/accounts/[accountId]/state 401',
      'GET /staff/knowledge/documents/[documentId] 401',
      'GET /staff/knowledge/items/[itemId] 401',
    ]);
    expect(await snapshot()).toEqual(before);
  }, 180_000);

  it('US-119 TC-444 ids of account A in a body or a query change and show nothing', async () => {
    const before = await snapshot();
    const thread = await victimId('public.thread');
    const document = await victimId('public.document');
    const proposal = await victimId('public.proposal');
    const report = await victimId('public.daily_report');
    const connection = await victimId('public.ai_connection');
    // Bodies and queries that carry ids: a 2xx may be right here (nothing matched), so the checks are "no data of
    // account A in the answer" and "account A unchanged".
    const cases: [string, string, string, unknown?][] = [
      ['/trash/restore', 'POST', '/trash/restore', { items: [{ type: 'thread', id: thread }] }],
      ['/trash/delete', 'POST', '/trash/delete', { items: [{ type: 'thread', id: thread }] }],
      ['/kb/items/from-document', 'POST', '/kb/items/from-document', { documentId: document }],
      [
        '/kb/proposals/bulk-decision',
        'POST',
        '/kb/proposals/bulk-decision',
        { decision: 'accept_all', proposalIds: [proposal] },
      ],
      [
        '/kb/proposals/bulk-decision',
        'POST',
        '/kb/proposals/bulk-decision',
        { decision: 'reject_all', dailyReportId: report },
      ],
      ['/kb/proposals', 'GET', `/kb/proposals?dailyReportId=${report}`],
      ['/kb/items', 'GET', `/kb/items?page=1&documentId=${document}`],
      ['/daily-reports/trash', 'POST', '/daily-reports/trash', { ids: [report] }],
      ['/daily-reports/export', 'GET', `/daily-reports/export?ids=${report}`],
      ['/ai/models', 'GET', `/ai/models?connectionId=${connection}`],
    ];
    for (const [route, method, url, body] of cases) {
      const { status, text } = await callAsAttacker(route, method, url, body);
      expect(status, `${method} ${url}`).not.toBe(500);
      if (route === '/trash/restore')
        expect(JSON.parse(text)).toMatchObject({ restored: 0, results: [{ status: 'not_found' }] });
      if (route === '/trash/delete')
        expect(JSON.parse(text)).toMatchObject({ deleted: 0, results: [{ status: 'not_found' }] });
    }
    expect(await snapshot()).toEqual(before);
  });

  it('US-119 TC-445 every list and summary route of account B shows none of account A’s data', async () => {
    for (const t of [
      'public.thread',
      'public.note',
      'public.task',
      'public.kb_item',
      'public.document',
      'public.meeting',
      'public.reminder',
      'public.notification',
      'public.daily_report',
      'public.proposal',
      'public.scheduled_task',
    ]) {
      await victimId(t);
    }
    const routes = routeFiles()
      .map(routeOf)
      .filter((r) => !r.includes('[') && !NOT_ACCOUNT_ROUTES.some((re) => re.test(r)))
      .sort();
    let checked = 0;
    for (const route of routes) {
      const mod = (await import(path.join(API_DIR, route, 'route.ts'))) as Record<string, unknown>;
      if (typeof mod.GET !== 'function') continue;
      const { status } = await callAsAttacker(route, 'GET', route);
      expect(status, `GET ${route}`).not.toBe(500);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});
