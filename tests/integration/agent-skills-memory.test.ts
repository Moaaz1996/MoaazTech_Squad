import { randomUUID } from 'node:crypto';

import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PUT as putAvailability } from '@/app/api/v1/account/agents/[agentId]/availability/route';
import { DELETE as removeMember } from '@/app/api/v1/account/members/[userId]/route';
import { DELETE as deleteMemory, PATCH as patchMemory } from '@/app/api/v1/memories/[memoryId]/route';
import {
  DELETE as deleteMemories,
  GET as listMemories,
  PUT as switchMemory,
} from '@/app/api/v1/memories/route';
import { GET as listSkills } from '@/app/api/v1/skills/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { POST as createThread } from '@/app/api/v1/threads/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';
import { LEARN_PROMPT } from '@/modules/memory/learn';
import type { AgentMemories, AgentMemory } from '@/modules/memory';
import { buildExport } from '@/modules/privacy/export';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';
import { connectAi } from './support/slice7';

/** CR-032 (US-161, US-162; RULE-164, RULE-165; EC-328..EC-336): TC-553, TC-555, TC-557. */

interface Person {
  userId: string;
  cookie: string;
}
interface Skill {
  agentId: string;
  key: string;
  nameEn: string;
}
interface Msg {
  authorType: string;
  agent: { agentId: string } | null;
  content: string;
  systemCode: string | null;
  skill?: { agentId: string; name: string | null };
}

let app: TestApp;
let team: string;
let sara: Person; // team owner
let ali: Person;
let legal: string;
let finance: string;

const json = async <T>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const refused = async (res: Response, status: number, code: string) =>
  expect((await json<{ code: string }>(res, status)).code).toBe(code);

async function sessionOf(userId: string): Promise<Person> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [team, userId, sha256Hex(token), app.clock.now()],
  );
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}
const request = (who: Person, method: string, url: string, body?: unknown) =>
  apiRequest(method, url, {
    cookie: who.cookie,
    account: team,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });

const skills = async (who: Person) =>
  (await json<{ items: Skill[] }>(await call(listSkills, request(who, 'GET', '/skills')))).items;
const memories = async (who: Person) => {
  const body = await json<AgentMemories>(await call(listMemories, request(who, 'GET', '/memories')));
  expect(contractErrors('AgentMemories', body)).toEqual([]);
  return body;
};
const remembered = async (who: Person, agentId = legal) =>
  ((await memories(who)).agents.find((a) => a.agentId === agentId)?.memories ?? []).map((m) => m.content);
const memoryOf = async (who: Person): Promise<AgentMemory> => (await memories(who)).agents[0]!.memories[0]!;
const thread = async (who: Person) =>
  (await json<{ id: string }>(await call(createThread, request(who, 'POST', '/threads', {})), 201)).id;
const post = (who: Person, threadId: string, body: object) =>
  call(sendMessage, request(who, 'POST', `/threads/${threadId}/messages`, body), { threadId });
async function talk(who: Person, body: object, threadId?: string): Promise<Msg[]> {
  const id = threadId ?? (await thread(who));
  const sent = await post(who, id, body);
  expect(sent.status, await sent.clone().text()).toBe(202);
  await app.settle();
  const page = await json<{ items: Msg[] }>(
    await call(listMessages, request(who, 'GET', `/threads/${id}/messages?limit=100`), { threadId: id }),
  );
  for (const m of page.items) expect(contractErrors('Message', m)).toEqual([]);
  return page.items;
}
/** The model that answers, and the light model that lists what to remember. */
const model = (learned: { kind: string; text: string }[] | 'down', reply = 'Here is the answer.') =>
  app.models.use((_target, { system }) =>
    system !== LEARN_PROMPT
      ? { chunks: [reply] }
      : learned === 'down'
        ? { status: 500 }
        : { chunks: [JSON.stringify({ memories: learned })] },
  );
