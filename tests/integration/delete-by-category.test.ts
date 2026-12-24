import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listActivity } from '@/app/api/v1/activity-log/route';
import { GET as listAgents } from '@/app/api/v1/agents/route';
import { POST as signInEmailCode } from '@/app/api/v1/auth/mfa/email-code/route';
import { POST as verifyCode } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as deleteEverything } from '@/app/api/v1/privacy/delete-everything/route';
import { POST as createReminder } from '@/app/api/v1/reminders/route';
import { setContainerForTests } from '@/app/_server/container';
import { DELETE_CATEGORIES, type DeleteCategory } from '@/lib/delete-categories';
import { jsonParam } from '@/lib/db/types';
import { BUILTIN_AGENTS } from '@/modules/agents';
import {
  ALWAYS_CLEARED,
  CATEGORY_TABLES,
  CLEARED_BY_JOB_KIND,
  NEVER_REMOVED,
  PURGE_ORDER,
  SPLIT_TABLES,
} from '@/modules/privacy';

import { contractErrors } from '../support/openapi';
import {
  apiRequest,
  call,
  createTestApp,
  ensureAuthenticatorOn,
  passwordStep,
  reauth,
  signInOwner,
  type TestApp,
} from './support/app';
import { json, tickAt } from './support/slice7';
import { accountTables, countRows, seedEveryArea } from './support/slice9';

/**
 * CR-017 slice B4 (RULE-093; owner decisions Q-21, Q-22 of 2026-12-15): "Delete everything" removes only the ticked
 * categories, with the dependencies of CR-017 §3.7. US-056, FR-065, EC-127, EC-146..EC-151, SEC-002, SEC-023.
 * TC-348 (guard), TC-349, TC-361, TC-362, TC-363, TC-172, TC-173. The real container on PGlite, storage in memory.
 */

const ALL: DeleteCategory[] = [...DELETE_CATEGORIES];

let app: TestApp;
let cookie: string;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => app.close());
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  cookie = await signInOwner(app);
});

const remove = async (
  categories: unknown,
  options: { phrase?: string; token?: string | null; as?: string } = {},
) =>
  call(
    deleteEverything,
    apiRequest('POST', '/privacy/delete-everything', {
      cookie: options.as ?? cookie,
      body: { confirmationPhrase: options.phrase ?? 'DELETE EVERYTHING', categories },
      headers:
        options.token === null
          ? {}
          : { 'x-reauth-token': options.token ?? (await reauth(app, options.as ?? cookie)) },
    }),
  );

async function snapshot(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of await accountTables(app)) out[t] = await countRows(app, t);
  return out;
}

const objectsOf = () => [...app.store.objects.keys()].filter((k) => k.includes(app.owner.accountId)).sort();
const sessions = async () =>
  (
    await app.db.query<{ id: string }>(`select id from ops.user_session where account_id = $1 order by id`, [
      app.owner.accountId,
    ])
  ).map((r) => r.id);

/** Built-in aliases as created for a new owner (the reset re-creates exactly these). */
async function builtinAliasCount(): Promise<number> {
  const [row] = await app.db.query<{ n: number }>(
    `select count(*)::int as n from public.agent_alias al join public.agent a on a.id = al.agent_id where a.is_builtin`,
  );
  return row!.n;
}

/**
 * What every account table must hold after removing exactly `category` from the data of `seedEveryArea`: the
 * category's own tables are empty (or hold a new owner's defaults), every other table is unchanged except the
 * documented effects (EC-147) and the bookkeeping rows of the deletion itself.
 */
function expectedAfter(
  category: DeleteCategory,
  before: Record<string, number>,
  builtinAliases: number,
): Record<string, number> {
  const after = { ...before };
  for (const t of CATEGORY_TABLES[category]) if (!SPLIT_TABLES[t]) after[t] = 0;
  switch (category) {
    case 'chats':
      after['public.document'] = before['public.document']! - 1; // the attachment; the knowledge file stays
      after['public.document_chunk'] = 0; // the only chunk is the attachment's text
      break;
    case 'knowledge':
      after['public.document'] = before['public.document']! - 1;
      break;
    case 'agents':
      after['public.agent'] = 8;
      after['public.agent_instruction_version'] = 8;
      after['public.agent_alias'] = builtinAliases;
      break;
    case 'ai_connections':
      after['secure.secret'] = 1; // the Telegram chat id stays
      break;
    case 'telegram':
      after['secure.secret'] = before['secure.secret']! - 1;
      break;
    case 'preferences':
      after['public.owner_settings'] = 1;
      after['public.notification_preference'] = 4;
      break;
    case 'activity_log':
      after['public.activity_log'] = 0;
      break;
    default:
      break;
  }
  // Bookkeeping of every deletion: the receipt, the activity entry, the job, stored retry answers cleared.
  after['public.deletion_request'] = before['public.deletion_request']! + 1;
  after['public.activity_log'] = after['public.activity_log']! + 1;
  after['ops.job'] = before['ops.job']! + 1;
  after['ops.idempotency_key'] = 0;
  return after;
}

