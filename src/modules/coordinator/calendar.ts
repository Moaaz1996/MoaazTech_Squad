import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { JobQueue } from '@/lib/jobs';
import { logger } from '@/lib/logger';
import type { CalendarTodo, EntryCalendar } from '@/lib/my-day';
import type { Clock } from '@/lib/time/clock';
import { localParts, zonedToUtc } from '@/lib/time/local';
import {
  AppProviderError,
  AppQuestionError,
  type AppAction,
  type AppEvent,
  type AppProvider,
  type AppProviderId,
  type AppReply,
  type AppService,
  type DayCalendar,
  type EventDraft,
} from '@/modules/apps';
import type { Notify } from '@/modules/notifications';

import * as repo from './calendar-repo';
import { ownerZone } from './repo';

/** RULE-190 (P): the event of an entry is this long. */
const EVENT_MS = 15 * 60_000;
const DAY_MS = 86_400_000;
/** One look reads the events from yesterday to this many days ahead. */
const AHEAD_DAYS = 35;
/** One request at a time works on an event; afterwards another one may try. */
const BUSY_MS = 60_000;
/** A change that could not be sent is tried again by itself for this long; the person can always try again on the page. */
const RETRY_MS = 7 * DAY_MS;
/** RULE-190: a look just before a linked reminder rings. */
const BEFORE_RING_MS = 5 * 60_000;
/** An entry that is done stays in the calendar with this mark. */
const DONE_MARK = '✓ ';

/** What the calendar may do with an entry; the Coordinator service gives it. */
export interface EntryPort {
  /** A new time or title from the calendar. A time in the past does not ring (EC-388). */
  fromCalendar(accountId: string, ref: repo.EntryRef, change: { title?: string; at?: Date }): Promise<void>;
  remove(accountId: string, ref: repo.EntryRef): Promise<void>;
}

export interface CalendarSyncDeps {
  db: Db;
  clock: Clock;
  jobs: JobQueue;
  notify: Notify;
  apps: Pick<AppService, 'calendars' | 'openCalendar' | 'prepareEvent'>;
  entries: EntryPort;
}

interface Open {
  provider: AppProvider;
  key: string;
}

const titleOf = (link: repo.LinkRow) => (link.done ? `${DONE_MARK}${link.title}` : link.title);
const wanted = (link: repo.LinkRow) => !link.gone && !link.unlink && link.at !== null;

function draftOf(link: repo.LinkRow, at: Date): EventDraft {
  return {
    title: titleOf(link),
    start: at.toISOString(),
    end: new Date(at.getTime() + EVENT_MS).toISOString(),
    allDay: false,
    location: null,
    description: null,
    guests: [],
    quiet: true,
  };
}

/**
 * CR-043 (US-185, FR-206, RULE-190, ADR-052): keeps a task or reminder and its event in Outlook or Google the same, in both directions.
 * Only entries that the person added to the calendar have a link. Our change is saved here first and then sent; what the person changes
 * there is found by a look at set times. The provider's version mark tells our own changes from the person's, so nothing goes back and forth.
 */
export class CalendarSync {
  constructor(private readonly deps: CalendarSyncDeps) {}

  calendars(accountId: string): Promise<DayCalendar[]> {
    return this.deps.apps.calendars(accountId);
  }

  /** Before anything is saved: the chosen calendar must be one that the person can use now. */
  async assertCalendar(accountId: string, connectionId: string): Promise<void> {
    if (!(await this.deps.apps.calendars(accountId)).some((c) => c.id === connectionId))
      throw new AppError('APP_LINK_UNAVAILABLE', { rule: 'RULE-154' });
  }

