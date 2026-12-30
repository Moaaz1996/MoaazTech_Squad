import { z } from 'zod';

import { apiRequest, tokenRequest } from './oauth';
import {
  AppProviderError,
  MAX_EVENTS,
  type AppEvent,
  type AppPart,
  type CalendarProvider,
  type EventChange,
  type EventDraft,
  type ProviderConfig,
} from '@/modules/apps';

const BASE = 'https://www.googleapis.com/auth/';
const SCOPES: Record<AppPart, string[]> = {
  files: ['drive.file'],
  calendar: ['calendar.events'],
  mail: ['gmail.readonly', 'gmail.compose'],
};

/** TC-570: the only operations of Google's service that our code may call. None of them shares, or answers an invitation. */
export const GOOGLE_OPERATIONS = [
  'list_events',
  'get_event',
  'create_event',
  'update_event',
  'delete_event',
] as const;
type Operation = (typeof GOOGLE_OPERATIONS)[number];
const READING: readonly Operation[] = ['list_events', 'get_event'];

const time = z.looseObject({ date: z.string().optional(), dateTime: z.string().optional() });
const person = z.looseObject({ self: z.boolean().optional() });
const eventSchema = z.looseObject({
  id: z.string().min(1),
  status: z.string().optional(),
  summary: z.string().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  updated: z.string().optional(),
  organizer: person.optional(),
  start: time,
  end: time,
  recurringEventId: z.string().optional(),
  availability: z.string().optional(),
  attendees: z
    .array(
      z.looseObject({
        email: z.string().optional(),
        displayName: z.string().optional(),
        self: z.boolean().optional(),
        responseStatus: z.string().optional(),
      }),
    )
    .default([]),
});
const answerSchema = z.looseObject({
  result: z.looseObject({
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
    content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).default([]),
  }),
});
const listSchema = z.looseObject({ events: z.array(z.unknown()).default([]) });

/** We ask in UTC, so a time without an offset is UTC. */
const instant = (value: string) =>
  new Date(/(Z|[+-]\d{2}:?\d{2})$/u.test(value) ? value : `${value}Z`).toISOString();

function toEvent(raw: unknown): AppEvent | null {
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return null; // EC-351
  const e = parsed.data;
  if (e.status === 'cancelled') return null;
  const allDay = Boolean(e.start.date);
  const [start, end] = [e.start, e.end].map((t) => (allDay ? t.date : t.dateTime));
  if (!start || !end) return null;
  return {
    id: e.id,
    title: e.summary ?? '',
    start: allDay ? start : instant(start),
    end: allDay ? end : instant(end),
    allDay,
    location: e.location || null,
    description: e.description?.replace(/<[^>]*>/gu, ' ').trim() || null,
    guests: e.attendees.flatMap((a) =>
      a.email && !a.self ? [{ email: a.email, name: a.displayName ?? null }] : [],
    ),
    canChange: e.organizer?.self ?? e.attendees.length === 0,
    free:
      e.availability === 'AVAILABILITY_FREE' ||
      e.attendees.some((a) => a.self && a.responseStatus === 'declined'),
    seriesId: e.recurringEventId ?? null,
    version: e.updated ?? '',
  };
}

const local = (value: string) => value.replace(/(\.\d+)?Z$/u, '');
const escape = (value: string) =>
  value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/\n/gu, '<br>');

function toArguments(change: EventChange): Record<string, unknown> {
  return {
    ...(change.title === undefined ? {} : { summary: change.title }),
    ...(change.start === undefined ? {} : { startTime: local(change.start) }),
    ...(change.end === undefined ? {} : { endTime: local(change.end) }),
    ...(change.start === undefined && change.end === undefined ? {} : { timeZone: 'UTC' }),
    ...(change.allDay ? { allDay: true } : {}),
    ...(change.location === undefined ? {} : { location: change.location ?? '' }),
    ...(change.description === undefined ? {} : { description: escape(change.description ?? '') }),
  };
}

/** ADR-049: Google's own service for AI agents (MCP over HTTPS), called by our code like an API. The person's main calendar. */
export class GoogleApps implements CalendarProvider {
  readonly id = 'google' as const;
  private readonly calendar: string;
  private readonly login: string;
  private readonly tokens: string;