/** Stored objects of `seedEveryArea` that belong to each category. */
function objectCategory(key: string, attachmentId: string): DeleteCategory | null {
  if (key.startsWith('documents/') || key.startsWith('doc-text/'))
    return key.includes(attachmentId) ? 'chats' : 'knowledge';
  if (key.startsWith('meeting-')) return 'meetings';
  if (key.startsWith('exports/')) return 'exports';
  return null;
}

describe('TC-348 EC-127 guard: every table with account data has exactly one place', () => {
  it('TC-348 EC-127 RULE-093 the schema tables are covered by the categories and the documented lists, exactly once', async () => {
    const tables = await accountTables(app);
    const lists = [...PURGE_ORDER, ...Object.keys(NEVER_REMOVED), ...ALWAYS_CLEARED, ...CLEARED_BY_JOB_KIND];
    expect(tables.filter((t) => !lists.includes(t))).toEqual([]); // a new table without a category fails here
    expect(lists.filter((t) => !tables.includes(t))).toEqual([]); // a table that no longer exists, too
    expect(new Set(lists).size).toBe(lists.length);
  });

  it('TC-348 EC-127 the split rules take every row of a split table once (document, document_chunk, secure.secret)', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const rules: Record<string, string[]> = {
      'public.document': [`purpose = 'context'`, `purpose <> 'context'`],
      'public.document_chunk': [
        `document_id in (select id from public.document where purpose = 'context')`,
        `document_id in (select id from public.document where purpose <> 'context')`,
      ],
      'secure.secret': [
        `id in (select chat_secret_id from public.channel_link where chat_secret_id is not null)`,
        `id not in (select chat_secret_id from public.channel_link where chat_secret_id is not null)`,
      ],
    };
    expect(Object.keys(rules).sort()).toEqual(Object.keys(SPLIT_TABLES).sort());
    for (const [table, [first, second]] of Object.entries(rules)) {
      const total = await countRows(app, table);
      expect(total, table).toBeGreaterThan(0);
      const [row] = await app.db.query<{ a: number; b: number; both: number }>(
        `select count(*) filter (where ${first})::int as a, count(*) filter (where ${second})::int as b,
                count(*) filter (where (${first}) and (${second}))::int as both
         from ${table} where account_id = $1`,
        [a],
      );
      expect(row!.a + row!.b, table).toBe(total);
      expect(row!.both, table).toBe(0);
    }
  });
});

describe('TC-363 EC-146 the request names at least one known category', () => {
  it('TC-363 EC-146 an empty, unknown, repeated or missing list is 400 VALIDATION_FAILED and nothing is removed', async () => {
    await seedEveryArea(app);
    const before = await snapshot();
    const token = await reauth(app, cookie);
    for (const categories of [
      [],
      ['everything'],
      ['chats', 'chats'],
      undefined,
      'chats',
      [...ALL, 'secrets'],
    ]) {
      await app.db.query(`delete from ops.rate_limit_bucket`); // 3 per hour per session (API-104)
      const res = await remove(categories, { token });
      expect(res.status, JSON.stringify(categories)).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('VALIDATION_FAILED');
    }
    expect(await snapshot()).toEqual(before);
    const [account] = await app.db.query<{ status: string }>(`select status from public.account`);
    expect(account!.status).toBe('active');
  });

  it('US-056 TC-171 RULE-062 a wrong phrase removes nothing, also with categories', async () => {
    await seedEveryArea(app);
    const before = await snapshot();
    const res = await remove(['chats'], { phrase: 'DELETE CHATS' });
    expect(res.status).toBe(422);
    expect(await snapshot()).toEqual(before);
  });
});

