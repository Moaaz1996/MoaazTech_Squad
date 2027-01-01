import { z } from 'zod';

import { apiRequest, DOWNLOAD_TIMEOUT_MS, tokenRequest } from './oauth';
import {
  AppProviderError,
  AppQuestionError,
  isoOrNull,
  MAX_EVENTS,
  refusalOf,
  type AppEvent,
  type AppPart,
  type AppProvider,
  type AppQuestion,
  type AppReply,
  type EventChange,
  type EventDraft,
  type PickedFile,
  type ProviderConfig,
} from '@/modules/apps';

const BASE = 'https://www.googleapis.com/auth/';
const SCOPES: Record<AppPart, string[]> = {
  files: ['drive.file'],
  calendar: ['calendar.events'],
  mail: ['gmail.readonly', 'gmail.compose'],
};

/** TC-570: the only operations of Google's service that our code may call. None of them shares, deletes a file, or answers an invitation. */
export const GOOGLE_OPERATIONS = [
  'list_events',
  'get_event',
  'create_event',
  'update_event',
  'delete_event',
  'get_file_metadata',
  'download_file_content',
] as const;
type Operation = (typeof GOOGLE_OPERATIONS)[number];
const READING: readonly Operation[] = [
  'list_events',
  'get_event',
  'get_file_metadata',
  'download_file_content',
];
const DRIVE: readonly Operation[] = ['get_file_metadata', 'download_file_content'];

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
/** The version of the protocol in which Google can ask the person (DEF-055). */
const PROTOCOL = '2026-07-28';
const META = 'io.modelcontextprotocol/';
const questionSchema = z.looseObject({
  method: z.literal('elicitation/create'),
  params: z.looseObject({
    message: z.string().default(''),
    requestedSchema: z.looseObject({
      properties: z.record(
        z.string(),
        z.looseObject({
          title: z.string().default(''),
          enum: z.array(z.string().min(1).max(100)).min(1).max(8),
          enumNames: z.array(z.string()).default([]),
        }),
      ),
    }),
  }),
});
/** One question with fixed answers is all that we can show; anything else is null. */
function questionOf(
  requests: Record<string, unknown>,
  state: string | null,
  reply: AppReply,
): AppQuestion | null {
  const [entry, ...more] = Object.entries(requests);
  const parsed = questionSchema.safeParse(entry?.[1]);
  if (!entry || more.length > 0 || !parsed.success) return null;
  const { message, requestedSchema } = parsed.data.params;
  const [form, ...others] = Object.entries(requestedSchema.properties);
  if (!form || others.length > 0) return null;
  const [field, { title, enum: ids, enumNames }] = form;
  return {
    title: title.slice(0, 500),
    message: message.slice(0, 4000),
    options: ids.map((id, i) => ({ id, label: (enumNames[i] || id).slice(0, 200) })),
    key: entry[0],
    field,
    state,
    answers: answersOf(reply),
  };
}
const answersOf = ({ answered }: AppReply): Record<string, unknown> =>
  answered
    ? {
        ...answered.question.answers,
        [answered.question.key]: {
          action: 'accept',
          content: { [answered.question.field]: answered.option },
        },
      }
    : {};
const answerSchema = z.looseObject({
  result: z.looseObject({
    resultType: z.string().optional(),
    inputRequests: z.record(z.string(), z.unknown()).default({}),
    requestState: z.string().nullish(),
    isError: z.boolean().optional(),
    structuredContent: z.unknown().optional(),
    content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).default([]),
  }),
});
const OFFICE = 'application/vnd.openxmlformats-officedocument.';
/** RULE-150: Google's own formats are copied as Office files. */
const EXPORTS: Record<string, { type: string; ending: string }> = {
  'application/vnd.google-apps.document': { type: `${OFFICE}wordprocessingml.document`, ending: 'docx' },
  'application/vnd.google-apps.spreadsheet': { type: `${OFFICE}spreadsheetml.sheet`, ending: 'xlsx' },
  'application/vnd.google-apps.presentation': {
    type: `${OFFICE}presentationml.presentation`,
    ending: 'pptx',
  },
};
/** A file in Drive can have a name without an ending. */
const ENDINGS: Record<string, string> = {
  'application/pdf': 'pdf',
  [`${OFFICE}wordprocessingml.document`]: 'docx',
  [`${OFFICE}spreadsheetml.sheet`]: 'xlsx',
  [`${OFFICE}presentationml.presentation`]: 'pptx',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};