  /** The links of the person's entries, by `kind:id`, and what is still to do. */
  async overview(accountId: string): Promise<{ of: Map<string, EntryCalendar>; todo: CalendarTodo[] }> {
    const rows = await repo.links(this.deps.db, accountId);
    const show = (l: repo.LinkRow): EntryCalendar => ({
      connectionId: l.connection_id,
      provider: l.provider,
      address: l.address,
      state: l.state,
    });
    return {
      of: new Map(rows.filter(wanted).map((l) => [`${l.kind}:${l.entry_id}`, show(l)])),
      todo: rows
        .filter((l) => l.state !== 'ok')
        .map((l) => ({
          ...show(l),
          kind: l.kind,
          id: l.entry_id,
          title: l.title,
          action: wanted(l) ? 'save' : 'remove',
        })),
    };
  }

  /** The tick "Also add to my calendar": a calendar, or null to take the event out again. The entry itself stays. */
  async choose(accountId: string, ref: repo.EntryRef, connectionId: string | null): Promise<void> {
    const { db, clock } = this.deps;
    const old = await repo.linkOf(db, accountId, ref);
    if (connectionId === null) {
      if (!old) return;
      await repo.markChanged(db, accountId, ref, clock.now(), true);
      await this.push(accountId, old.id);
      return;
    }
    if (old && old.connection_id === connectionId && !old.unlink) return;
    if (old) {
      // Another calendar: the event leaves the first one before it is made in the second.
      await repo.markChanged(db, accountId, ref, clock.now(), true);
      await this.push(accountId, old.id);
      if (await repo.linkById(db, accountId, old.id)) throw new AppError('CONFLICT');
    }
    const id = await repo.insertLink(db, accountId, ref, connectionId, clock.now());
    if (id) await this.push(accountId, id);
  }

  /** The entry was changed, ticked off, deleted or brought back here. Without a link nothing is sent. */
  async changed(accountId: string, ref: repo.EntryRef): Promise<void> {
    const id = await repo.markChanged(this.deps.db, accountId, ref, this.deps.clock.now());
    if (id) await this.push(accountId, id);
  }

  /**
   * "Try again" on the page. When Google wants the person's own answer (DEF-055), the change becomes a card to confirm; after it the
   * page tries again and finds the event as it should be.
   */
  async retry(accountId: string, ref: repo.EntryRef): Promise<{ card: AppAction | null }> {
    const { db, apps } = this.deps;
    const link = await repo.linkOf(db, accountId, ref);
    if (!link) return { card: null };
    await this.push(accountId, link.id);
    const now = await repo.linkById(db, accountId, link.id);
    if (now?.state !== 'ask' || now.event_id === null) return { card: null };
    const target = { connectionId: now.connection_id, eventId: now.event_id };
    if (!wanted(now) || !now.at)
      return { card: await apps.prepareEvent(accountId, { ...target, action: 'delete' }) };
    const { title, start, end, allDay } = draftOf(now, now.at);
    return {
      card: await apps.prepareEvent(
        accountId,
        { ...target, action: 'change' },
        { title, start, end, allDay },
      ),
    };
  }

  /**
   * Sends our change. It never fails the save of the entry: a calendar that does not answer leaves the link `pending`, and the job
   * and the page try again (EC-381).
   */
  private async push(accountId: string, linkId: string): Promise<void> {
    const { db, clock } = this.deps;
    const first = await repo.linkById(db, accountId, linkId);
    if (!first) return;
    const now = clock.now();
    if (await repo.claimLink(db, accountId, linkId, now, new Date(now.getTime() + BUSY_MS))) {
      try {
        const open = await this.deps.apps.openCalendar(accountId, first.connection_id);
        const { language } = await ownerZone(db, accountId);
        // A change that came while we were sending is sent too.
        for (let i = 0; i < 3; i++) {
          const link = await repo.linkById(db, accountId, linkId);
          if (!link) break;
          const event = link.event_id === null ? null : await this.find(open, link.event_id);
          if (await this.settle(accountId, link, event, open, language)) break;
        }
      } catch (error) {
        await this.failed(accountId, linkId, error);
      } finally {
        await repo.releaseLink(db, accountId, linkId);
      }
    }
    await this.plan(accountId, first.connection_id, first.provider);
  }