describe('TC-361 RULE-093 one category at a time: only it is removed', () => {
  it.each(ALL)(
    'TC-361 TC-362 RULE-093 only %s: its data goes, nothing outside it is removed, every session stays',
    async (category) => {
      await seedEveryArea(app);
      const other = await signInOwner(app); // a second browser
      const attachmentId = (
        await app.db.query<{ id: string }>(`select id from public.document where purpose = 'context'`)
      )[0]!.id;
      const before = await snapshot();
      const aliases = await builtinAliasCount();
      const sessionsBefore = await sessions();
      const objectsBefore = objectsOf();

      const res = await remove([category]);
      expect(res.status).toBe(202);
      const receipt = await json<{ categories: string[] }>(res);
      expect(contractErrors('DeletionReceipt', receipt)).toEqual([]);
      expect(receipt.categories).toEqual([category]);
      await app.settle();

      expect(await snapshot()).toEqual(expectedAfter(category, before, aliases));
      // No session is signed out (Q-22): the same sessions, and the second browser still works.
      expect(await sessions()).toEqual(sessionsBefore);
      const list = await call(listAgents, apiRequest('GET', '/agents', { cookie: other }));
      expect(list.status).toBe(200);
      // Storage: only the objects of the removed category are deleted.
      expect(objectsOf()).toEqual(objectsBefore.filter((k) => objectCategory(k, attachmentId) !== category));
      const [account] = await app.db.query<{ status: string }>(`select status from public.account`);
      expect(account!.status).toBe('active');
    },
  );
});

describe('TC-361 combinations', () => {
  it('US-056 TC-361 EC-149 Chats, Reminders and Telegram: only those go; the other 10 stay; both browsers stay signed in', async () => {
    await seedEveryArea(app);
    const other = await signInOwner(app);
    const before = await snapshot();
    const chosen: DeleteCategory[] = ['telegram', 'chats', 'reminders']; // any order; the receipt uses the dialog's
    const res = await remove(chosen);
    expect(res.status).toBe(202);
    expect((await json<{ categories: string[] }>(res)).categories).toEqual([
      'chats',
      'reminders',
      'telegram',
    ]);
    await app.settle();
    const after = await snapshot();
    const removed = new Set(chosen.flatMap((c) => CATEGORY_TABLES[c]));
    const changed = Object.keys(before).filter((t) => before[t] !== after[t]);
    // Only tables of the three, plus the deletion's own bookkeeping, changed.
    expect(
      changed.filter(
        (t) =>
          !removed.has(t) &&
          !['public.deletion_request', 'public.activity_log', 'ops.job', 'ops.idempotency_key'].includes(t),
      ),
    ).toEqual([]);
    for (const t of [
      'public.thread',
      'public.message',
      'public.reminder',
      'public.channel_link',
      'public.link_code',
    ])
      expect(after[t], t).toBe(0);
    expect(after['public.document']).toBe(1); // the knowledge file
    expect(after['secure.secret']).toBe(before['secure.secret']! - 1); // only the chat id
    // The activity entry names the three, through the API (no content).
    const log = await json<{ items: { event: string; metadata: Record<string, unknown> }[] }>(
      await call(
        listActivity,
        apiRequest('GET', '/activity-log?limit=1&event=delete_everything', { cookie: other }),
      ),
    );
    expect(log.items[0]).toMatchObject({
      event: 'delete_everything',
      metadata: { categories: 'chats,reminders,telegram', count: 3 },
    });
  });

  it('US-056 TC-172 TC-361 Select all after a partial deletion still empties everything (defaults only)', async () => {
    await seedEveryArea(app);
    expect((await remove(['notes_tasks'])).status).toBe(202);
    await app.settle();
    expect((await remove(ALL)).status).toBe(202);
    await app.settle();
    for (const c of ALL) {
      for (const t of CATEGORY_TABLES[c]) {
        const n = await countRows(app, t);
        const allowed: Record<string, number> = {
          'public.agent': 8,
          'public.agent_instruction_version': 8,
          'public.agent_alias': await builtinAliasCount(),
          'public.owner_settings': 1,
          'public.notification_preference': 4,
          'public.activity_log': 1,
        };
        expect(n, t).toBe(allowed[t] ?? 0);
      }
    }
    expect(objectsOf()).toEqual([]);
  });
});

