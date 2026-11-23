import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Locale } from '@/lib/i18n/config';
import { decodeCursor, encodeCursor } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';
import type { ModelGateway } from '@/modules/ai';
import type { TransferNoticeService } from '@/modules/privacy';

import { MAX_AGENTS_WITHOUT_CONFIRMATION, route } from './routing';
import * as repo from './repo';
import { MAX_DOCUMENTS, MAX_MESSAGE_CHARS, THREAD_TITLE_MAX, type SendMessageInput } from './schemas';
import { signConfirmToken, signRealtimeToken, verifyConfirmToken } from './tokens';

/** API AgentRef. */
export interface AgentRef {
  agentId: string;
  name: string;
}

/** API Thread. */
export interface Thread {
  id: string;
  title: string;
  status: 'active' | 'archived' | 'trashed';
  pinned: boolean;
  lastMessageAt: string | null;
  lastAddressees: AgentRef[];
  purgeAt: string | null;
  createdAt: string;
}

/** API Citation (RULE-014, FR-021). */
export interface Citation {
  kind: 'web' | 'kb' | 'document';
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
  channel: 'web' | 'telegram';
  content: string;
  status: repo.MessageStatus;
  mode: repo.MessageMode | null;
  round: number | null;
  turnId: string | null;
  systemCode: string | null;
  citations: Citation[];
  documentIds: string[];
  rating: 'good' | 'needs_correction' | null;
  createdAt: string;
}

export interface ChatTurn {
  id: string;
  status: repo.TurnStatus;
  discuss: boolean;
  currentRound: number;
}

export interface RoutingNoticeApi {
  code: 'AGENT_NOT_FOUND' | 'AGENT_DISABLED';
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

/** Starts the turn runner after the response (Next.js `after()` in the app; awaited in tests). */
export type TurnScheduler = (task: () => Promise<void>) => void;

export interface ChatDeps {
  db: Db;
  clock: Clock;
  gateway: ModelGateway;
  notices: TransferNoticeService;
  /** Key for confirmation tokens (derived from the server key). */
  confirmKey: Buffer;
  /** Supabase JWT secret for Realtime tokens; API-044 answers 503 without it. */
  realtimeJwtSecret?: string;
  schedule: TurnScheduler;
  runThread: (accountId: string, threadId: string) => Promise<void>;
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
    query: { q?: string; status: 'active' | 'archived' | 'trashed'; cursor?: string; limit: number },
    locale: Locale,
  ): Promise<Page<Thread>> {
    const { db, clock } = this.deps;
    const now = clock.now();
    await repo.purgeExpiredThreads(db, accountId, now);
    await this.applyRetention(accountId);
    const rows = await repo.listThreads(db, {
      accountId,
      status: query.status,
      q: query.q ? query.q : null,
      now,
      after: pageCursor(query.cursor),
      limit: query.limit + 1,
    });
    const agents = await this.agentMap(accountId);
    const items = rows.slice(0, query.limit).map((r) => this.threadToApi(r, agents, locale));
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last
        ? encodeCursor({ at: new Date(last.last_message_at ?? last.created_at).toISOString(), id: last.id })
        : null,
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
    await repo.updateThread(this.deps.db, accountId, id, patch);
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
      await repo.purgeExpiredThreads(db, accountId, clock.now());
      throw new AppError('GONE');
    }
    await repo.setTrashed(db, accountId, id, null);
    return this.getThread(accountId, id, locale);
  }

  /** RULE-008: threads past their 30 days in the Trash are deleted for good (used by the Trash, API-106). */
  async purgeTrash(accountId: string): Promise<void> {
    await repo.purgeExpiredThreads(this.deps.db, accountId, this.deps.clock.now());
  }

  /**
   * RULE-018 (US-024): chat history is kept `retention_days` after a thread's last message (pinned threads are
   * kept). Seven days before, the owner gets an in-app notice (once per thread); then the thread is deleted.
   * Runs when the thread list is read until the nightly job exists (slice 5).
   */
  async applyRetention(accountId: string): Promise<{ noticed: number; purged: number }> {
    const { db, clock } = this.deps;
    const now = clock.now();
    const [settings] = await db.query<{ retention_days: number; ui_language: 'ar' | 'en' }>(
      `select retention_days, ui_language from public.owner_settings where account_id = $1`,
      [accountId],
    );
    if (!settings) return { noticed: 0, purged: 0 };
    const purged = await db.query(
      `delete from public.thread
       where account_id = $1 and trashed_at is null and not pinned
         and coalesce(last_message_at, created_at) <= $2::timestamptz - make_interval(days => $3)
       returning id`,
      [accountId, now, settings.retention_days],
    );
    const title =
      settings.ui_language === 'ar'
        ? 'ستُحذف محادثة نهائيًا خلال 7 أيام (مدة الاحتفاظ)'
        : 'A conversation will be deleted in 7 days (retention period)';
    const noticed = await db.query(
      `insert into public.notification (account_id, type, title, body, link, source_type, source_id)
       select t.account_id, 'system_alert', $4, t.title, '/chat/' || t.id, 'thread_purge', t.id
       from public.thread t
       where t.account_id = $1 and t.trashed_at is null and not t.pinned
         and coalesce(t.last_message_at, t.created_at) <= $2::timestamptz - make_interval(days => $3 - 7)
         and not exists (select 1 from public.notification n
                         where n.account_id = t.account_id and n.source_type = 'thread_purge' and n.source_id = t.id)
       returning id`,
      [accountId, now, settings.retention_days, title],
    );
    return { noticed: noticed.length, purged: purged.length };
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
    const items = rows.slice(0, query.limit).map((r) => this.messageToApi(r, agents, locale));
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

    let addressees = routing.addresseeIds;
    if (routing.mentions.length === 0) {
      // RULE-002: no mention → the picker's agents, else the previous addressees of this thread.
      const thread = await repo.findThread(db, accountId, threadId);
      const chosen = input.agentIds?.length ? input.agentIds : (thread?.last_addressees ?? []);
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
      });
      if ((await repo.linkDocuments(tx, accountId, messageId, documentIds)) !== documentIds.length) {
        throw new AppError('NOT_FOUND');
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

    this.startRunner(accountId, threadId);
    return {
      messageId: result.messageId,
      turnId: result.turnId,
      addressees: refs(addressees),
      notices: noticesApi,
      queued: result.queued,
      realtimeChannel: `thread:${threadId}`,
    };
  }

  private startRunner(accountId: string, threadId: string): void {
    this.deps.schedule(() => this.deps.runThread(accountId, threadId));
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
    this.startRunner(accountId, threadId); // queued owner messages then run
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
    this.startRunner(accountId, turn.thread_id);
    return this.turnToApi(turn);
  }

  // --- Realtime (API-044) ----------------------------------------------------------------------------------

  realtimeToken(user: { userId: string; accountId: string }): {
    token: string;
    expiresAt: string;
    channels: string[];
  } {
    const secret = this.deps.realtimeJwtSecret;
    if (!secret) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Live updates are not configured.' });
    const channels = ['thread:*', `notifications:${user.accountId}`];
    const signed = signRealtimeToken(secret, {
      userId: user.userId,
      topics: channels,
      now: this.deps.clock.now(),
    });
    return { token: signed.token, expiresAt: signed.expiresAt.toISOString(), channels };
  }
}
