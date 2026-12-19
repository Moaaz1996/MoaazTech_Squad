import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient } from '@/lib/db/client';
import { withTestUser } from './support/c1';

/**
 * CR-009 part 2 on a real Postgres (the version staging runs): the schema rules of migration
 * 20261205000000_knowledge_chat_question.sql (data-model.md §2.6) — proposals and items with origin / source
 * `chat`, the links to the owner's message and to the reply (same account; a deleted message clears only the
 * link), the `choice` only on a decided chat question, and the Telegram card kind `kb_question`.
 * Needs only SUPABASE_DB_URL (a database with this repository's migrations).
 */
const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error('SUPABASE_DB_URL is not set (run supabase status -o env)');

const sql = createSqlClient(withTestUser(url), 4);
const account = randomUUID();
const other = randomUUID();
let threadId = '';
let ownerMessage = '';
let replyMessage = '';
let foreignMessage = '';

async function rejects(run: () => Promise<unknown>, message: string): Promise<void> {
  await expect(run()).rejects.toMatchObject({ message: expect.stringContaining(message) });
}

async function message(acc: string, thread: string, author: 'owner' | 'agent'): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into public.message (account_id, thread_id, author_type, content, status)
    values (${acc}, ${thread}, ${author}, 'VAT in KSA is 5%.', 'complete') returning id`;
  return row!.id;
}

beforeAll(async () => {
  await sql`insert into public.account (id, name) values (${account}, 'CR-009 p2 CI'), (${other}, 'CR-009 p2 other')`;
  const [t] = await sql<{ id: string }[]>`
    insert into public.thread (account_id, title) values (${account}, 'VAT') returning id`;
  threadId = t!.id;
  const [ft] = await sql<{ id: string }[]>`
    insert into public.thread (account_id, title) values (${other}, 'Other') returning id`;
  ownerMessage = await message(account, threadId, 'owner');
  replyMessage = await message(account, threadId, 'owner'); // the link only needs a message of the account
  foreignMessage = await message(other, ft!.id, 'owner');
});
afterAll(async () => {
  for (const a of [account, other]) {
    await sql`delete from public.proposal where account_id = ${a}`;
    await sql`delete from public.kb_item where account_id = ${a}`;
    await sql`delete from public.thread where account_id = ${a}`;
    await sql`delete from public.channel_link where account_id = ${a}`;
    await sql`delete from public.account where id = ${a}`;
  }
  await sql.end();
});

async function chatProposal(extra: { choice?: string | null; status?: string; origin?: string } = {}) {
  const status = extra.status ?? 'pending';
  const [row] = await sql<{ id: string }[]>`
    insert into public.proposal (account_id, kind, origin, text, scope, flag, status, decided_at,
      source_thread_id, source_message_id, answer_message_id, choice)
    values (${account}, 'kb_item', ${extra.origin ?? 'chat'}, 'VAT in KSA is 5%.', 'shared', 'conflict', ${status},
      ${status === 'pending' ? null : new Date()}, ${threadId}, ${ownerMessage}, ${replyMessage},
      ${extra.choice ?? null}) returning id`;
  return row!.id;
}

describe('CR-009 part 2 migration (US-062, RULE-078)', () => {
  it('US-062 RULE-078 a chat question links the owner message and the reply; a decided one keeps its choice', async () => {
    const id = await chatProposal();
    await sql`update public.proposal set status = 'accepted', decided_at = now(), choice = 'use_new' where id = ${id}`;
    const [row] = await sql<{ choice: string; source_message_id: string; answer_message_id: string }[]>`
      select choice, source_message_id, answer_message_id from public.proposal where id = ${id}`;
    expect(row).toEqual({
      choice: 'use_new',
      source_message_id: ownerMessage,
      answer_message_id: replyMessage,
    });
    await sql.begin(async (tx) => {
      await tx`select set_config('msq.kb_owner_action', 'on', true)`; // RULE-016
      await tx`
        insert into public.kb_item (account_id, body, scope, source_type, source_thread_id, content_hash)
        values (${account}, 'VAT in KSA is 5%.', 'shared', 'chat', ${threadId}, 'h-chat')`;
    });
  });

  it('RULE-078 a choice needs a decided chat question; unknown choices and kinds are refused', async () => {
    await rejects(() => chatProposal({ choice: 'keep_old' }), 'proposal_choice_check'); // still pending
    await rejects(
      () => chatProposal({ origin: 'correction', status: 'rejected', choice: 'keep_old' }),
      'proposal_choice_check',
    );
    await rejects(() => chatProposal({ status: 'accepted', choice: 'maybe' }), 'proposal_choice_check');
    await rejects(
      () =>
        sql.begin(async (tx) => {
          await tx`select set_config('msq.kb_owner_action', 'on', true)`;
          await tx`
            insert into public.kb_item (account_id, body, scope, source_type, content_hash)
            values (${account}, 'x', 'shared', 'telegram', 'h-x')`;
        }),
      'kb_item_source_type_check',
    );
  });

  it('RULE-078 the message links stay in one account; deleting a message clears only that link', async () => {
    await rejects(
      () => sql`
        insert into public.proposal (account_id, kind, origin, text, scope, source_message_id)
        values (${account}, 'kb_item', 'chat', 'x', 'shared', ${foreignMessage})`,
      'proposal_source_message_fk',
    );
    const id = await chatProposal();
    await sql`delete from public.message where id = ${replyMessage}`;
    const [row] = await sql<
      { account_id: string; source_message_id: string; answer_message_id: string | null }[]
    >`
      select account_id, source_message_id, answer_message_id from public.proposal where id = ${id}`;
    expect(row).toEqual({ account_id: account, source_message_id: ownerMessage, answer_message_id: null });
  });

  it('ADR-012 amendment the Telegram card is a channel action of kind kb_question', async () => {
    const [link] = await sql<{ id: string }[]>`
      insert into public.channel_link (account_id, channel, external_user_id)
      values (${account}, 'telegram', ${`ci-${account}`}) returning id`;
    await sql`
      insert into ops.channel_action (account_id, link_id, kind, payload, expires_at)
      values (${account}, ${link!.id}, 'kb_question', '{}'::jsonb, now() + interval '7 days')`;
    await rejects(
      () => sql`
        insert into ops.channel_action (account_id, link_id, kind, payload, expires_at)
        values (${account}, ${link!.id}, 'poll', '{}'::jsonb, now() + interval '1 hour')`,
      'channel_action_kind_check',
    );
  });
});
