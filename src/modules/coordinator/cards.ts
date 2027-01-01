import { jsonParam, type Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { DayCalendar, DayData } from '@/lib/my-day';
import type { Clock } from '@/lib/time/clock';
import { CARD_TTL_MS } from '@/modules/apps';
import type { AnswerLock } from '@/modules/web';

import { dayLink } from './calendar';
import { cardTools, type CardTools } from './card-tools';
import type { DayQuery } from './day';
import * as repo from './repo';
import type { CoordinatorService } from './service';

/**
 * RULE-191 (ADR-052): the Coordinator prepares a new, changed, done or deleted entry of My day as a card; only the person's Confirm
 * saves it, in the web app or with the buttons of Telegram and Teams. A card counts once, wherever it is pressed (EC-389).
 */
export type DayCardKind = 'add' | 'change' | 'done' | 'delete';
type StoredState = 'open' | 'sending' | 'done' | 'failed' | 'changed' | 'discarded' | 'expired' | 'unclear';
export type DayCardState = StoredState;

/** An entry as a card shows it. */
export interface CardEntry {
  kind: 'task' | 'reminder';
  title: string;
  details: string | null;
  at: string | null;
  /** Only for a task. */
  priority: repo.TaskPriority | null;
}
export interface DayCard {
  id: string;
  messageId: string;
  kind: DayCardKind;
  state: DayCardState;
  expiresAt: string;
  timeZone: string;
  /** The entry as it will be; null 30 days after the card ended. */
  entry: CardEntry | null;
  /** Only for a change: the entry as it was. */
  before: CardEntry | null;
  /** RULE-190: where a new entry with a time can also go, while the card is open. */
  calendars: DayCalendar[];
  /** After it was saved: its day on My day. */
  link: string | null;
}
export interface NewDayCard {
  kind: DayCardKind;
  /** Null for a new entry. */
  entryId: string | null;
  entry: CardEntry;
  before: CardEntry | null;
}
interface Payload {
  entryId: string | null;
  entry: CardEntry;
}
interface CardRow {
  id: string;
  message_id: string;
  kind: `entry_${DayCardKind}`;
  payload: Payload | Record<string, never>;
  before: CardEntry | null;
  state: StoredState;
  expires_at: Date;
  confirmed_at: Date | null;
}

const MINE = `account_id = $1 and owner_user_id = (select app.current_user_id()) and kind like 'entry\\_%'`;
const COLUMNS = 'id, message_id, kind, payload, before, state, expires_at, confirmed_at';
/** After this time a card that was pressed and never ended says so. */
const SAVING_MS = 2 * 60_000;
const TOOL_OVERHEAD = 700;

interface CardDeps {
  db: Db;
  clock: Clock;
  coordinator: CoordinatorService;
  /** The entries of a period, with the events of the calendars that this agent may read. */
  day(accountId: string, query: DayQuery, agentId: string): Promise<DayData>;
}

export class DayCards {
  constructor(private readonly deps: CardDeps) {}

  /** Retrieval hook: the tools of one answer of the Coordinator; null for another agent. */
  async tools(context: {
    accountId: string;
    agentId: string;
    /** The answer that is being written; its cards belong to it. */
    messageId: string;
    lock: AnswerLock;
    /** Characters that still fit in this answer, shared with calendar, mail and meetings. */
    room: { left: number };
  }): Promise<(CardTools & { overhead: number }) | null> {
    const { db, clock } = this.deps;
    const { accountId, agentId, messageId, lock, room } = context;
    if (!(await repo.isCoordinator(db, accountId, agentId))) return null;
    // An answer that is written again starts without the cards of its first try.
    await db.query(`delete from public.app_action where ${MINE} and message_id = $2 and state = 'open'`, [
      accountId,
      messageId,
    ]);
    const { zone } = await repo.ownerZone(db, accountId);
    let made = 0;
    const tools = cardTools({
      lock,
      room,
      zone,
      now: clock.now(),
      read: (query) => this.deps.day(accountId, query, agentId),
      prepare: async (card) => {
        const now = clock.now();
        await db.query(
          `insert into public.app_action (account_id, message_id, kind, payload, before, expires_at, created_at)
           values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)`,
          [
            accountId,
            messageId,
            `entry_${card.kind}`,
            jsonParam({ entryId: card.entryId, entry: card.entry }),
            card.before && jsonParam({ ...card.before }),
            new Date(now.getTime() + CARD_TTL_MS),
            // The cards of one answer keep their order.
            new Date(now.getTime() + made++),
          ],
        );
      },
    });
    return { ...tools, overhead: TOOL_OVERHEAD };
  }

  /** API-280: the cards of one conversation. */
  async ofThread(accountId: string, threadId: string): Promise<{ items: DayCard[] }> {
    const rows = await this.deps.db.query<CardRow>(
      `select ${COLUMNS} from public.app_action where ${MINE}
         and message_id in (select m.id from public.message m where m.account_id = $1 and m.thread_id = $2)
       order by created_at, id limit 200`,
      [accountId, threadId],
    );
    return { items: await this.show(accountId, rows) };
  }
  /** The cards of one answer, for Telegram and Teams. */
  async ofMessage(accountId: string, messageId: string): Promise<DayCard[]> {
    const rows = await this.deps.db.query<CardRow>(
      `select ${COLUMNS} from public.app_action where ${MINE} and message_id = $2 order by created_at, id`,
      [accountId, messageId],
    );
    return this.show(accountId, rows);
  }
  async get(accountId: string, id: string): Promise<DayCard> {
    const [card] = await this.show(accountId, [await this.find(accountId, id)]);
    return card as DayCard;
  }

  private async find(accountId: string, id: string): Promise<CardRow> {
    const [row] = await this.deps.db.query<CardRow>(
      `select ${COLUMNS} from public.app_action where ${MINE} and id = $2`,
      [accountId, id],
    );
    if (!row) throw new AppError('NOT_FOUND');
    return row;
  }

  private async show(accountId: string, rows: CardRow[]): Promise<DayCard[]> {
    if (rows.length === 0) return [];
    const { db, clock, coordinator } = this.deps;
    const now = clock.now().getTime();
    const { zone } = await repo.ownerZone(db, accountId);
    const cards = rows.map((row): DayCard => {
      const entry = 'entry' in row.payload ? row.payload.entry : null;
      let { state } = row;
      if (state === 'open' && new Date(row.expires_at).getTime() <= now) state = 'expired';
      if (state === 'sending' && now - new Date(row.confirmed_at ?? 0).getTime() > SAVING_MS)
        state = 'unclear';
      const kind = row.kind.slice('entry_'.length) as DayCardKind;
      return {
        id: row.id,
        messageId: row.message_id,
        kind,
        state,
        expiresAt: new Date(row.expires_at).toISOString(),
        timeZone: zone,
        entry,
        before: row.before,
        calendars: [],
        link:
          state !== 'done' || !entry || kind === 'delete'
            ? null
            : entry.at
              ? dayLink(new Date(entry.at), zone)
              : '/my-day#part-undated',
      };
    });
    const withTime = cards.filter((c) => c.state === 'open' && c.kind === 'add' && c.entry?.at);
    if (withTime.length > 0) {
      const calendars = await coordinator.calendar.calendars(accountId);
      for (const card of withTime) card.calendars = calendars;
    }
    return cards;
  }

  private async end(
    accountId: string,
    id: string,
    from: 'open' | 'sending',
    to: StoredState,
  ): Promise<boolean> {
    const now = this.deps.clock.now();
    const rows = await this.deps.db.query(
      `update public.app_action set state = $4, confirmed_at = case when $4 = 'sending' then $5 else confirmed_at end
       where ${MINE} and id = $2 and state = $3 and ($3 <> 'open' or expires_at > $5) returning id`,
      [accountId, id, from, to, now],
    );
    return rows.length > 0;
  }

  /** `counted`: this press ended the card, and not an earlier one. */
  async discard(accountId: string, id: string): Promise<{ card: DayCard; counted: boolean }> {
    await this.find(accountId, id);
    const counted = await this.end(accountId, id, 'open', 'discarded');
    return { card: await this.get(accountId, id), counted };
  }

  /**
   * API-281: the only way from a card to an entry. `open` goes to `sending` in one statement, so a second press finds nothing to do
   * (EC-384). An error that nobody expected leaves it there: it is not saved a second time, and the card asks the person to look.
   */
  async confirm(
    accountId: string,
    id: string,
    calendarConnectionId?: string,
  ): Promise<{ card: DayCard; counted: boolean }> {
    const row = await this.find(accountId, id);
    if (!('entry' in row.payload)) return { card: await this.get(accountId, id), counted: false };
    const { entry } = row.payload;
    if (calendarConnectionId) {
      // Checked first, so that the card stays open when the calendar was closed or disconnected meanwhile.
      if (row.kind !== 'entry_add' || !entry.at) throw new AppError('VALIDATION_FAILED');
      await this.deps.coordinator.calendar.assertCalendar(accountId, calendarConnectionId);
    }
    if (!(await this.end(accountId, id, 'open', 'sending')))
      return { card: await this.get(accountId, id), counted: false };
    let to: StoredState = 'done';
    try {
      if (row.kind === 'entry_add') await this.add(accountId, row, entry, calendarConnectionId);
      else if (!(await this.apply(accountId, row, row.payload as Payload))) to = 'changed';
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      if (error.code === 'INTERNAL_ERROR') throw error;
      // Gone in the meantime, or a time that has passed while the card waited.
      to = error.code === 'NOT_FOUND' || error.code === 'CONFLICT' ? 'changed' : 'failed';
    }
    await this.end(accountId, id, 'sending', to);
    return { card: await this.get(accountId, id), counted: true };
  }

  private async add(
    accountId: string,
    row: CardRow,
    entry: CardEntry,
    calendarConnectionId?: string,
  ): Promise<void> {
    const { coordinator } = this.deps;
    const common = { sourceMessageId: row.message_id, calendarConnectionId };
    if (entry.kind === 'reminder')
      await coordinator.createReminder(accountId, { text: entry.title, dueAt: entry.at ?? '', ...common });
    else
      await coordinator.createTask(accountId, {
        title: entry.title,
        details: entry.details,
        dueAt: entry.at ?? undefined,
        priority: entry.priority ?? 'medium',
        status: 'todo',
        createdVia: 'chat',
        ...common,
      });
  }

  /** False when the entry is not as it was when the card was made (EC-384). */
  private async apply(accountId: string, row: CardRow, { entryId, entry }: Payload): Promise<boolean> {
    const { db, coordinator } = this.deps;
    if (!entryId) return false;
    const now = await this.current(db, accountId, entry.kind, entryId);
    const was = row.before ?? entry;
    if (!now || (Object.keys(was) as (keyof CardEntry)[]).some((key) => now[key] !== was[key])) return false;
    const reminder = entry.kind === 'reminder';
    if (row.kind === 'entry_delete')
      await (reminder
        ? coordinator.cancelReminder(accountId, entryId)
        : coordinator.trashTask(accountId, entryId));
    else if (row.kind === 'entry_done')
      await (reminder
        ? coordinator.actOnReminder(accountId, entryId, { action: 'done' })
        : coordinator.updateTask(accountId, entryId, { status: 'done' }));
    else {
      const moved = entry.at !== was.at;
      await (reminder
        ? coordinator.updateReminder(accountId, entryId, {
            text: entry.title,
            ...(moved && entry.at ? { dueAt: entry.at } : {}),
          })
        : coordinator.updateTask(accountId, entryId, {
            title: entry.title,
            details: entry.details,
            priority: entry.priority ?? undefined,
            ...(moved ? { dueAt: entry.at } : {}),
          }));
    }
    return true;
  }

  /** The open entry as it is now; null when it is done or deleted. */
  private async current(
    db: Db,
    accountId: string,
    kind: CardEntry['kind'],
    id: string,
  ): Promise<CardEntry | null> {
    if (kind === 'task') {
      const task = await repo.findTask(db, accountId, id);
      if (!task || task.trashed_at || task.status === 'done') return null;
      return {
        kind,
        title: task.title,
        details: task.details,
        at: task.due_at ? new Date(task.due_at).toISOString() : null,
        priority: task.priority,
      };
    }
    const reminder = await repo.findReminder(db, accountId, id);
    if (!reminder || reminder.status === 'done' || reminder.status === 'cancelled') return null;
    return {
      kind,
      title: reminder.text,
      details: null,
      at: new Date(reminder.snoozed_until ?? reminder.due_at).toISOString(),
      priority: null,
    };
  }
}
