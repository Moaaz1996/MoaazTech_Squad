import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { JobQueue } from '@/lib/jobs';
import type { Notify } from '@/modules/notifications';
import type { Locale } from '@/lib/i18n/config';
import { decodeCursor, encodeCursor, pagingOf, refuseBoth, type Paging } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';
import type { ModelGateway } from '@/modules/ai';
import type { KnowledgeCard, KnowledgeQuestion } from '@/modules/kb';
import type { TransferNoticeService } from '@/modules/privacy';

import type { LivePublisher } from './live';
import { MAX_AGENTS_WITHOUT_CONFIRMATION, route, withoutMentionsText } from './routing';
import * as repo from './repo';
import {
  MAX_DOCUMENTS,
  MAX_MESSAGE_CHARS,
  MAX_PINNED_THREADS,
  THREAD_TITLE_MAX,
  type SendMessageInput,
} from './schemas';
import { signConfirmToken, signRealtimeToken, verifyConfirmToken } from './tokens';

/** API AgentRef. */
export interface AgentRef {
  agentId: string;
  name: string;
}

/** API Thread. */
export interface ThreadAgent {
  agentId: string | null;
  name: string;
}

export interface Thread {
  id: string;
  title: string;
  status: 'active' | 'archived' | 'trashed';
  pinned: boolean;
  /** CR-012 (RULE-080): when the thread was pinned; null when not pinned. */
  pinnedAt: string | null;
  lastMessageAt: string | null;
  lastAddressees: AgentRef[];
  /** RULE-187, in lists: every agent that answered or that the last message was sent to; `agentId` null: a deleted agent. */
  agents?: ThreadAgent[];
  purgeAt: string | null;
  createdAt: string;
}

/** API Citation (RULE-014, FR-021). */
export interface Citation {
  kind: 'web' | 'kb' | 'document' | 'expertise' | 'mail' | 'meeting';
  title: string;
  url: string | null;
  accessedAt: string | null;
  kbItemId: string | null;
  documentId: string | null;
  stale: boolean;
}

/** API Message. */
export interface Message {
  id: string;
  threadId: string;
  authorType: 'owner' | 'agent' | 'system';
  agent: AgentRef | null;
  channel: 'web' | 'telegram' | 'teams';
  content: string;
  status: repo.MessageStatus;
  mode: repo.MessageMode | null;
  round: number | null;
  turnId: string | null;
  systemCode: string | null;
  citations: Citation[];
  documentIds: string[];
  rating: 'good' | 'needs_correction' | null;
  /** RULE-164: the skill this message asked for; `name` is null when it is gone (EC-328). */
  skill?: { agentId: string; name: string | null };
  /** CR-009 (RULE-078, D-8): the knowledge card under an agent reply, up to 5 lines. */
  knowledgeQuestions?: KnowledgeQuestion[];
  /** CR-009: further questions of this reply waiting on the Suggestions tab. */
  moreKnowledgeQuestions?: number;
  createdAt: string;
}

/** A finished turn's owner message and replies, for the knowledge check (CR-009, RULE-078). */
export interface TurnForCheck {
  threadId: string;
  messageId: string;
  channel: 'web' | 'telegram' | 'teams';
  /** The owner's own words, without mentions (RULE-069: attachments are never part of it). */
  text: string;
  replies: { messageId: string; agentId: string }[];
}

export interface ChatTurn {
  id: string;
  status: repo.TurnStatus;
  discuss: boolean;
  currentRound: number;
}

export interface RoutingNoticeApi {
  code: 'AGENT_NOT_FOUND' | 'AGENT_DISABLED' | 'AGENT_NOT_AVAILABLE';
  mention: string;
  suggestions: AgentRef[];
}

