import { randomUUID } from 'node:crypto';

import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { zonedToUtc } from '@/lib/time/local';

import type { Script } from '../../support/fake-models';
import { apiRequest, call, type TestApp } from './app';

/** Helpers shared by the slice 7 tests (daily report, scheduled tracking). */

const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const DAY = 24 * 3600_000;

export const LIGHT_MODEL = 'light-1';
export const MAIN_MODEL = 'main-1';

/** A chat connection (OpenAI fake) listing two models; the light model (RULE-053) is `light-1`. */
export async function connectAi(app: TestApp): Promise<string> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-a9F2');
  const [conn] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now()) returning id`,
    [app.owner.accountId, secretId],
  );
  await app.db.query(
    `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at)
     values ($1, $2, '{"items":[{"id":"main-1"},{"id":"light-1"}]}'::jsonb, $3)`,
    [conn!.id, app.owner.accountId, app.clock.now()],
  );
  await app.db.query(
    `update public.owner_settings set light_model_connection_id = $2, light_model_id = $3 where account_id = $1`,
    [app.owner.accountId, conn!.id, LIGHT_MODEL],
  );
  return conn!.id;
}

export async function agentId(app: TestApp, slug: string): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(`select id from public.agent where slug = $1`, [slug]);
  return row!.id;
}

/** Sets the clock to the start of the next whole day (local Riyadh 00:00 + `hours`), never backwards. */
export function nextDay(app: TestApp, hour = 9): { date: { year: number; month: number; day: number } } {
  const now = app.clock.now();
  const riyadh = new Date(now.getTime() + 3 * 3600_000);
  const next = new Date(Date.UTC(riyadh.getUTCFullYear(), riyadh.getUTCMonth(), riyadh.getUTCDate()) + DAY);
  const date = { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
  setNow(app, zonedToUtc({ ...date, hour, minute: 0 }, 'Asia/Riyadh'));
  return { date };
}

/** An instant on a local date in a zone (default Asia/Riyadh). */
export function localAt(
  date: { year: number; month: number; day: number },
  time: string,
  zone = 'Asia/Riyadh',
  plusDays = 0,
): Date {
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + plusDays));
  return zonedToUtc(
    { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour, minute },
    zone,
  );
}

export function setNow(app: TestApp, instant: Date | string): void {
  const delta = new Date(instant).getTime() - app.clock.now().getTime();
  if (delta < 0) throw new Error('clock cannot go back');
  app.clock.advance(delta);
}

/** Moves the clock and runs one tick (API-108) and the jobs it dispatched. */
export async function tickAt(app: TestApp, instant: Date | string): Promise<void> {
  setNow(app, instant);
  await app.tick();
  await app.settle();
}

/** A conversation with one owner message and one reply per agent, written at `at`. */
export async function conversation(
  app: TestApp,
  title: string,
  at: Date,
  replies: { slug: string; text: string }[],
  question = `Question about ${title}`,
): Promise<string> {
  const threadId = randomUUID();
  await app.db.query(
    `insert into public.thread (id, account_id, title, last_message_at, created_at, updated_at)
     values ($1, $2, $3, $4, $4, $4)`,
    [threadId, app.owner.accountId, title, at],
  );
  await app.db.query(
    `insert into public.message (account_id, thread_id, author_type, content, status, created_at, updated_at)
     values ($1, $2, 'owner', $3, 'complete', $4, $4)`,
    [app.owner.accountId, threadId, question, at],
  );
  for (const r of replies) {
    await app.db.query(
      `insert into public.message (account_id, thread_id, author_type, agent_id, content, status, created_at, updated_at)
       values ($1, $2, 'agent', $3, $4, 'complete', $5, $5)`,
      [app.owner.accountId, threadId, await agentId(app, r.slug), r.text, new Date(at.getTime() + 1000)],
    );
  }
  return threadId;
}

/**
 * Fake model scripts by prompt: the daily report JSON, the tracking query plan and the tracking report.
 * `report` is the daily report JSON returned by the light model.
 */
export function scriptModels(
  app: TestApp,
  opts: { report?: unknown; plan?: string[]; trackingText?: string; fail?: Script } = {},
): void {
  app.models.use((_target, call) => {
    if (opts.fail) return opts.fail;
    if (call.system.includes("owner's daily report")) {
      return { chunks: [JSON.stringify(opts.report ?? { threads: [], proposals: [] })] };
    }
    if (call.system.includes('You plan web searches')) {
      return { chunks: [JSON.stringify({ queries: opts.plan ?? ['SAMA circulars'] })] };
    }
    return { chunks: [opts.trackingText ?? '- New item [W1].'] };
  });
}

export async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export async function postJson(
  handler: Parameters<typeof call>[0],
  path: string,
  cookie: string,
  body: unknown,
  params: Record<string, string> = {},
): Promise<Response> {
  return call(
    handler,
    apiRequest('POST', path, { cookie, body, headers: { 'idempotency-key': randomUUID() } }),
    params,
  );
}

export const TABLES_TO_CLEAR = [
  'public.proposal',
  'public.daily_report',
  'public.kb_item',
  'public.reported_item',
  'public.task_run',
  'public.scheduled_task',
  'public.reminder',
  'public.task',
  'public.message',
  'public.thread',
  'public.notification',
  'public.budget_alert',
  'public.ai_usage',
  'public.channel_link',
  'ops.job',
  'ops.idempotency_key',
  'ops.rate_limit_bucket',
  'ops.model_list_cache',
  'ops.web_search_usage',
  'public.ai_connection',
];

export async function resetSlice7(app: TestApp): Promise<void> {
  for (const table of TABLES_TO_CLEAR) await app.db.query(`delete from ${table}`);
  await app.db.query(`update public.notification_preference set enabled = (channel = 'in_app')`);
  await app.db.query(
    `update public.owner_settings set time_zone = 'Asia/Riyadh', report_language = 'en', daily_report_time = '21:00',
       daily_report_enabled = true, daily_report_channels = array['in_app'], budget_unit = null, budget_amount = null,
       budget_hard_stop = false, light_model_connection_id = null, light_model_id = null`,
  );
  await app.db.query(`delete from public.member_settings`); // the member's own language, time zone and theme
  await app.db.query(`update public.agent set enabled = true, model_connection_id = null, model_id = null`);
  app.models.reset();
  app.email.reset();
  app.telegram.reset();
  app.search.tavily.reset();
  app.search.brave.reset();
}