const fileSchema = z.looseObject({
  title: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.coerce.number().optional(),
  trashed: z.boolean().optional(),
});
const contentSchema = z.looseObject({ content: z.string() });
const listSchema = z.looseObject({
  events: z.array(z.unknown()).default([]),
  nextPageToken: z.string().nullish(),
});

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
    changedAt: isoOrNull(e.updated),
  };
}

const local = (value: string) => value.replace(/(\.\d+)?Z$/u, '');
const escape = (value: string) =>
  value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/\n/gu, '<br>');

function toArguments(change: EventChange & Pick<EventDraft, 'quiet'>): Record<string, unknown> {
  return {
    ...(change.quiet ? { availability: 'AVAILABILITY_FREE', useDefaultReminders: false } : {}),
    ...(change.title === undefined ? {} : { summary: change.title }),
    ...(change.start === undefined ? {} : { startTime: local(change.start) }),
    ...(change.end === undefined ? {} : { endTime: local(change.end) }),
    ...(change.start === undefined && change.end === undefined ? {} : { timeZone: 'UTC' }),
    ...(change.allDay ? { allDay: true } : {}),
    ...(change.location === undefined ? {} : { location: change.location ?? '' }),
    ...(change.description === undefined ? {} : { description: escape(change.description ?? '') }),
  };
}

/** ADR-049: Google's own service for AI agents (MCP over HTTPS), called by our code like an API. The person's main calendar and the files they chose. */
export class GoogleApps implements AppProvider {
  readonly id = 'google' as const;
  private readonly calendar: string;
  private readonly drive: string;
  private readonly login: string;
  private readonly tokens: string;

  constructor(private readonly config: ProviderConfig) {
    const fake = config.upstreamOrigin && `${config.upstreamOrigin}/google-apps`;
    this.calendar = `${fake || 'https://calendarmcp.googleapis.com'}/mcp/v1`;
    this.drive = `${fake ? `${fake}/drive` : 'https://drivemcp.googleapis.com'}/mcp/v1`;
    this.login = `${fake || 'https://accounts.google.com'}/o/oauth2/v2/auth`;
    this.tokens = fake || 'https://oauth2.googleapis.com';
  }