describe('TC-362 EC-147 dependencies between categories', () => {
  /** A custom agent with a tracking task, a knowledge item only it can use, one shared with Legal, and an answer. */
  async function customAgentWorld() {
    const a = app.owner.accountId;
    const [custom] = await app.db.query<{ id: string }>(
      `select id from public.agent where slug = 'marketing-x'`,
    );
    const [legal] = await app.db.query<{ id: string }>(`select id from public.agent where slug = 'legal'`);
    const [task] = await app.db.query<{ id: string }>(
      `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time, next_run_at)
       values ($1, $2, 'Competitor news', 'daily', '09:00', $3) returning id`,
      [a, custom!.id, new Date(app.clock.now().getTime() + 3600_000)],
    );
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, status) values ($1, 'scheduled_task.run', $2::jsonb, $3, 'queued')`,
      [a, jsonParam({ taskId: task!.id }), new Date(app.clock.now().getTime() + 3600_000)],
    );
    const items: Record<string, string> = {};
    for (const [name, agents] of [
      ['only-custom', [custom!.id]],
      ['custom-and-legal', [custom!.id, legal!.id]],
    ] as const) {
      const id = randomUUID();
      items[name] = id;
      await app.db.transaction(async (tx) => {
        await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
        await tx.query(
          `insert into public.kb_item (id, account_id, title, body, scope, source_type, content_hash)
           values ($1, $2, $3, 'Body', 'agents', 'manual', $4)`,
          [id, a, name, name.padEnd(64, 'x').slice(0, 64)],
        );
        for (const agent of agents)
          await tx.query(
            `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
            [a, id, agent],
          );
      });
    }
    const [thread] = await app.db.query<{ id: string }>(`select id from public.thread limit 1`);
    const [answer] = await app.db.query<{ id: string }>(
      `insert into public.message (account_id, thread_id, author_type, agent_id, content)
       values ($1, $2, 'agent', $3, 'Campaign ideas') returning id`,
      [a, thread!.id, custom!.id],
    );
    // Changes to a built-in agent: colour (seed), a second instruction version, disabled, a chosen model.
    await app.db.query(
      `insert into public.agent_instruction_version (account_id, agent_id, version_no, text) values ($1, $2, 2, 'Shorter.')`,
      [a, legal!.id],
    );
    await app.db.query(
      `update public.agent set current_version = 2, enabled = false, model_id = 'main-1', name_en = 'My Lawyer'
       where id = $1`,
      [legal!.id],
    );
    return { custom: custom!.id, legal: legal!.id, task: task!.id, items, answer: answer!.id };
  }

  it('US-056 TC-362 EC-147 Agents only: custom agent and its tracking task go, knowledge only it used goes to the Trash, answers stay, built-ins reset', async () => {
    await seedEveryArea(app);
    const w = await customAgentWorld();
    const legalTasks = await app.db.query(`select id from public.scheduled_task where agent_id = $1`, [
      w.legal,
    ]);
    expect((await remove(['agents'])).status).toBe(202);
    await app.settle();
    expect(await app.db.query(`select id from public.agent where id = $1`, [w.custom])).toEqual([]);
    expect(await app.db.query(`select id from public.scheduled_task where id = $1`, [w.task])).toEqual([]);
    // The queued run of the removed tracking task is cancelled; the built-in agent's task stays.
    expect(
      await app.db.query(
        `select status from ops.job where kind = 'scheduled_task.run' and payload ->> 'taskId' = $1`,
        [w.task],
      ),
    ).toEqual([{ status: 'cancelled' }]);
    expect(await app.db.query(`select id from public.scheduled_task where agent_id = $1`, [w.legal])).toEqual(
      legalTasks,
    );
    const kb = await app.db.query<{ title: string; trashed: boolean; agents: number }>(
      `select k.title, k.trashed_at is not null as trashed,
              (select count(*)::int from public.kb_item_agent ka where ka.kb_item_id = k.id) as agents
       from public.kb_item k where k.id = any($1::uuid[]) order by k.title`,
      [Object.values(w.items)],
    );
    expect(kb).toEqual([
      { title: 'custom-and-legal', trashed: false, agents: 1 },
      { title: 'only-custom', trashed: true, agents: 0 },
    ]);
    // The answer stays, without its agent ("deleted agent").
    expect(await app.db.query(`select agent_id from public.message where id = $1`, [w.answer])).toEqual([
      { agent_id: null },
    ]);
    // The built-in agent is back to its original setup, with the same id.
    const original = BUILTIN_AGENTS.find((b) => b.slug === 'legal')!;
    expect(
      await app.db.query(
        `select name_en, enabled, model_id, colour, current_version from public.agent where id = $1`,
        [w.legal],
      ),
    ).toEqual([
      { name_en: original.nameEn, enabled: true, model_id: null, colour: null, current_version: 1 },
    ]);
    expect(
      await app.db.query(
        `select version_no, text from public.agent_instruction_version where agent_id = $1`,
        [w.legal],
      ),
    ).toEqual([{ version_no: 1, text: original.instructions }]);
    expect(await app.db.query(`select slug from public.agent where colour is not null`)).toEqual([]);
  });

  it('US-056 TC-362 EC-147 Agents and Knowledge: knowledge only the custom agent used is removed, not trashed', async () => {
    await seedEveryArea(app);
    const w = await customAgentWorld();
    expect((await remove(['agents', 'knowledge'])).status).toBe(202);
    await app.settle();
    expect(
      await app.db.query(`select id from public.kb_item where id = any($1::uuid[])`, [
        Object.values(w.items),
      ]),
    ).toEqual([]);
  });

  it('US-056 TC-362 EC-147 AI connections only: agents stay without a connection; settings lose the light model connection', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const [conn] = await app.db.query<{ id: string }>(`select id from public.ai_connection`);
    await app.db.query(
      `update public.agent set model_connection_id = $2, model_id = 'main-1' where slug = 'legal' and account_id = $1`,
      [a, conn!.id],
    );
    expect((await remove(['ai_connections'])).status).toBe(202);
    await app.settle();
    expect(await countRows(app, 'public.agent')).toBe(9);
    expect(
      await app.db.query(`select model_connection_id, model_id from public.agent where slug = 'legal'`),
    ).toEqual([{ model_connection_id: null, model_id: 'main-1' }]);
    expect(await app.db.query(`select light_model_connection_id from public.owner_settings`)).toEqual([
      { light_model_connection_id: null },
    ]);
    // The Telegram link and its chat id stay.
    const [link] = await app.db.query<{ chat_secret_id: string }>(
      `select chat_secret_id from public.channel_link`,
    );
    expect(await app.db.query(`select id from secure.secret`)).toEqual([{ id: link!.chat_secret_id }]);
  });

  it('US-056 TC-362 EC-147 Chats only: knowledge learned from a chat stays without its source; the Telegram link stays', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const [thread] = await app.db.query<{ id: string }>(`select id from public.thread`);
    await app.db.query(`update public.kb_item set source_thread_id = $1 where account_id = $2`, [
      thread!.id,
      a,
    ]);
    await app.db.query(`update public.channel_link set thread_id = $1 where account_id = $2`, [
      thread!.id,
      a,
    ]);
    expect((await remove(['chats'])).status).toBe(202);
    await app.settle();
    expect(await app.db.query(`select source_thread_id from public.kb_item`)).toEqual([
      { source_thread_id: null },
    ]);
    expect(await app.db.query(`select status, thread_id from public.channel_link`)).toEqual([
      { status: 'active', thread_id: null },
    ]);
  });

  it('US-056 TC-362 EC-147 Knowledge only: answers that cited it stay and show "source removed"', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const [kb] = await app.db.query<{ id: string }>(`select id from public.kb_item`);
    const [reply] = await app.db.query<{ id: string }>(
      `select id from public.message where author_type = 'agent'`,
    );
    await app.db.query(
      `insert into public.message_citation (account_id, message_id, kind, kb_item_id) values ($1, $2, 'kb', $3)`,
      [a, reply!.id, kb!.id],
    );
    expect((await remove(['knowledge'])).status).toBe(202);
    await app.settle();
    const citations = await app.db.query<{ kind: string; kb_item_id: string | null }>(
      `select kind, kb_item_id from public.message_citation where message_id = $1 order by kind`,
      [reply!.id],
    );
    expect(citations).toContainEqual({ kind: 'kb', kb_item_id: null });
    expect(await countRows(app, 'public.message')).toBeGreaterThan(0);
  });

  it('US-056 TC-362 EC-147 Meetings only: tasks made from a meeting stay without the link', async () => {
    await seedEveryArea(app);
    const [meeting] = await app.db.query<{ id: string }>(`select id from public.meeting`);
    await app.db.query(`update public.task set source_meeting_id = $1`, [meeting!.id]);
    expect((await remove(['meetings'])).status).toBe(202);
    await app.settle();
    expect(await app.db.query(`select title, source_meeting_id from public.task`)).toEqual([
      { title: 'Send the proposal', source_meeting_id: null },
    ]);
  });

  it('US-056 TC-362 EC-147 Preferences only: settings back to default in the current language; the transfer notice is asked again', async () => {
    await seedEveryArea(app);
    await app.db.query(
      `update public.owner_settings set ui_language = 'en', time_zone = 'Europe/Berlin', telegram_expert_access = true`,
    );
    await app.db.query(
      `insert into public.notification_preference (account_id, type, channel, enabled) values ($1, 'reminder', 'email', true)`,
      [app.owner.accountId],
    );
    expect((await remove(['preferences'])).status).toBe(202);
    await app.settle();
    expect(
      await app.db.query(
        `select ui_language, report_language, time_zone, telegram_expert_access, ui_theme, light_model_id from public.owner_settings`,
      ),
    ).toEqual([
      {
        ui_language: 'en',
        report_language: 'en',
        time_zone: 'Asia/Riyadh',
        telegram_expert_access: false,
        ui_theme: 'auto',
        light_model_id: null,
      },
    ]);
    expect(
      await app.db.query(`select count(*)::int as n from public.notification_preference where enabled`),
    ).toEqual([{ n: 4 }]);
    expect(await countRows(app, 'public.data_transfer_ack')).toBe(0);
    expect(
      await app.db.query(`select display_name from public.app_user where id = $1`, [app.owner.userId]),
    ).toEqual([{ display_name: null }]);
    expect(await countRows(app, 'public.member_settings')).toBe(0); // the owner's own preferences, too
    // The AI connection stays (only its light-model choice was a preference).
    expect(await countRows(app, 'public.ai_connection')).toBe(1);
  });
});