export interface SendMessageAccepted {
  messageId: string;
  turnId: string;
  addressees: AgentRef[];
  notices: RoutingNoticeApi[];
  queued: boolean;
  realtimeChannel: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ChatDeps {
  db: Db;
  clock: Clock;
  gateway: ModelGateway;
  notices: TransferNoticeService;
  /** RULE-164: the skills of the agents that the person of the request may use now. */
  skills: () => Promise<(repo.MessageSkill & { nameEn: string; nameAr: string })[]>;
  /** Key for confirmation tokens (derived from the server key). */
  confirmKey: Buffer;
  /** Supabase JWT secret for Realtime tokens; API-044 answers 503 without it. */
  realtimeJwtSecret?: string;
  /** ADR-007: turns run as `chat.run_thread` jobs, started at once after the response (TD-016). */
  jobs: JobQueue;
  /** NotificationService (US-039): the RULE-018 purge notice. */
  notify?: Notify;
  /** CR-009 (RULE-075): deletes the stored objects of chat attachments purged with their conversation. */
  deleteObjects?: (keys: string[]) => Promise<void>;
  /** RULE-181: the same, but an error of the storage is thrown. */
  deleteObjectsNow?: (keys: string[]) => Promise<void>;
  /** CR-009 (RULE-078): the knowledge cards of agent replies (kb module). */
  knowledgeCards?: (accountId: string, messageIds: string[]) => Promise<Map<string, KnowledgeCard>>;
  /** Live events (ADR-017): the card under a reply changed. */
  live?: LivePublisher;
}

const iso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

/** RULE-008: the title is the first message, whitespace collapsed, at most 80 characters. */
export function titleFrom(content: string): string {
  return Array.from(content.replace(/\s+/gu, ' ').trim()).slice(0, THREAD_TITLE_MAX).join('').trim();
}

function agentRef(agent: Pick<repo.AgentLite, 'id' | 'name_en' | 'name_ar'>, locale: Locale): AgentRef {
  return { agentId: agent.id, name: locale === 'ar' ? agent.name_ar : agent.name_en };
}

function pageCursor(cursor: string | undefined): { at: string; id: string } | null {
  if (cursor === undefined) return null;
  const { at, id } = decodeCursor(cursor);
  if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
    });
  }
  return { at, id };
}

/** One thread's activity in a period (daily report). */
export interface ThreadActivity {
  threadId: string;
  title: string;
  agents: { id: string; nameEn: string; nameAr: string; disclaimer: 'legal' | 'finance' | 'hr' | null }[];
  messages: { author: string; text: string }[];
}

const attachmentKeys = (attachments: repo.AttachmentKeys[]) =>
  attachments.flatMap((a) => (a.text_key ? [a.storage_key, a.text_key] : [a.storage_key]));

export class ChatService {
  constructor(private readonly deps: ChatDeps) {}

  // --- Mapping ----------------------------------------------------------------------------------------------

  private async agentMap(accountId: string): Promise<Map<string, repo.AgentLite>> {
    return new Map((await repo.listAgentsLite(this.deps.db, accountId)).map((a) => [a.id, a]));
  }