  constructor(private readonly config: ProviderConfig) {
    const fake = config.upstreamOrigin && `${config.upstreamOrigin}/google-apps`;
    this.calendar = `${fake || 'https://calendarmcp.googleapis.com'}/mcp/v1`;
    this.login = `${fake || 'https://accounts.google.com'}/o/oauth2/v2/auth`;
    this.tokens = fake || 'https://oauth2.googleapis.com';
  }

  authUrl(args: Parameters<CalendarProvider['authUrl']>[0]): string {
    return `${this.login}?${new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: args.redirectUri,
      scope: ['openid', 'email', ...args.parts.flatMap((p) => SCOPES[p].map((s) => BASE + s))].join(' '),
      state: args.state,
      code_challenge: args.challenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent select_account',
      ...(args.address ? { login_hint: args.address } : {}),
    }).toString()}`;
  }

  exchange({ code, verifier, redirectUri }: Parameters<CalendarProvider['exchange']>[0]) {
    return this.token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    });
  }

  refresh(refreshToken: string) {
    return this.token({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  private token(fields: Record<string, string>) {
    return tokenRequest(this.config, `${this.tokens}/token`, fields, (who) =>
      typeof who.sub === 'string' ? who.sub : null,
    );
  }

  granted(scopes: string[], asked: AppPart[]): AppPart[] {
    return asked.filter((part) => SCOPES[part].every((s) => scopes.includes(BASE + s)));
  }

  async revoke(refreshToken: string): Promise<void> {
    for (let i = 0; i < 2; i++) {
      const done = await this.config
        .fetch(`${this.tokens}/revoke`, {
          method: 'POST',
          body: new URLSearchParams({ token: refreshToken }),
          signal: AbortSignal.timeout(5_000),
          redirect: 'error',
        })
        .then((res) => res.status < 500)
        .catch(() => false);
      if (done) return;
    }
  }

  private async call(token: string, name: Operation, args: Record<string, unknown>): Promise<unknown> {
    const safe = READING.includes(name);
    const { body } = await apiRequest(
      this.config,
      this.calendar,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      },
      safe,
    );
    const parsed = answerSchema.safeParse(body);
    // EC-351: an unknown answer is "not available", and after a change it is unclear.
    if (!parsed.success) throw new AppProviderError('unavailable', safe);
    const { result } = parsed.data;
    const text = result.content.map((c) => c.text ?? '').join('');
    if (result.isError)
      throw new AppProviderError(
        /not.?found|\b404\b/iu.test(text) ? 'not_found' : safe ? 'unavailable' : 'refused',
      );
    if (result.structuredContent !== undefined) return result.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      throw new AppProviderError('unavailable', safe);
    }
  }

  async listEvents(token: string, from: Date, to: Date): Promise<AppEvent[]> {
    const list = listSchema.safeParse(
      await this.call(token, 'list_events', {
        startTime: local(from.toISOString()),
        endTime: local(to.toISOString()),
        timeZone: 'UTC',
        orderBy: 'startTime',
        pageSize: MAX_EVENTS,
      }),
    );
    if (!list.success) throw new AppProviderError('unavailable');
    return list.data.events.map(toEvent).filter((e) => e !== null);
  }

  async getEvent(token: string, id: string): Promise<AppEvent> {
    const event = toEvent(await this.call(token, 'get_event', { eventId: id }));
    if (!event) throw new AppProviderError('not_found');
    return event;
  }

  async createEvent(token: string, event: EventDraft): Promise<void> {
    await this.call(token, 'create_event', {
      ...toArguments(event),
      attendees: event.guests.map((email) => ({ email })),
      notificationLevel: 'ALL',
    });
  }

  async updateEvent(token: string, before: AppEvent, change: EventChange): Promise<void> {
    const old = before.guests.map((g) => g.email.toLowerCase());
    const next = change.guests?.map((g) => g.toLowerCase());
    await this.call(token, 'update_event', {
      eventId: before.id,
      ...toArguments(change),
      ...(next
        ? {
            addedAttendees: next.filter((g) => !old.includes(g)).map((email) => ({ email })),
            removedAttendeeEmails: old.filter((g) => !next.includes(g)),
          }
        : {}),
      notificationLevel: 'ALL',
    });
  }

  async cancelEvent(token: string, event: AppEvent): Promise<void> {
    await this.call(token, 'delete_event', { eventId: event.id, notificationLevel: 'ALL' });
  }
}