describe('TC-363 timing, exports and the activity log', () => {
  it('US-056 TC-363 EC-148 a reminder added after the dialog opened is removed when Reminders is ticked', async () => {
    await seedEveryArea(app);
    const res = await call(
      createReminder,
      apiRequest('POST', '/reminders', {
        cookie,
        body: { text: 'Added late', dueAt: new Date(app.clock.now().getTime() + 600_000).toISOString() },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(res.status).toBe(201);
    expect((await remove(['reminders'])).status).toBe(202);
    await app.settle();
    expect(await countRows(app, 'public.reminder')).toBe(0);
    expect(
      await app.db.query(
        `select distinct status from ops.job where kind = 'reminder.fire' and status <> 'cancelled' and status <> 'succeeded'`,
      ),
    ).toEqual([]);
  });

  it('US-056 TC-363 EC-150 a building export is cancelled and a ready one kept when Data exports is not ticked; ticked, both go', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const [building] = await app.db.query<{ id: string }>(
      `insert into public.export_job (account_id, status, created_at) values ($1, 'building', $2) returning id`,
      [a, app.clock.now()],
    );
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, status, dedupe_key) values ($1, 'privacy.export', $2::jsonb, 'queued', $3)`,
      [a, jsonParam({ exportId: building!.id }), `export:${building!.id}`],
    );
    // The building job stores its ZIP late; it is swept with the cancelled export.
    await app.store.put(`exports/${a}/${building!.id}.zip`, 'PK-LATE', 'application/zip');
    expect((await remove(['chats'])).status).toBe(202);
    await app.settle();
    expect(
      await app.db.query(`select status from public.export_job where account_id = $1 order by status`, [a]),
    ).toEqual([{ status: 'cancelled' }, { status: 'ready' }]);
    expect(
      await app.db.query(`select status from ops.job where dedupe_key = $1`, [`export:${building!.id}`]),
    ).toEqual([{ status: 'cancelled' }]);
    const exportsLeft = objectsOf().filter((k) => k.startsWith('exports/'));
    expect(exportsLeft).toHaveLength(1); // the ready export's ZIP, still holding the removed chats (warned in the dialog)
    expect(exportsLeft[0]).not.toContain(building!.id);
    const [entry] = await app.db.query<{ metadata: Record<string, unknown> }>(
      `select metadata from public.activity_log where event = 'delete_everything' order by created_at desc limit 1`,
    );
    expect(entry!.metadata).toEqual({ categories: 'chats', count: 1, exportCancelled: true });

    expect((await remove(['exports'])).status).toBe(202);
    await app.settle();
    expect(await countRows(app, 'public.export_job')).toBe(0);
    expect(objectsOf().filter((k) => k.startsWith('exports/'))).toEqual([]);
  });

  it('US-056 TC-363 EC-151 Activity log ticked: emptied, then one entry naming the removed categories', async () => {
    await seedEveryArea(app);
    await app.db.query(`insert into public.activity_log (account_id, event) values ($1, 'sign_in')`, [
      app.owner.accountId,
    ]);
    expect(await countRows(app, 'public.activity_log')).toBeGreaterThan(1);
    expect((await remove(['activity_log', 'notes_tasks'])).status).toBe(202);
    await app.settle();
    expect(await app.db.query(`select event, metadata from public.activity_log`)).toEqual([
      { event: 'delete_everything', metadata: { categories: 'notes_tasks,activity_log', count: 2 } },
    ]);
  });
});

describe('TC-173 jobs of removed categories only', () => {
  it('US-056 TC-173 EC-036 Reminders only: the reminder is never sent; the tracking task still runs', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    await app.db.query(`update public.notification_preference set enabled = true where type = 'reminder'`);
    const start = app.clock.now();
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, status) values ($1, 'report.daily', '{}'::jsonb, $2, 'queued')`,
      [a, new Date(start.getTime() + 7200_000)],
    );
    expect((await remove(['reminders'])).status).toBe(202);
    await app.settle();
    const jobs = await app.db.query<{ kind: string; status: string }>(
      `select kind, status from ops.job where account_id = $1 and kind <> 'privacy.delete_everything' order by kind`,
      [a],
    );
    expect(jobs).toEqual([
      { kind: 'reminder.fire', status: 'cancelled' },
      { kind: 'report.daily', status: 'queued' },
    ]);
    app.email.reset();
    await tickAt(app, new Date(start.getTime() + 6 * 60_000));
    expect(await countRows(app, 'public.reminder')).toBe(0);
    expect(
      await app.db.query(`select 1 from public.notification where account_id = $1 and title like '%rent%'`, [
        a,
      ]),
    ).toEqual([]);
  });
});