  private threadToApi(row: repo.ThreadRow, agents: Map<string, repo.AgentLite>, locale: Locale): Thread {
    return {
      id: row.id,
      title: row.title ?? '',
      status: row.trashed_at ? 'trashed' : row.status,
      pinned: row.pinned,
      pinnedAt: iso(row.pinned_at),
      lastMessageAt: iso(row.last_message_at),
      lastAddressees: row.last_addressees.flatMap((id) => {
        const a = agents.get(id);
        return a ? [agentRef(a, locale)] : [];
      }),
      purgeAt: iso(row.purge_at),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private messageToApi(row: repo.MessageRow, agents: Map<string, repo.AgentLite>, locale: Locale): Message {
    const agent = row.agent_id ? agents.get(row.agent_id) : undefined;
    return {
      id: row.id,
      threadId: row.thread_id,
      authorType: row.author_type,
      agent: agent ? agentRef(agent, locale) : null,
      channel: row.channel,
      content: row.content,
      status: row.status,
      mode: row.mode,
      round: row.round,
      turnId: row.turn_id,
      systemCode: row.system_code,
      citations: (row.citations ?? []).map((c) => ({
        kind: c.kind,
        title: c.title ?? '',
        url: c.url,
        accessedAt: c.accessedAt ? new Date(c.accessedAt).toISOString() : null,
        kbItemId: c.kbItemId,
        documentId: c.documentId,
        stale: Boolean(c.stale),
      })),
      documentIds: row.document_ids ?? [],
      rating: row.rating,
      ...(row.skill
        ? {
            skill: {
              agentId: row.skill.agentId,
              name: locale === 'ar' ? row.skill.nameAr : row.skill.nameEn,
            },
          }
        : {}),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private async liveThread(accountId: string, threadId: string): Promise<repo.ThreadRow> {
    const thread = await repo.findThread(this.deps.db, accountId, threadId);
    if (!thread || thread.trashed_at) throw new AppError('NOT_FOUND');
    return thread;
  }

  // --- Threads (API-034..039) ---------------------------------------------------------------------------

  async listThreads(
    accountId: string,
    query: {
      q?: string;
      status: 'active' | 'archived' | 'trashed';
      cursor?: string;
      page?: number;
      limit: number;
    },
    locale: Locale,
  ): Promise<Page<Thread> & { paging?: Paging }> {
    refuseBoth(query);
    const { db, clock } = this.deps;
    const now = clock.now();
    await this.purgeExpired(accountId);
    const q = query.q ? query.q : null;
    const after = pageCursor(query.cursor);
    // CR-012 (RULE-080, D-9): without a search, the first page of Active or Archived starts with every pinned
    // thread of that status (at most 10), most recently pinned first; the cursor continues the unpinned part.
    const pinnedFirst = q === null && query.status !== 'trashed';
    const search = { accountId, status: query.status, q, now };
    // RULE-188: the pinned ones stand on the first page and do not count for its length.
    let paging: Paging | undefined;
    if (query.page !== undefined) {
      const [total, others] = await Promise.all([
        repo.countThreads(db, search),
        pinnedFirst ? repo.countThreads(db, { ...search, pinned: 'exclude' }) : undefined,
      ]);
      paging = pagingOf(query.page, query.limit, total, others);
    }
    const pinned =
      pinnedFirst && after === null && (paging?.page ?? 1) === 1
        ? await repo.listThreads(db, {
            accountId,
            status: query.status,
            q,
            now,
            after: null,
            limit: MAX_PINNED_THREADS,
            pinned: 'only',
          })
        : [];
    const rows = await repo.listThreads(db, {
      accountId,
      status: query.status,
      q,
      now,
      after,
      limit: query.limit + 1,
      offset: paging ? (paging.page - 1) * query.limit : 0,
      pinned: pinnedFirst ? 'exclude' : 'any',
    });
    const shown = [...pinned, ...rows.slice(0, query.limit)];
    const [agents, answered] = await Promise.all([
      this.agentMap(accountId),
      repo.answeredBy(
        db,
        accountId,
        shown.map((r) => r.id),
      ),
    ]);
    const items = shown.map((r) => {
      const ids = answered.flatMap((a) => (a.thread_id === r.id ? [a.agent_id] : []));
      return {
        ...this.threadToApi(r, agents, locale),
        agents: [...new Set([...ids, ...r.last_addressees])].flatMap((id): ThreadAgent[] => {
          const agent = id === null ? undefined : agents.get(id);
          if (agent) return [agentRef(agent, locale)];
          return id === null ? [{ agentId: null, name: '' }] : [];
        }),
      };
    });
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last
        ? encodeCursor({ at: new Date(last.last_message_at ?? last.created_at).toISOString(), id: last.id })
        : null,
      ...(paging && { paging }),
    };
  }

  async createThread(accountId: string, title: string | undefined, locale: Locale): Promise<Thread> {
    const row = await repo.insertThread(this.deps.db, accountId, title ?? null);
    return this.threadToApi(row, new Map(), locale);
  }

  async getThread(accountId: string, id: string, locale: Locale): Promise<Thread> {
    const row = await repo.findThread(this.deps.db, accountId, id);
    if (!row || (row.purge_at && new Date(row.purge_at) <= this.deps.clock.now()))
      throw new AppError('NOT_FOUND');
    return this.threadToApi(row, await this.agentMap(accountId), locale);
  }

  async updateThread(
    accountId: string,
    id: string,
    patch: { title?: string; status?: 'active' | 'archived'; pinned?: boolean },
    locale: Locale,
  ): Promise<Thread> {
    await this.liveThread(accountId, id);
    try {
      // The pin limit is checked at commit (deferred trigger), so the update runs in its own transaction.
      await this.deps.db.transaction((tx) => repo.updateThread(tx, accountId, id, patch));
    } catch (error) {
      if (error instanceof Error && error.message.includes('PIN_LIMIT_REACHED')) {
        throw new AppError('PIN_LIMIT_REACHED', {
          detail: `At most ${MAX_PINNED_THREADS} conversations can be pinned.`,
        });
      }
      throw error;
    }
    return this.getThread(accountId, id, locale);
  }

  /** API-038: to the Trash for 30 days (RULE-008); accepted KB items stay (EC-035). Running replies stop. */
  async trashThread(accountId: string, id: string): Promise<void> {
    const { db, clock } = this.deps;
    await db.transaction(async (tx) => {
      const thread = await repo.findThread(tx, accountId, id, { forUpdate: true });
      if (!thread || thread.trashed_at) throw new AppError('NOT_FOUND');
      await repo.setTrashed(tx, accountId, id, clock.now());
      await tx.query(
        `update public.chat_turn set stop_requested = true,
           status = case when status = 'queued' then 'stopped' else status end
         where account_id = $1 and thread_id = $2 and status in ('queued', 'running', 'stopping')`,
        [accountId, id],
      );
    });
  }

  /** API-039: back from the Trash with all messages; 410 once 30 days have passed. */
  async restoreThread(accountId: string, id: string, locale: Locale): Promise<Thread> {
    const { db, clock } = this.deps;
    const thread = await repo.findThread(db, accountId, id);
    if (!thread || !thread.trashed_at) throw new AppError('NOT_FOUND');
    if (thread.purge_at && new Date(thread.purge_at) <= clock.now()) {
      await this.purgeExpired(accountId);
      throw new AppError('GONE');
    }
    await db.transaction((tx) => repo.setTrashed(tx, accountId, id, null)); // with its attachments (RULE-075)
    return this.getThread(accountId, id, locale);
  }

  /** RULE-008: threads past their 30 days in the Trash are deleted for good (used by the Trash, API-106). */
  /**
   * Chat activity of a period for the daily report (RULE-022/RULE-023), grouped by thread with the agents
   * that replied. At most 400 messages are read; an empty list means a quiet day (no AI call).
   */
  async activity(accountId: string, from: Date, to: Date): Promise<ThreadActivity[]> {
    const rows = await repo.activity(this.deps.db, accountId, from, to, 400);
    const threads = new Map<string, ThreadActivity>();
    for (const r of rows) {
      let t = threads.get(r.thread_id);
      if (!t) {
        t = { threadId: r.thread_id, title: r.thread_title ?? '', agents: [], messages: [] };
        threads.set(r.thread_id, t);
      }
      if (r.author_type === 'agent' && r.agent_id && !t.agents.some((a) => a.id === r.agent_id)) {
        t.agents.push({
          id: r.agent_id,
          nameEn: r.agent_name_en ?? '',
          nameAr: r.agent_name_ar ?? '',
          disclaimer: r.disclaimer,
        });
      }
      t.messages.push({
        author: r.author_type === 'owner' ? 'owner' : (r.agent_name_en ?? 'agent'),
        text: r.content,
      });
    }
    return [...threads.values()];
  }

  async purgeTrash(accountId: string): Promise<void> {
    await this.purgeExpired(accountId);
  }

  /** API-274 (RULE-181): one conversation at once; knowledge taken from it stays (RULE-008). */
  async deleteTrashed(accountId: string, id: string): Promise<void> {
    const gone = await repo.deleteTrashedThread(this.deps.db, accountId, id, async (attachments) =>
      this.deps.deleteObjectsNow?.(attachmentKeys(attachments)),
    );
    if (!gone) throw new AppError('NOT_FOUND');
  }

  /** RULE-008 / RULE-075: expired threads and their attachments, from the database and from file storage. */
  private async purgeExpired(accountId: string): Promise<void> {
    const { attachments } = await repo.purgeExpiredThreads(this.deps.db, accountId, this.deps.clock.now());
    await this.deleteAttachmentObjects(attachments);
  }

  private async deleteAttachmentObjects(attachments: repo.AttachmentKeys[]): Promise<void> {
    const keys = attachmentKeys(attachments);
    if (keys.length > 0) await this.deps.deleteObjects?.(keys).catch(() => undefined);
  }

  /**
   * RULE-018 (US-024): chat history is kept `retention_days` after a thread's last message (pinned threads are
   * kept). Seven days before, the owner gets a notice (once per thread, in the report language, on the
   * channels chosen for system alerts); then the thread is deleted. Runs in the nightly job (DEV-39 closed).
   */
  async applyRetention(accountId: string): Promise<{ noticed: number; purged: number }> {
    const { db, clock } = this.deps;
    const now = clock.now();
    const [settings] = await db.query<{ retention_days: number }>(
      `select retention_days from public.owner_settings where account_id = $1`,
      [accountId],
    );
    if (!settings) return { noticed: 0, purged: 0 };
    // RULE-018 with RULE-075 (TC-219): the thread's chat attachments go with it, files included.
    const purged = await repo.purgeRetainedThreads(db, accountId, { now, days: settings.retention_days });
    await this.deleteAttachmentObjects(purged.attachments);
    const due = await db.query<{ id: string; title: string | null }>(
      `select t.id, t.title from public.thread t
       where t.account_id = $1 and t.trashed_at is null and not t.pinned
         and coalesce(t.last_message_at, t.created_at) <= $2::timestamptz - make_interval(days => $3 - 7)`,
      [accountId, now, settings.retention_days],
    );
    let noticed = 0;
    for (const thread of due) {
      const id = await this.deps.notify?.({
        accountId,
        type: 'system_alert',
        template: 'purgeNotice',
        body: thread.title,
        link: `/chat/${thread.id}`,
        source: { type: 'thread_purge', id: thread.id },
        dedupeKey: `thread_purge:${thread.id}`,
      });
      if (id) noticed += 1;
    }
    return { noticed, purged: purged.threads };
  }

  // --- Messages (API-040, API-041) ----------------------------------------------------------------------------

  async listMessages(
    accountId: string,
    threadId: string,
    query: { cursor?: string; limit: number },
    locale: Locale,
  ): Promise<Page<Message>> {
    const { db } = this.deps;
    await this.liveThread(accountId, threadId);
    const rows = await repo.listMessages(db, {
      accountId,
      threadId,
      after: pageCursor(query.cursor),
      limit: query.limit + 1,
    });
    const agents = await this.agentMap(accountId);
    const items = await this.withCards(
      accountId,
      rows.slice(0, query.limit).map((r) => this.messageToApi(r, agents, locale)),
    );
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor({ at: new Date(last.created_at).toISOString(), id: last.id }) : null,
    };
  }

  /**
   * API-041: validate (RULE-009), route (RULE-001..006), confirm (RULE-003), store the message and a queued
   * turn, and start the runner. Nothing is stored and no AI call is made when routing or confirmation fails.
   */
  async send(
    accountId: string,
    threadId: string,
    input: SendMessageInput,
    locale: Locale,
    options: { channel?: 'telegram' | 'teams' } = {},
  ): Promise<SendMessageAccepted> {
    const { db, clock, gateway, notices } = this.deps;
    await this.liveThread(accountId, threadId);

    const length = Array.from(input.content).length;
    if (length > MAX_MESSAGE_CHARS) {
      throw new AppError('MESSAGE_TOO_LONG', {
        detail: `At most ${MAX_MESSAGE_CHARS} characters (this message has ${length}). Upload long text as a document.`,
        extensions: { maxLength: MAX_MESSAGE_CHARS, length },
      });
    }
    const documentIds = [...new Set(input.documentIds ?? [])];
    if (documentIds.length > MAX_DOCUMENTS) throw new AppError('TOO_MANY_FILES');

    const agents = await repo.listAgentsLite(db, accountId);
    const byId = new Map(agents.map((a) => [a.id, a]));
    const refs = (ids: string[]) =>
      ids.flatMap((id) => {
        const a = byId.get(id);
        return a ? [agentRef(a, locale)] : [];
      });
    const routing = await route(db, accountId, input.content, agents);
    if (routing.rest.trim().length === 0) throw new AppError('MESSAGE_EMPTY');

    const noticesApi: RoutingNoticeApi[] = routing.notices.map((n) => ({
      code: n.code,
      mention: n.mention,
      suggestions: n.suggestionIds.flatMap((id) => {
        const a = byId.get(id);
        return a ? [agentRef(a, locale)] : [];
      }),
    }));

    const skill = await this.skillOf(input.skill, byId);
    // RULE-164: the agent of the skill is called too.
    let addressees = skill ? [...new Set([...routing.addresseeIds, skill.agentId])] : routing.addresseeIds;
    if (routing.mentions.length === 0) {
      // RULE-002: no mention → the picker's agents, else the previous addressees of this thread.
      const thread = await repo.findThread(db, accountId, threadId);
      const chosen = [
        ...(input.agentIds?.length ? input.agentIds : skill ? [] : (thread?.last_addressees ?? [])),
        ...(skill ? [skill.agentId] : []),
      ];
      if (input.agentIds?.some((id) => !byId.has(id))) throw new AppError('NOT_FOUND');
      addressees = [...new Set(chosen)].filter((id) => byId.get(id)?.enabled);
      if (addressees.length === 0) {
        if (input.agentIds?.length) {
          throw new AppError('NO_VALID_ADDRESSEE', { extensions: { notices: [] } });
        }
        throw new AppError('ROUTING_PICKER_REQUIRED');
      }
    } else if (addressees.length === 0) {
      throw new AppError('NO_VALID_ADDRESSEE', { extensions: { notices: noticesApi } }); // RULE-005
    }

    // RULE-003: more than 4 agents, or @team, needs the owner's confirmation before any AI call.
    if (addressees.length > MAX_AGENTS_WITHOUT_CONFIRMATION || routing.team) {
      const subject = {
        accountId,
        threadId,
        content: input.content,
        agentIds: addressees,
        discuss: input.discuss,
      };
      const key = this.deps.confirmKey;
      if (!input.confirmToken || !verifyConfirmToken(key, input.confirmToken, subject, clock.now())) {
        throw new AppError('CONFIRMATION_REQUIRED', {
          detail: `${addressees.length} agents will reply (higher AI use). Continue?`,
          extensions: {
            confirmToken: signConfirmToken(key, subject, clock.now()),
            agents: refs(addressees),
            count: addressees.length,
          },
        });
      }
    }

    if (!(await gateway.hasChatConnection(accountId))) throw new AppError('NO_AI_CONNECTION');
    const provider = await gateway.primaryProvider(accountId, null);
    if (provider) await notices.assertAcknowledged(accountId, provider); // RULE-012

    const result = await db.transaction(async (tx) => {
      const thread = await repo.findThread(tx, accountId, threadId, { forUpdate: true });
      if (!thread || thread.trashed_at) throw new AppError('NOT_FOUND');
      const active = await repo.activeTurns(tx, accountId, threadId);
      const queued = active.length > 0; // EC-007
      const messageId = await repo.insertMessage(tx, {
        accountId,
        threadId,
        turnId: null,
        authorType: 'owner',
        agentId: null,
        content: input.content,
        status: queued ? 'queued' : 'complete',
        mode: null,
        round: null,
        channel: options.channel,
        skill,
      });
      // CR-009 (RULE-074): only this conversation's chat attachments; knowledge files are never attached.
      if (
        (await repo.linkDocuments(tx, { accountId, threadId, messageId, documentIds })) !== documentIds.length
      ) {
        throw new AppError('VALIDATION_FAILED', {
          rule: 'RULE-074',
          fieldErrors: [{ field: 'documentIds', message: 'Attach files uploaded in this conversation.' }],
        });
      }
      const turn = await repo.insertTurn(tx, {
        accountId,
        threadId,
        ownerMessageId: messageId,
        addressees,
        discuss: input.discuss && addressees.length >= 2,
      });
      await repo.setMessageTurn(tx, accountId, messageId, turn.id);
      await repo.touchThread(tx, accountId, threadId, {
        title: thread.title ? null : titleFrom(input.content),
        lastAddressees: addressees,
      });
      return { messageId, turnId: turn.id, queued };
    });

    await this.startRunner(accountId, threadId);
    return {
      messageId: result.messageId,
      turnId: result.turnId,
      addressees: refs(addressees),
      notices: noticesApi,
      queued: result.queued,
      realtimeChannel: `thread:${threadId}`,
    };
  }

  /** EC-328: a skill that is gone does not stop the message; an agent that this person may not use does. */
  private async skillOf(
    wanted: SendMessageInput['skill'],
    agents: Map<string, repo.AgentLite>,
  ): Promise<repo.MessageSkill | null> {
    if (!wanted) return null;
    const agent = agents.get(wanted.agentId);
    if (!agent) throw new AppError('NOT_FOUND');
    if (!agent.enabled) throw new AppError('AGENT_DISABLED');
    const found = (await this.deps.skills()).find(
      (s) => s.agentId === wanted.agentId && s.key === wanted.key,
    );
    return { ...wanted, nameEn: found?.nameEn ?? null, nameAr: found?.nameAr ?? null };
  }

  private async startRunner(accountId: string, threadId: string): Promise<void> {
    const { jobs, db } = this.deps;
    const jobId = await jobs.enqueue(db, { accountId, kind: 'chat.run_thread', payload: { threadId } });
    if (jobId) jobs.start(jobId);
  }

  // --- Turns (API-042, API-043) ----------------------------------------------------------------------------

  private turnToApi(row: repo.TurnRow): ChatTurn {
    return { id: row.id, status: row.status, discuss: row.discuss, currentRound: row.current_round };
  }

  /** API-042: stop a running turn (partial text kept as `stopped`) or cancel a queued one. */
  async stop(accountId: string, threadId: string, turnId: string): Promise<ChatTurn> {
    const { db } = this.deps;
    const turn = await repo.findTurn(db, accountId, turnId);
    if (!turn || turn.thread_id !== threadId) throw new AppError('NOT_FOUND');
    if (turn.status === 'queued') {
      await repo.setTurn(db, accountId, turnId, { status: 'stopped', stopRequested: true });
      if (turn.owner_message_id && !turn.retry_message_id) {
        await repo.setOwnerMessageStatus(db, accountId, turn.owner_message_id, 'stopped');
      }
    } else if (turn.status === 'running' || turn.status === 'stopping') {
      await repo.setTurn(db, accountId, turnId, { status: 'stopping', stopRequested: true });
    } else {
      throw new AppError('TURN_NOT_RUNNING');
    }
    const updated = await repo.findTurn(db, accountId, turnId);
    await this.startRunner(accountId, threadId); // queued owner messages then run
    if (!updated) throw new AppError('NOT_FOUND');
    return this.turnToApi(updated);
  }

  /** API-043: regenerate an incomplete or failed agent reply in place (RULE-052, EC-017). */
  async retry(accountId: string, messageId: string): Promise<ChatTurn> {
    const { db } = this.deps;
    const turn = await db.transaction(async (tx) => {
      const message = await repo.findMessage(tx, accountId, messageId);
      if (!message) throw new AppError('NOT_FOUND');
      const thread = await repo.findThread(tx, accountId, message.thread_id, { forUpdate: true });
      if (!thread || thread.trashed_at) throw new AppError('NOT_FOUND');
      if (
        message.author_type !== 'agent' ||
        !['incomplete', 'failed'].includes(message.status) ||
        !message.agent_id
      ) {
        throw new AppError('CONFLICT', { detail: 'Only incomplete or failed agent replies can be retried.' });
      }
      // RULE-114, RULE-068: a new answer only from an agent that is on and that this person may use.
      const agent = (await repo.listAgentsLite(tx, accountId)).find((a) => a.id === message.agent_id);
      if (!agent?.enabled) throw new AppError('AGENT_DISABLED');
      const original = message.turn_id ? await repo.findTurn(tx, accountId, message.turn_id) : undefined;
      const created = await repo.insertTurn(tx, {
        accountId,
        threadId: message.thread_id,
        ownerMessageId: original?.owner_message_id ?? null,
        addressees: [message.agent_id],
        discuss: false,
        retryMessageId: messageId,
      });
      await repo.setMessageTurn(tx, accountId, messageId, created.id);
      await repo.updateMessage(tx, accountId, messageId, { status: 'queued', systemCode: null });
      return created;
    });
    await this.startRunner(accountId, turn.thread_id);
    return this.turnToApi(turn);
  }

  // --- Channels (ADR-015 inbound; US-043, RULE-002, RULE-043) ----------------------------------------------

  /** The live web thread of a channel conversation; a new one when there is none (or it went to the Trash). */
  async channelThread(accountId: string, threadId: string | null, title: string): Promise<string> {
    if (threadId) {
      const thread = await repo.findThread(this.deps.db, accountId, threadId);
      if (thread && !thread.trashed_at) return threadId;
    }
    return (await repo.insertThread(this.deps.db, accountId, titleFrom(title))).id;
  }

  /**
   * A message from a messaging channel (Telegram), routed with the same code as the web app (ADR-015):
   * RULE-002 no mention → the previous addressees of the channel's thread, else the Coordinator (never the agent
   * picker), and without a Coordinator nobody (RULE-148: no AI call); RULE-043 expert access off → only the Coordinator answers, and a message that mentions an expert is
   * redirected to the web app without any AI call. More than 4 agents (RULE-003) needs the web app's confirmation
   * and throws CONFIRMATION_REQUIRED. Other errors are those of API-041.
   */
  async sendFromChannel(
    accountId: string,
    threadId: string,
    content: string,
    options: { expertAccess: boolean; locale: Locale; channel: 'telegram' | 'teams' },
  ): Promise<
    | { status: 'accepted'; accepted: SendMessageAccepted }
    | { status: 'expert_redirect' }
    | { status: 'no_agent' }
    | { status: 'agent_notice'; notices: RoutingNoticeApi[] }
  > {
    const { db } = this.deps;
    const agents = await repo.listAgentsLite(db, accountId);
    const coordinator = agents.find((a) => a.slug === 'coordinator' && a.is_builtin && a.enabled);
    const routing = await route(db, accountId, content, agents);
    if (routing.mentions.length > 0) {
      const experts = routing.team || routing.addresseeIds.some((id) => id !== coordinator?.id);
      if (!options.expertAccess && experts) return { status: 'expert_redirect' };
      if (routing.addresseeIds.length === 0 && routing.rest.trim().length > 0) {
        const byId = new Map(agents.map((a) => [a.id, a]));
        return {
          status: 'agent_notice',
          notices: routing.notices.map((n) => ({
            code: n.code,
            mention: n.mention,
            suggestions: n.suggestionIds.flatMap((id) => {
              const a = byId.get(id);
              return a ? [agentRef(a, options.locale)] : [];
            }),
          })),
        };
      }
      return {
        status: 'accepted',
        accepted: await this.send(accountId, threadId, { content, discuss: false }, options.locale, {
          channel: options.channel,
        }),
      };
    }
    const thread = await repo.findThread(db, accountId, threadId);
    const enabled = new Set(agents.filter((a) => a.enabled).map((a) => a.id));
    const previous = (thread?.last_addressees ?? []).filter((id) => enabled.has(id));
    const addressees =
      options.expertAccess && previous.length > 0 ? previous : coordinator ? [coordinator.id] : [];
    if (addressees.length === 0) return { status: options.expertAccess ? 'no_agent' : 'expert_redirect' };
    return {
      status: 'accepted',
      accepted: await this.send(
        accountId,
        threadId,
        { content, discuss: false, agentIds: addressees },
        options.locale,
        { channel: options.channel },
      ),
    };
  }

  /** CR-009 (RULE-078): agent replies with questions carry their card (Message.knowledgeQuestions). */
  private async withCards(accountId: string, messages: Message[]): Promise<Message[]> {
    const ids = messages.filter((m) => m.authorType === 'agent').map((m) => m.id);
    if (!this.deps.knowledgeCards || ids.length === 0) return messages;
    const cards = await this.deps.knowledgeCards(accountId, ids);
    return messages.map((m) => {
      const card = cards.get(m.id);
      return card ? { ...m, knowledgeQuestions: card.questions, moreKnowledgeQuestions: card.more } : m;
    });
  }

  /**
   * CR-009 (RULE-078): the owner message of a finished turn and its finished replies (one per agent, in order),
   * for the knowledge check. Null when there is nothing to check.
   */
  async turnForCheck(accountId: string, turnId: string): Promise<TurnForCheck | null> {
    const { db } = this.deps;
    const turn = await repo.findTurn(db, accountId, turnId);
    if (!turn?.owner_message_id) return null;
    const owner = await repo.findMessage(db, accountId, turn.owner_message_id);
    if (!owner || owner.author_type !== 'owner') return null;
    const replies = await repo.checkableReplies(db, accountId, turn.id, turn.retry_message_id);
    return {
      threadId: turn.thread_id,
      messageId: owner.id,
      channel: owner.channel,
      text: withoutMentionsText(owner.content),
      replies: replies.map((r) => ({ messageId: r.id, agentId: r.agent_id })),
    };
  }

  /** Tells an open conversation that the knowledge card under a reply appeared or changed (best effort). */
  async publishKnowledge(threadId: string, messageId: string): Promise<void> {
    await this.deps.live?.publish(threadId, 'message.knowledge', { messageId });
  }

  /** Agent replies of a finished turn whose owner message came from the channel (to deliver them there). */
  async channelReplies(accountId: string, turnId: string, channel: 'telegram' | 'teams'): Promise<string[]> {
    return repo.channelReplies(this.deps.db, accountId, turnId, channel);
  }

  /** One agent reply as a channel shows it: text, sources, status, its agent and thread. */
  async channelReply(
    accountId: string,
    messageId: string,
  ): Promise<{
    threadId: string;
    agent: { nameEn: string; nameAr: string; disclaimer: 'legal' | 'finance' | 'hr' | null } | null;
    content: string;
    status: repo.MessageStatus;
    systemCode: string | null;
    citations: Citation[];
  } | null> {
    const { db } = this.deps;
    const row = await repo.findMessage(db, accountId, messageId);
    if (!row || row.author_type !== 'agent') return null;
    const agent = (await repo.listAgentsLite(db, accountId)).find((a) => a.id === row.agent_id);
    const api = this.messageToApi(row, new Map(), 'en');
    return {
      threadId: row.thread_id,
      agent: agent ? { nameEn: agent.name_en, nameAr: agent.name_ar, disclaimer: agent.disclaimer } : null,
      content: row.content,
      status: row.status,
      systemCode: row.system_code,
      citations: api.citations,
    };
  }

  /** The enabled agents a text mentions, in order (tracking requests on a channel). */
  async mentionedAgents(
    accountId: string,
    text: string,
    locale: Locale,
  ): Promise<{ agentId: string; name: string; coordinator: boolean }[]> {
    const agents = await repo.listAgentsLite(this.deps.db, accountId);
    const routing = await route(this.deps.db, accountId, text, agents);
    return routing.addresseeIds.flatMap((id) => {
      const a = agents.find((x) => x.id === id);
      return a
        ? [
            {
              agentId: a.id,
              name: agentRef(a, locale).name,
              coordinator: a.slug === 'coordinator' && a.is_builtin,
            },
          ]
        : [];
    });
  }

  // --- Realtime (API-044) ----------------------------------------------------------------------------------

  realtimeToken(user: { userId: string; accountId: string; endsAt?: Date }): {
    token: string;
    expiresAt: string;
    channels: string[];
  } {
    const secret = this.deps.realtimeJwtSecret;
    if (!secret) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Live updates are not configured.' });
    const channels = ['thread:*', `notifications:${user.accountId}:${user.userId}`];
    const signed = signRealtimeToken(secret, {
      userId: user.userId,
      topics: channels,
      now: this.deps.clock.now(),
      notAfter: user.endsAt,
    });
    return { token: signed.token, expiresAt: signed.expiresAt.toISOString(), channels };
  }
}