  private async failed(accountId: string, linkId: string, error: unknown): Promise<void> {
    if (error instanceof AppQuestionError) {
      await repo.setLinkState(this.deps.db, accountId, linkId, 'ask');
      return;
    }
    if (!(error instanceof AppProviderError)) {
      // The entry itself is saved, so the person's request must not fail because of this.
      logger.error({ event: 'my_day.calendar_error', err: error });
      return;
    }
    logger.warn({ event: 'my_day.calendar_failed', failure: error.failure, reason: error.reason });
    // Refused: trying again by itself would be refused again.
    if (error.failure === 'refused') await repo.setLinkState(this.deps.db, accountId, linkId, 'ask');
  }

  private async find({ provider, key }: Open, eventId: string): Promise<AppEvent | null> {
    try {
      return await provider.getEvent(key, eventId);
    } catch (error) {
      if (error instanceof AppProviderError && error.failure === 'not_found') return null;
      throw error;
    }
  }

  /**
   * Brings one entry and its event together. True: nothing is left to do. `others`: the events that were read in the same look, to find
   * one that was made although no answer came back.
   */
  private async settle(
    accountId: string,
    link: repo.LinkRow,
    event: AppEvent | null,
    { provider, key }: Open,
    locale: string,
    others: AppEvent[] = [],
  ): Promise<boolean> {
    const { db } = this.deps;
    const reply: AppReply = { locale };
    if (!wanted(link) || !link.at) {
      if (event) await provider.cancelEvent(key, event, reply);
      await repo.removeLink(db, accountId, link.id);
      return true;
    }
    const draft = draftOf(link, link.at);
    if (!event && link.event_id !== null && link.state === 'ok') {
      // EC-382: it was deleted there. An entry that is done needs no event any more.
      await repo.removeLink(db, accountId, link.id);
      if (!link.done) await this.deletedThere(accountId, link);
      return true;
    }
    if (!event) {
      const made =
        others.find((e) => e.title === draft.title && e.start === draft.start && e.guests.length === 0) ??
        (await provider.createEvent(key, draft, `${link.id}:${link.changed_at.getTime()}`, reply));
      // Without a readable answer the next look finds it among the events of its day.
      return repo.saveLink(
        db,
        accountId,
        link,
        { id: made?.id ?? null, version: made?.version ?? null },
        made ? 'ok' : 'pending',
      );
    }
    const known = { id: event.id, version: event.version };
    const same = event.title === draft.title && !event.allDay && event.start === draft.start;
    if (same) return repo.saveLink(db, accountId, link, known);
    const person = event.version !== link.event_version;
    // EC-387: both changed, so the later change counts.
    const later = !event.changedAt || Date.parse(event.changedAt) > link.changed_at.getTime();
    if (link.state === 'ok' || (person && later && link.event_version !== null)) {
      if (person && !link.done) await this.changedThere(accountId, link, event);
      return repo.saveLink(db, accountId, link, known);
    }
    const now = await provider.updateEvent(
      key,
      event,
      {
        ...(event.title === draft.title ? {} : { title: draft.title }),
        ...(event.start === draft.start && !event.allDay
          ? {}
          : { start: draft.start, end: draft.end, allDay: false }),
      },
      reply,
    );
    return repo.saveLink(db, accountId, link, {
      id: now?.id ?? event.id,
      // Without a readable answer the next look sees the same values and takes the mark from there.
      version: now?.version ?? event.version,
    });
  }