describe('SEC-002 TD-050 scoped to the removed categories', () => {
  it('SEC-002 TD-050 RULE-093 while a job is still running, only inserts of the removed categories are refused; late files of removed items are swept', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const start = app.clock.now();
    const [file] = await app.db.query<{ id: string }>(
      `select id from public.document where purpose = 'knowledge'`,
    );
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, status, lock_token, locked_until, attempts)
       values ($1, 'document.extract', $2::jsonb, $3, 'running', gen_random_uuid(), $4, 1)`,
      [
        a,
        jsonParam({ documentId: file!.id }),
        new Date(start.getTime() - 60_000),
        new Date(start.getTime() + 5 * 60_000),
      ],
    );
    expect((await remove(['knowledge', 'notifications'])).status).toBe(202);
    await app.settle();
    const status = async () =>
      (await app.db.query<{ status: string }>(`select status from public.account where id = $1`, [a]))[0]!
        .status;
    expect(await status()).toBe('deleting');
    // The running extraction is cancelled (cannot be claimed again) and writes its text late.
    expect(
      await app.db.query(`select status from ops.job where kind = 'document.extract' and account_id = $1`, [
        a,
      ]),
    ).toEqual([{ status: 'cancelled' }]);
    await app.store.put(`doc-text/${a}/${file!.id}.txt`, 'late extracted text', 'text/plain');
    // Removed categories refuse new rows; kept ones accept them.
    await expect(
      app.db.query(
        `insert into public.notification (account_id, type, title) values ($1, 'system_alert', 'late')`,
        [a],
      ),
    ).rejects.toThrow(/ACCOUNT_DELETING/);
    await expect(
      app.db.query(
        `insert into public.proposal (account_id, kind, origin, text, scope, status) values ($1, 'kb_item', 'correction', 'late', 'shared', 'pending')`,
        [a],
      ),
    ).rejects.toThrow(/ACCOUNT_DELETING/);
    await app.db.query(
      `insert into public.daily_report (account_id, report_date, kind, covers_from, covers_to, content, language)
       values ($1, '2026-11-22', 'on_demand', $2, $2, 'kept category', 'en')`,
      [a, start],
    );
    await tickAt(app, new Date(start.getTime() + 6 * 60_000));
    expect(await status()).toBe('active');
    expect(objectsOf().filter((k) => k.includes(file!.id))).toEqual([]);
    // The chat attachment's objects (Chats not ticked) are still there.
    expect(objectsOf().filter((k) => k.startsWith('documents/')).length).toBe(1);
  });
});

describe('SEC-046 pending deliveries about removed data', () => {
  it('SEC-046 RULE-093 TC-173 a queued e-mail or Telegram delivery about a removed reminder, meeting, report or chat is cancelled; one about kept data still goes', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const queueDelivery = async (type: string, sourceType: string | null, channel: string) => {
      const [n] = await app.db.query<{ id: string }>(
        `insert into public.notification (account_id, type, title, source_type, source_id)
         values ($1, $2, 'About removed data', $3, case when $3::text is null then null else gen_random_uuid() end)
         returning id`,
        [a, type, sourceType],
      );
      const [d] = await app.db.query<{ id: string }>(
        `insert into public.notification_delivery (account_id, notification_id, channel, status, attempts)
         values ($1, $2, $3, 'retrying', 1) returning id`,
        [a, n!.id, channel],
      );
      const [j] = await app.db.query<{ id: string }>(
        `insert into ops.job (account_id, kind, payload, run_at, status, dedupe_key)
         values ($1, 'notification.deliver', $2::jsonb, $3, 'queued', $4) returning id`,
        [
          a,
          jsonParam({ deliveryId: d!.id }),
          new Date(app.clock.now().getTime() + 4 * 60_000),
          `deliver:${d!.id}`,
        ],
      );
      return j!.id;
    };
    const jobs = {
      reminder: await queueDelivery('reminder', 'reminder', 'email'),
      meeting: await queueDelivery('system_alert', 'meeting', 'telegram'),
      report: await queueDelivery('daily_report', 'daily_report', 'email'),
      tracking: await queueDelivery('scheduled_report', 'task_run', 'telegram'),
      chatPurge: await queueDelivery('system_alert', 'thread_purge', 'email'),
      kept: await queueDelivery('system_alert', null, 'email'),
    };
    const status = async (id: string) =>
      (await app.db.query<{ status: string }>(`select status from ops.job where id = $1`, [id]))[0]!.status;

    expect((await remove(['reminders', 'meetings', 'reports_tracking', 'chats'])).status).toBe(202);
    await app.settle();
    for (const key of ['reminder', 'meeting', 'report', 'tracking', 'chatPurge'] as const)
      expect(await status(jobs[key]), key).toBe('cancelled');
    expect(await status(jobs.kept)).toBe('queued');
  });

  it('SEC-046 RULE-093 only the category that owns the data cancels its delivery (Notes and tasks keep a reminder delivery)', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const [n] = await app.db.query<{ id: string }>(
      `insert into public.notification (account_id, type, title, source_type, source_id)
       values ($1, 'reminder', 'Pay rent', 'reminder', gen_random_uuid()) returning id`,
      [a],
    );
    const [d] = await app.db.query<{ id: string }>(
      `insert into public.notification_delivery (account_id, notification_id, channel, status)
       values ($1, $2, 'email', 'pending') returning id`,
      [a, n!.id],
    );
    const [j] = await app.db.query<{ id: string }>(
      `insert into ops.job (account_id, kind, payload, run_at, status)
       values ($1, 'notification.deliver', $2::jsonb, $3, 'queued') returning id`,
      [a, jsonParam({ deliveryId: d!.id }), new Date(app.clock.now().getTime() + 60_000)],
    );
    expect((await remove(['notes_tasks'])).status).toBe(202);
    await app.settle();
    expect(await app.db.query(`select status from ops.job where id = $1`, [j!.id])).toEqual([
      { status: 'queued' },
    ]);
  });
});

describe('SEC-045 TD-075 late rows of a removed category', () => {
  it('SEC-045 TD-075 RULE-093 while Reminders is still being removed a new reminder is 409 CONFLICT (no late row survives); afterwards it is accepted', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const start = app.clock.now();
    // A chat turn still running (its coordinator could add a reminder from the chat a minute later).
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, status, lock_token, locked_until, attempts)
       values ($1, 'chat.run_thread', '{}'::jsonb, $2, 'running', gen_random_uuid(), $3, 1)`,
      [a, new Date(start.getTime() - 60_000), new Date(start.getTime() + 5 * 60_000)],
    );
    expect((await remove(['reminders'])).status).toBe(202);
    await app.settle();
    const addReminder = () =>
      call(
        createReminder,
        apiRequest('POST', '/reminders', {
          cookie,
          body: { text: 'Late', dueAt: new Date(app.clock.now().getTime() + 3_600_000).toISOString() },
          headers: { 'idempotency-key': randomUUID() },
        }),
      );
    const refused = await addReminder();
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { code: string }).code).toBe('CONFLICT');
    expect(await countRows(app, 'public.reminder')).toBe(0);
    await tickAt(app, new Date(start.getTime() + 6 * 60_000));
    expect((await addReminder()).status).toBe(201);
  });
});

