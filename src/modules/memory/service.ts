import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { JobQueue } from '@/lib/jobs';
import type { Clock } from '@/lib/time/clock';
import { estimateTokens, SHORT_ANSWER_OUTPUT_TOKENS, type ModelGateway } from '@/modules/ai';
import { contentHash, orQuery } from '@/modules/kb';
import { wrapUntrusted } from '@/modules/web';

import { hasSecret, LEARN_PROMPT, parseLearned, worthReading, type Learned, type MemoryKind } from './learn';
import * as repo from './repo';

/** RULE-165 (P). */
export const MAX_MEMORIES = 200;
export const MEMORY_TOKEN_BUDGET = 500;
const PREFERENCES = 5;
const FACTS = 8;
/** `memory.learn`: the first try and one more (EC-335). */
export const LEARN_ATTEMPTS = 2;

/** API `AgentMemory`. */
export interface AgentMemory {
  id: string;
  agentId: string;
  kind: MemoryKind;
  content: string;
  edited: boolean;
  /** When the person said it last. */
  date: string;
}

/** API-251. */
export interface AgentMemories {
  enabled: boolean;
  agents: { agentId: string; nameEn: string; nameAr: string; memories: AgentMemory[] }[];
}

export interface LearnInput {
  messageId: string;
  /** The person's own words, without mentions and without files (RULE-069). */
  text: string;
  replies: { agentId: string }[];
}

/** The light model did not answer: try once more. */
export class LearnRetry extends Error {
  readonly code = 'AI_UNAVAILABLE';
}

const toApi = (row: repo.MemoryRow): AgentMemory => ({
  id: row.id,
  agentId: row.agent_id,
  kind: row.kind,
  content: row.content,
  edited: row.edited,
  date: new Date(row.seen_at).toISOString(),
});

/** What the agent gets: data with dates, below the Knowledge Base (ADR-046 §2.3). Newest first, so the newer entry wins. */
export function memoryBlock(memories: { content: string; seen_at: Date }[]): string[] {
  if (memories.length === 0) return [];
  const newestFirst = [...memories].sort(
    (a, b) => new Date(b.seen_at).getTime() - new Date(a.seen_at).getTime(),
  );
  return [
    'What you remember about this person from earlier talks, newest first. Use what fits without a citation number. The Knowledge Base ' +
      'items and the current message win; among these entries the newer one wins.',
    wrapUntrusted(
      'memory',
      'memory',
      newestFirst.map((m) => `- (${new Date(m.seen_at).toISOString().slice(0, 10)}) ${m.content}`).join('\n'),
    ),
  ];
}

/**
 * CR-032 (US-162; FR-182; RULE-165; ADR-046 §2): what an agent remembers about one person. Only this person reads and changes
 * it; nothing here writes to the Knowledge Base (RULE-016).
 */
export class MemoryService {
  constructor(private readonly deps: { db: Db; clock: Clock; gateway: ModelGateway; jobs: JobQueue }) {}

  /** Engine hook: the message of a finished turn is read in the background, so the answer never waits. */
  async afterTurn(accountId: string, turnId: string): Promise<void> {
    const { db, jobs } = this.deps;
    const jobId = await jobs.enqueue(db, {
      accountId,
      kind: 'memory.learn',
      payload: { turnId },
      dedupeKey: `memory.learn:${turnId}`,
      maxAttempts: LEARN_ATTEMPTS,
    });
    if (jobId) jobs.start(jobId);
  }

  private async read(accountId: string, text: string): Promise<Learned[] | null> {
    const { gateway } = this.deps;
    if (!(await gateway.hasChatConnection(accountId))) return [];
    const result = await gateway.stream({
      accountId,
      agentId: null,
      jobKind: 'agent_memory',
      preferred: await gateway.lightModel(accountId),
      system: LEARN_PROMPT,
      messages: [{ role: 'user', content: text.slice(0, 8_000) }],
      maxOutputTokens: SHORT_ANSWER_OUTPUT_TOKENS,
    });
    return result.status === 'complete' && result.text.trim() ? parseLearned(result.text, text) : null;
  }

  /** Job `memory.learn`: the number of entries kept or renewed for each agent that answered. */
  async learn(accountId: string, input: LearnInput): Promise<number> {
    const { db, clock } = this.deps;
    const agentIds = [...new Set(input.replies.map((r) => r.agentId))];
    const text = input.text.trim();
    if (agentIds.length === 0 || !worthReading(text) || !(await repo.isOn(db, accountId))) return 0;
    const learned = await this.read(accountId, text).catch(() => null);
    if (learned === null) throw new LearnRetry();
    if (learned.length === 0) return 0;
    const now = clock.now();
    await db.transaction(async (tx) => {
      if (!(await repo.isOn(tx, accountId))) return; // switched off meanwhile
      for (const agentId of agentIds) {
        for (const entry of learned)
          await repo.keep(tx, {
            accountId,
            agentId,
            messageId: input.messageId,
            entry,
            hash: contentHash(entry.content),
            now,
          });
        await repo.trim(tx, accountId, agentId, MAX_MEMORIES);
      }
    });
    return learned.length;
  }

  /** For one answer: the newest preferences and the best matching facts, within `budget` tokens. */
  async recall(
    accountId: string,
    agentId: string,
    question: string,
    budget: number,
  ): Promise<repo.MemoryRow[]> {
    const { db } = this.deps;
    if (budget <= 0 || !(await repo.isOn(db, accountId))) return [];
    const rows = await repo.matching(db, accountId, agentId, orQuery(question), {
      preferences: PREFERENCES,
      facts: FACTS,
    });
    let used = 0;
    return rows.filter((r) => {
      used += estimateTokens(r.content) + 10;
      return used <= Math.min(budget, MEMORY_TOKEN_BUDGET);
    });
  }

  /** API-251. */
  async list(accountId: string): Promise<AgentMemories> {
    const { db } = this.deps;
    const agents = new Map<string, AgentMemories['agents'][number]>();
    for (const row of await repo.list(db, accountId)) {
      const agent = agents.get(row.agent_id) ?? {
        agentId: row.agent_id,
        nameEn: row.name_en,
        nameAr: row.name_ar,
        memories: [],
      };
      agent.memories.push(toApi(row));
      agents.set(row.agent_id, agent);
    }
    return { enabled: await repo.isOn(db, accountId), agents: [...agents.values()] };
  }

  /** API-252. */
  async change(accountId: string, id: string, content: string): Promise<AgentMemory> {
    const { db, clock } = this.deps;
    if (hasSecret(content)) throw new AppError('MEMORY_NOT_ALLOWED'); // EC-331
    if (!(await repo.find(db, accountId, id))) throw new AppError('NOT_FOUND');
    if (!(await repo.change(db, accountId, id, content, contentHash(content), clock.now())))
      throw new AppError('CONFLICT', { detail: 'This agent already remembers that.' });
    const row = await repo.find(db, accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    return toApi(row);
  }

  /** API-253. */
  async remove(accountId: string, id: string): Promise<void> {
    if (!(await repo.remove(this.deps.db, accountId, id))) throw new AppError('NOT_FOUND');
  }

  /** API-254. */
  removeAll(accountId: string, agentId: string): Promise<void> {
    return repo.removeAll(this.deps.db, accountId, agentId);
  }

  /** API-255: the entries stay when it is off. */
  async setEnabled(enabled: boolean): Promise<{ enabled: boolean }> {
    await repo.setOn(this.deps.db, enabled);
    return { enabled };
  }
}