  /** The person moved or renamed the event in Outlook or Google (EC-388). */
  private async changedThere(accountId: string, link: repo.LinkRow, event: AppEvent): Promise<void> {
    const { zone, language } = await ownerZone(this.deps.db, accountId);
    let at = new Date(event.start);
    if (event.allDay) {
      const [year = 0, month = 1, day = 1] = event.start.slice(0, 10).split('-').map(Number);
      at = zonedToUtc({ year, month, day, hour: 9, minute: 0 }, zone);
    }
    const title = (event.title.startsWith(DONE_MARK) ? event.title.slice(DONE_MARK.length) : event.title)
      .trim()
      .slice(0, link.kind === 'task' ? 300 : 500);
    const change = {
      ...(title && title !== link.title ? { title } : {}),
      ...(at.getTime() === link.at?.getTime() ? {} : { at }),
    };
    if (Object.keys(change).length === 0) return;
    const ref = { kind: link.kind, id: link.entry_id };
    await this.deps.entries.fromCalendar(accountId, ref, change);
    const when = (value: Date) =>
      new Intl.DateTimeFormat(language === 'ar' ? 'ar-u-nu-latn' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        hourCycle: 'h23',
        timeZone: zone,
      }).format(value);
    await this.deps.notify({
      accountId,
      type: 'reminder',
      template: event.seriesId ? 'calendarChangedRepeated' : change.at ? 'calendarMoved' : 'calendarRenamed',
      params: {
        title: change.title ?? link.title,
        old: change.at ? when(link.at ?? at) : link.title,
        new: when(at),
        app: link.provider === 'google' ? 'Google' : 'Outlook',
      },
      link: dayLink(at, zone),
      source: { type: link.kind, id: link.entry_id },
      channels: [],
      dedupeKey: `calendar:${link.id}:${event.version}`,
    });
  }

  private async deletedThere(accountId: string, link: repo.LinkRow): Promise<void> {
    await this.deps.entries.remove(accountId, { kind: link.kind, id: link.entry_id });
    await this.deps.notify({
      accountId,
      type: 'reminder',
      template: 'calendarDeleted',
      params: { title: link.title, app: link.provider === 'google' ? 'Google' : 'Outlook' },
      link: `/my-day?restore=${link.kind}:${link.entry_id}`,
      source: { type: link.kind, id: link.entry_id },
      channels: [],
      dedupeKey: `calendar:${link.id}:deleted`,
    });
  }

  /**
   * Looks into one calendar: what the person changed there, and what we could not send. One reading of the coming weeks for all entries
   * of the connection.
   */
  async look(accountId: string, connectionId: string): Promise<void> {
    const { db, clock } = this.deps;
    const now = clock.now();
    const from = new Date(now.getTime() - DAY_MS);
    const to = new Date(now.getTime() + AHEAD_DAYS * DAY_MS);
    const rows = (await repo.links(db, accountId, connectionId)).filter((l) => this.due(l, now));
    const [first] = rows;
    if (!first) return this.plan(accountId, connectionId);
    const { language } = await ownerZone(db, accountId);
    try {
      const open = await this.deps.apps.openCalendar(accountId, connectionId);
      const { events } = await open.provider.listEvents(open.key, from, to);
      const byId = new Map(events.map((e) => [e.id, e]));
      const taken = new Set(rows.map((l) => l.event_id));
      const free = events.filter((e) => !taken.has(e.id));
      for (const row of rows) {
        if (!(await repo.claimLink(db, accountId, row.id, now, new Date(now.getTime() + BUSY_MS)))) continue;
        try {
          const link = await repo.linkById(db, accountId, row.id);
          // A refusal or a question waits for the person, unless the event went away by itself.
          if (!link || (link.state === 'ask' && wanted(link))) continue;
          const event =
            link.event_id === null
              ? null
              : (byId.get(link.event_id) ?? (await this.repeated(open, link, events)));
          if (link.state === 'ask' && event) continue;
          await this.settle(accountId, link, event, open, language, free);
        } catch (error) {
          await this.failed(accountId, row.id, error);
        } finally {
          await repo.releaseLink(db, accountId, row.id);
        }
      }
      await repo.saveLooked(db, accountId, connectionId, now);
    } catch (error) {
      if (!(error instanceof AppProviderError)) throw error;
      logger.warn({ event: 'my_day.look_failed', failure: error.failure });
    }
    await this.plan(accountId, connectionId, first.provider);
  }

  /** Not among the events of these weeks: the person made it a repeated one, moved it far away, or deleted it. */
  private async repeated(open: Open, link: repo.LinkRow, events: AppEvent[]): Promise<AppEvent | null> {
    const event = await this.find(open, link.event_id ?? '');
    return event && events.some((e) => e.seriesId === event.id) ? { ...event, seriesId: event.id } : event;
  }

  /** Worth a look now: near enough, or with something left to send. */
  private due(link: repo.LinkRow, now: Date): boolean {
    const left = link.at ? link.at.getTime() - now.getTime() : 0;
    return (
      (link.state !== 'ok' && now.getTime() - link.changed_at.getTime() < RETRY_MS) ||
      (wanted(link) && left > -DAY_MS && left < AHEAD_DAYS * DAY_MS)
    );
  }

  /**
   * The next looks of a connection: after the set minutes, and just before its next reminder rings. Nothing is planned for a calendar
   * without entries ahead.
   */
  async plan(accountId: string, connectionId: string, provider?: AppProviderId): Promise<void> {
    const { db, clock, jobs } = this.deps;
    const now = clock.now();
    const rows = (await repo.links(db, accountId, connectionId)).filter((l) => l.state !== 'ok' || wanted(l));
    const [first] = rows;
    if (!first) return;
    const add = (at: Date) =>
      jobs.enqueue(db, {
        accountId,
        kind: 'calendar.look',
        payload: { connectionId },
        runAt: at,
        dedupeKey: `calendar.look:${connectionId}:${Math.floor(at.getTime() / 60_000)}`,
        maxAttempts: 1,
      });
    if (rows.some((l) => this.due(l, now))) {
      const every = (await repo.lookMinutes(db, provider ?? first.provider)) * 60_000;
      await add(new Date((Math.floor(now.getTime() / every) + 1) * every));
    }
    const ahead = rows.flatMap((l) => (wanted(l) && l.at && l.at > now ? [l.at.getTime()] : []));
    if (ahead.length === 0) return;
    const next = Math.min(...ahead);
    const before = next - BEFORE_RING_MS;
    if (before > now.getTime()) await add(new Date(Math.max(before, next - AHEAD_DAYS * DAY_MS)));
  }

  /** At the opening of My day: every calendar with entries, when its last look is older than a minute. */
  async lookAll(accountId: string): Promise<void> {
    const now = this.deps.clock.now();
    const rows = await repo.links(this.deps.db, accountId);
    const looked = await repo.lookedAt(this.deps.db, accountId);
    const ids = new Set(rows.filter((l) => this.due(l, now)).map((l) => l.connection_id));
    await Promise.all(
      [...ids]
        .filter((id) => now.getTime() - (looked.get(id)?.getTime() ?? 0) > 60_000)
        .map((id) => this.look(accountId, id)),
    );
  }

  /** The oldest last look among the calendars with entries; null when there is none. */
  async lastLook(accountId: string): Promise<string | null> {
    const used = new Set((await repo.links(this.deps.db, accountId)).map((l) => l.connection_id));
    const looked = await repo.lookedAt(this.deps.db, accountId);
    const times = [...used].flatMap((id) => looked.get(id)?.getTime() ?? []);
    return times.length > 0 ? new Date(Math.min(...times)).toISOString() : null;
  }
}

/** EC-386: a link that opens My day on the day of an entry. */
export function dayLink(at: Date, zone: string): string {
  const p = localParts(at, zone);
  const two = (n: number) => String(n).padStart(2, '0');
  return `/my-day?date=${p.year}-${two(p.month)}-${two(p.day)}`;
}