describe('TC-349 SEC-023 sign-in settings are kept', () => {
  it('US-056 TC-349 EC-128 Select all with the app on: setting and factor kept, password unchanged, sign-in with the app and by e-mail', async () => {
    await seedEveryArea(app);
    await ensureAuthenticatorOn(app);
    const factorsBefore = app.provider.users
      .get(app.owner.userId)!
      .factors.filter((f) => f.status === 'verified');
    expect(factorsBefore.length).toBeGreaterThan(0);
    expect((await remove(ALL)).status).toBe(202);
    await app.settle();
    expect(await app.db.query(`select totp_enabled from identity.login`)).toEqual([{ totp_enabled: true }]);
    expect(app.provider.users.get(app.owner.userId)!.factors.filter((f) => f.status === 'verified')).toEqual(
      factorsBefore,
    );
    // Sign in again with the unchanged password: the app code works, and so does an e-mailed code (app still on).
    expect(await signInOwner(app)).toMatch(/=/);
    const challenge = (await passwordStep(app)) as { methods: string[]; challengeToken: string };
    expect(challenge.methods).toEqual(['totp', 'email']);
    app.clock.seconds(61);
    const sent = await call(
      signInEmailCode,
      apiRequest('POST', '/auth/mfa/email-code', {
        body: { challengeToken: challenge.challengeToken },
        csrf: false,
      }),
    );
    expect(sent.status).toBe(200);
    const verified = await call(
      verifyCode,
      apiRequest('POST', '/auth/mfa/verify', {
        body: {
          challengeToken: challenge.challengeToken,
          method: 'email',
          code: app.codeMailer.last('sign_in'),
        },
        csrf: false,
      }),
    );
    expect(verified.status).toBe(200);
    expect(await app.db.query(`select totp_enabled from identity.login`)).toEqual([{ totp_enabled: true }]);
  });
});