const learnCalls = () => app.models.calls.filter((c) => c.system === LEARN_PROMPT);
const answers = () => app.models.calls.filter((c) => c.system !== LEARN_PROMPT);
const wholePrompt = (c: { system: string; messages: { text: string }[] }) =>
  c.system + c.messages.map((m) => m.text).join('\n');
const FACT = 'We are 12 people in Riyadh';
const teach = (who: Person, agent = legal, text = FACT) => {
  model([{ kind: 'fact', text }]);
  return talk(who, { content: `${text} and we want to know more.`, agentIds: [agent] });
};

beforeAll(async () => {
  app = await createTestApp();
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await sessionOf(app.owner.userId);
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'));
  await connectAi(app, team);
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)`,
    [team],
  );
  const agents = await app.db.query<{ id: string; slug: string }>(
    `select id, slug from public.agent where account_id = $1`,
    [team],
  );
  legal = agents.find((a) => a.slug === 'legal')!.id;
  finance = agents.find((a) => a.slug === 'finance')!.id;
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from public.agent_memory');
  await app.db.query('delete from public.thread');
  await app.db.query('delete from public.agent_member');
  await app.db.query(`update public.agent set availability = 'all' where account_id = $1`, [team]);
  await app.db.query(`update public.membership set agent_memory = true`);
  app.models.reset();
});

describe('TC-553 skills in the chat (US-161, RULE-164)', () => {
  it('every built-in agent has three skills, without the method', async () => {
    const list = await skills(ali);
    for (const item of list) expect(contractErrors('AgentSkill', item)).toEqual([]);
    const count = new Map<string, number>();
    for (const s of list) count.set(s.agentId, (count.get(s.agentId) ?? 0) + 1);
    expect(count.size).toBeGreaterThanOrEqual(7);
    expect(new Set(count.values())).toEqual(new Set([3]));
    expect(JSON.stringify(list)).not.toContain('method');
  });

  it('EC-330 a member without the agent neither sees nor uses its skills', async () => {
    const [skill] = (await skills(ali)).filter((s) => s.agentId === finance);
    await call(
      putAvailability,
      request(sara, 'PUT', `/account/agents/${finance}/availability`, {
        mode: 'chosen',
        memberIds: [sara.userId],
      }),
      { agentId: finance },
    );
    expect((await skills(ali)).some((s) => s.agentId === finance)).toBe(false);
    expect((await skills(sara)).some((s) => s.agentId === finance)).toBe(true);
    const res = await post(ali, await thread(ali), {
      content: 'Plan my budget',
      skill: { agentId: finance, key: skill!.key },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(answers()).toHaveLength(0);
  });

  it('the agent of the skill is called with its method, only for this message; the message shows the name', async () => {
    const skill = (await skills(ali)).find((s) => s.agentId === legal)!;
    const [{ method }] = (await app.db.query<{ method: string }>(
      `select s ->> 'method' as method from platform.catalogue_agent c
       join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id and v.version = c.current_version,
            jsonb_array_elements(v.skills) s
       where c.slug = 'legal' and s ->> 'key' = $1`,
      [skill.key],
    )) as [{ method: string }];
    model([]);
    const id = await thread(ali);
    const first = await talk(
      ali,
      { content: 'Lease for a shop', skill: { agentId: legal, key: skill.key } },
      id,
    );
    expect(first.find((m) => m.authorType === 'owner')!.skill).toEqual({
      agentId: legal,
      name: skill.nameEn,
    });
    expect(first.find((m) => m.authorType === 'agent')!.agent!.agentId).toBe(legal);
    expect(answers()[0]!.system).toContain(method);
    app.models.calls.length = 0;
    await talk(ali, { content: 'Thank you, go on please' }, id);
    expect(wholePrompt(answers()[0]!)).not.toContain(method);
  });

  it('another agent of the same message does not get the method (EC-329)', async () => {
    const skill = (await skills(ali)).find((s) => s.agentId === legal)!;
    model([]);
    const list = await talk(ali, {
      content: 'Lease for a shop',
      agentIds: [finance],
      skill: { agentId: legal, key: skill.key },
    });
    expect(new Set(list.filter((m) => m.authorType === 'agent').map((m) => m.agent!.agentId))).toEqual(
      new Set([legal, finance]),
    );
    const withMethod = answers().filter((c) => /skill/iu.test(c.system) && c.system.includes(skill.nameEn));
    expect(answers()).toHaveLength(2);
    expect(withMethod.length).toBeLessThanOrEqual(1);
  });

  it('EC-328 a skill that is gone does not stop the message; the answer says so', async () => {
    model([]);
    const list = await talk(ali, {
      content: 'Lease for a shop',
      skill: { agentId: legal, key: 'not-there-any-more' },
    });
    expect(list.find((m) => m.authorType === 'owner')!.skill).toEqual({ agentId: legal, name: null });
    const reply = list.find((m) => m.authorType === 'agent')!;
    expect(reply.systemCode).toBe('SKILL_GONE');
    expect(reply.content).toContain('no longer available');
  });
});

describe('TC-555 what an agent learns (US-162, RULE-165)', () => {
  it('keeps a fact of the person, uses it in the next chat, and gives it to no other agent', async () => {
    await teach(ali);
    expect(await remembered(ali)).toEqual([FACT]);
    expect(await remembered(ali, finance)).toEqual([]);
    app.models.calls.length = 0;
    await talk(ali, { content: 'How many people are we?', agentIds: [legal] });
    expect(wholePrompt(answers()[0]!)).toContain(FACT);
    app.models.calls.length = 0;
    await talk(ali, { content: 'How many people are we?', agentIds: [finance] });
    expect(wholePrompt(answers()[0]!)).not.toContain(FACT);
  });

  it('EC-333 the same fact again is one entry; EC-331 a password is never kept', async () => {
    await teach(ali);
    await teach(ali);
    expect(await remembered(ali)).toEqual([FACT]);
    await teach(ali, legal, 'My password is Falcon99 for the portal');
    expect(await remembered(ali)).toEqual([FACT]);
  });

  it('EC-332 what the model invents or a question says is not kept; nothing goes to the knowledge', async () => {
    model([{ kind: 'fact', text: 'The company won a national award' }]);
    await talk(ali, { content: `${FACT} and we want to know more.`, agentIds: [legal] });
    expect(await remembered(ali)).toEqual([]);
    app.models.calls.length = 0;
    await talk(ali, { content: 'How many days of leave do we give?', agentIds: [legal] });
    expect(learnCalls()).toHaveLength(0);
  });

  it('EC-335 the light model is down: the answer is there, nothing is kept and no error is shown', async () => {
    model('down');
    const list = await talk(ali, { content: `${FACT} and we want to know more.`, agentIds: [legal] });
    expect(list.find((m) => m.authorType === 'agent')!.content).toContain('Here is the answer.');
    expect(await remembered(ali)).toEqual([]);
  });
});

describe('TC-557 the memory belongs to the person (US-162, SEC-098)', () => {
  it('nobody else sees, changes, deletes or uses it, also not the owner of the team', async () => {
    await teach(ali);
    const entry = await memoryOf(ali);
    expect((await memories(sara)).agents).toEqual([]);
    const one = (method: string, body?: unknown) =>
      call(
        method === 'DELETE' ? deleteMemory : patchMemory,
        request(sara, method, `/memories/${entry.id}`, body),
        { memoryId: entry.id },
      );
    await refused(await one('PATCH', { content: 'Changed' }), 404, 'NOT_FOUND');
    await refused(await one('DELETE'), 404, 'NOT_FOUND');
    expect((await call(deleteMemories, request(sara, 'DELETE', `/memories?agentId=${legal}`))).status).toBe(
      204,
    );
    expect(await remembered(ali)).toEqual([FACT]);
    app.models.calls.length = 0;
    model([]);
    await talk(sara, { content: 'How many people are we?', agentIds: [legal] });
    expect(wholePrompt(answers()[0]!)).not.toContain(FACT);
  });

  it('the person corrects and deletes entries; a password is refused', async () => {
    await teach(ali);
    const { id } = await memoryOf(ali);
    const change = (content: string) =>
      call(patchMemory, request(ali, 'PATCH', `/memories/${id}`, { content }), { memoryId: id });
    const changed = await json<AgentMemory>(await change('We are 15 people in Jeddah'));
    expect(contractErrors('AgentMemory', changed)).toEqual([]);
    expect(changed).toMatchObject({ content: 'We are 15 people in Jeddah', edited: true });
    await refused(await change('My password is Falcon99'), 422, 'MEMORY_NOT_ALLOWED');
    await refused(await change('x'.repeat(301)), 400, 'VALIDATION_FAILED');
    expect(
      (await call(deleteMemory, request(ali, 'DELETE', `/memories/${id}`), { memoryId: id })).status,
    ).toBe(204);
    expect((await memories(ali)).agents).toEqual([]);
  });

  it('EC-334 off: nothing is read, kept or used; the entries stay and it is only for this person', async () => {
    await teach(ali);
    const set = (enabled: boolean) => call(switchMemory, request(ali, 'PUT', '/memories', { enabled }));
    expect(await json(await set(false))).toEqual({ enabled: false });
    app.models.calls.length = 0;
    model([{ kind: 'fact', text: 'We sell coffee machines in Dammam' }]);
    await talk(ali, {
      content: 'We sell coffee machines in Dammam. How many people are we?',
      agentIds: [legal],
    });
    expect(learnCalls()).toHaveLength(0);
    expect(wholePrompt(answers()[0]!)).not.toContain(FACT);
    expect(await memories(ali)).toMatchObject({
      enabled: false,
      agents: [{ memories: [{ content: FACT }] }],
    });
    expect((await memories(sara)).enabled).toBe(true);
    await set(true);
    expect((await memories(ali)).enabled).toBe(true);
  });

  it('EC-336 it is in the export of the person only, also when the agent is not available any more', async () => {
    await teach(ali);
    await call(
      putAvailability,
      request(sara, 'PUT', `/account/agents/${legal}/availability`, {
        mode: 'chosen',
        memberIds: [sara.userId],
      }),
      { agentId: legal },
    );
    expect(await remembered(ali)).toEqual([FACT]);
    const exported = async (who: Person) => {
      const { zip } = await withAccountContext({ accountId: team, userId: who.userId, actor: 'member' }, () =>
        buildExport(app.db, null, team, { createdAt: app.clock.now(), timeZone: 'Asia/Riyadh' }),
      );
      const files = unzipSync(zip);
      return strFromU8(files['agent-memory.json']!) + strFromU8(files['readable/agent-memory.csv']!);
    };
    const own = await exported(ali);
    expect(own.split(FACT)).toHaveLength(3); // once in each file
    expect(await exported(sara)).not.toContain(FACT);
  });

  it('a member who leaves loses the entries with the own knowledge', async () => {
    const omar = await sessionOf(await seedMember(app.pg, team, 'omar@example.test'));
    await teach(omar);
    await teach(ali);
    const left = await call(removeMember, request(sara, 'DELETE', `/account/members/${omar.userId}`), {
      userId: omar.userId,
    });
    expect(left.status).toBeLessThan(300);
    const count = async () =>
      (await app.db.query(`select 1 from public.agent_memory where owner_user_id = $1`, [omar.userId]))
        .length;
    expect(await count()).toBe(1);
    await app.db.query(`select app.purge_member_items($1, $2, $3)`, [
      team,
      omar.userId,
      new Date(app.clock.now().getTime() + 31 * 86_400_000),
    ]);
    expect(await count()).toBe(0);
    expect(await remembered(ali)).toEqual([FACT]);
  });
});