  authUrl(args: Parameters<AppProvider['authUrl']>[0]): string {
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

  exchange({ code, verifier, redirectUri }: Parameters<AppProvider['exchange']>[0]) {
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

  /** With `reply` the call may change something, and Google may ask the person first. */
  private async call(
    token: string,
    name: Operation,
    args: Record<string, unknown>,
    reply?: AppReply,
  ): Promise<unknown> {
    const safe = READING.includes(name);
    const { body } = await apiRequest(
      this.config,
      DRIVE.includes(name) ? this.drive : this.calendar,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
          ...(reply
            ? {
                'mcp-protocol-version': PROTOCOL,
                'mcp-method': 'tools/call',
                'mcp-name': name,
                'accept-language': reply.locale,
              }
            : {}),
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: reply?.answered ? 2 : 1,
          method: 'tools/call',
          params: {
            name,
            arguments: args,
            ...(reply?.answered
              ? {
                  inputResponses: answersOf(reply),
                  ...(reply.answered.question.state === null
                    ? {}
                    : { requestState: reply.answered.question.state }),
                }
              : {}),
            ...(reply
              ? {
                  _meta: {
                    [`${META}protocolVersion`]: PROTOCOL,
                    [`${META}clientInfo`]: { name: 'MoaazTech Squad', version: '1.0.0' },
                    [`${META}clientCapabilities`]: { elicitation: { form: {} } },
                  },
                }
              : {}),
          },
        }),
      },
      safe,
      name === 'download_file_content' ? (this.config.timeoutMs ?? DOWNLOAD_TIMEOUT_MS) : undefined,
    );
    // A refusal of the call itself: nothing was done.
    const problem = z
      .looseObject({ error: z.looseObject({ code: z.number(), message: z.string() }) })
      .safeParse(body);
    if (!safe && problem.success && problem.data.error.code !== -32603)
      throw new AppProviderError('refused', true, refusalOf(0, problem.data.error.message));
    const parsed = answerSchema.safeParse(body);
    // EC-351: an unknown answer is "not available", and after a change it is unclear.
    if (!parsed.success) throw new AppProviderError('unavailable', safe);
    const { result } = parsed.data;
    if (reply && result.resultType === 'input_required') {
      const question = questionOf(result.inputRequests, result.requestState ?? null, reply);
      if (question) throw new AppQuestionError(question);
      throw new AppProviderError('refused', true, 'CONSENT');
    }
    const text = result.content.map((c) => c.text ?? '').join('');
    if (result.isError)
      throw new AppProviderError(
        /not.?found|\b404\b/iu.test(text) ? 'not_found' : safe ? 'unavailable' : 'refused',
        true,
        refusalOf(0, text),
      );
    if (result.structuredContent !== undefined) return result.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      throw new AppProviderError('unavailable', safe);
    }
  }

  async listEvents(token: string, from: Date, to: Date): Promise<{ events: AppEvent[]; more: boolean }> {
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
    const { events, nextPageToken } = list.data;
    return {
      events: events.map(toEvent).filter((e) => e !== null),
      more: Boolean(nextPageToken) || events.length >= MAX_EVENTS,
    };
  }

  async getEvent(token: string, id: string): Promise<AppEvent> {
    const event = toEvent(await this.call(token, 'get_event', { eventId: id }));
    if (!event) throw new AppProviderError('not_found');
    return event;
  }

  async createEvent(
    token: string,
    event: EventDraft,
    _onceKey: string,
    reply: AppReply,
  ): Promise<AppEvent | null> {
    const made = await this.call(
      token,
      'create_event',
      {
        ...toArguments(event),
        attendees: event.guests.map((email) => ({ email })),
        notificationLevel: 'ALL',
      },
      reply,
    );
    return toEvent(made);
  }

  async updateEvent(
    token: string,
    before: AppEvent,
    change: EventChange,
    reply: AppReply,
  ): Promise<AppEvent | null> {
    const old = before.guests.map((g) => g.email.toLowerCase());
    const next = change.guests?.map((g) => g.toLowerCase());
    const made = await this.call(
      token,
      'update_event',
      {
        eventId: before.id,
        ...toArguments(change),
        ...(next
          ? {
              addedAttendees: next.filter((g) => !old.includes(g)).map((email) => ({ email })),
              removedAttendeeEmails: old.filter((g) => !next.includes(g)),
            }
          : {}),
        notificationLevel: 'ALL',
      },
      reply,
    );
    return toEvent(made);
  }

  async cancelEvent(token: string, event: AppEvent, reply: AppReply): Promise<void> {
    await this.call(token, 'delete_event', { eventId: event.id, notificationLevel: 'ALL' }, reply);
  }

  /**
   * Google's window for choosing files, as a page of its own: no script of Google in our pages and no key in the browser. It
   * allows this one right only. The files it gives back are read with the key of the connection, so a file of another
   * Google account is not found (SEC-103).
   */
  windowUrl({ state, redirectUri, address }: Parameters<AppProvider['windowUrl']>[0]): string {
    return `${this.login}?${new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SCOPES.files.map((s) => BASE + s).join(' '),
      state,
      prompt: 'consent',
      trigger_onepick: 'true',
      allow_multiple: 'true',
      mimetypes: [...Object.keys(EXPORTS), ...Object.keys(ENDINGS)].join(','),
      login_hint: address,
    }).toString()}`;
  }

  async listFolder(): Promise<never> {
    throw new AppProviderError('refused');
  }

  async downloadFile(token: string, id: string, maxBytes: number): Promise<PickedFile> {
    const file = fileSchema.safeParse(
      await this.call(token, 'get_file_metadata', { fileId: id, excludeContentSnippets: true }),
    );
    if (!file.success) throw new AppProviderError('unavailable');
    const { title, mimeType, fileSize, trashed } = file.data;
    if (trashed) throw new AppProviderError('not_found');
    const own = EXPORTS[mimeType];
    if (!own && (fileSize ?? 0) > maxBytes) throw new AppProviderError('too_large');
    const content = contentSchema.safeParse(
      await this.call(token, 'download_file_content', {
        fileId: id,
        ...(own ? { exportMimeType: own.type } : {}),
      }),
    );
    if (!content.success) throw new AppProviderError('unavailable');
    const bytes = Buffer.from(content.data.content, 'base64');
    if (bytes.byteLength > maxBytes) throw new AppProviderError('too_large');
    const ending = own?.ending ?? (/\.[a-z0-9]{1,8}$/iu.test(title) ? undefined : ENDINGS[mimeType]);
    const named = ending && !title.toLowerCase().endsWith(`.${ending}`) ? `${title}.${ending}` : title;
    return { name: named, bytes };
  }
}
