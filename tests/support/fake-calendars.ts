/**
 * Test double of the calendars of Microsoft (Graph) and Google (its service for AI agents) with their sign-in pages (CR-035,
 * ADR-049; no network, no real account). Both providers have one person each and share nothing.
 */
export const APPS_ENV = {
  MICROSOFT_APPS_CLIENT_ID: 'ms-apps-client',
  MICROSOFT_APPS_CLIENT_SECRET: 'ms-apps-secret-test-only',
  GOOGLE_APPS_CLIENT_ID: 'google-apps-client',
  GOOGLE_APPS_CLIENT_SECRET: 'google-apps-secret-test-only',
};
/** Google's file window gives back these ids in browser tests. */
export const PICKED = 'drive-1';
export type FakeProvider = 'microsoft' | 'google';

export interface FakeEvent {
  id: string;
  title: string;
  /** UTC `YYYY-MM-DDTHH:mm:ss`; a date for an all-day event. */
  start: string;
  end: string;
  guests?: string[];
  location?: string;
  description?: string;
  mine?: boolean;
  seriesId?: string;
  version?: number;
  /** When it was changed last; missing: the provider does not say. */
  changedAt?: string;
}
/** OneDrive or Google Drive. In the double of Google only the files that were picked are here (`drive.file`). */
export interface FakeFile {
  id: string;
  name: string;
  /** Missing: a folder. */
  bytes?: Uint8Array;
  mimeType?: string;
  parent?: string;
  size?: number;
}
/** A mail in Outlook. */
export interface FakeMail {
  id: string;
  subject: string;
  from: string;
  to?: string[];
  cc?: string[];
  replyTo?: string[];
  /** UTC `YYYY-MM-DDTHH:mm:ssZ`. */
  at: string;
  text: string;
  read?: boolean;
  folder?: 'inbox' | 'sentitems';
  attachments?: string[];
}
export interface CalendarCall {
  name: string;
  args: Record<string, unknown>;
}

const json = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const FILES_SCOPE = { microsoft: 'Files.Read', google: 'https://www.googleapis.com/auth/drive.file' };
const CALENDAR_SCOPE = {
  microsoft: 'Calendars.ReadWrite',
  google: 'https://www.googleapis.com/auth/calendar.events',
};
const MAIL_SCOPE = { microsoft: 'Mail.Read Mail.Send', google: '' };
const unsigned = (claims: unknown) => `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;

export class FakeCalendar {
  events: FakeEvent[] = [];
  files: FakeFile[] = [];
  mails: FakeMail[] = [];
  /** Changing calls and readings, in order. */
  readonly calls: CalendarCall[] = [];
  readonly revoked: string[] = [];
  readonly tokenRequests: Record<string, string>[] = [];
  address: string;
  /** The person took the calendar away on the consent page. */
  withoutCalendar = false;
  withoutFiles = false;
  withoutMail = false;
  tokenError: string | null = null;
  /** Answers of the next calls: a status, or `lost` (it was done but no answer came back). */
  script: (number | 'lost')[] = [];
  /** Google asks the person before it changes something (DEF-055). */
  asks = false;
  private keys = 0;

  constructor(private readonly provider: FakeProvider) {
    this.address = `person@${provider}.test`;
  }

  reset(): void {
    this.events = [];
    this.files = [];
    this.mails = [];
    this.withoutFiles = false;
    this.withoutMail = false;
    this.calls.length = 0;
    this.revoked.length = 0;
    this.tokenRequests.length = 0;
    this.address = `person@${this.provider}.test`;
    this.withoutCalendar = false;
    this.tokenError = null;
    this.script = [];
    this.asks = false;
  }

  get changes(): CalendarCall[] {
    return this.calls.filter(
      (c) => !['list', 'get', 'folder', 'file', 'content', 'mails', 'mail', 'attachments'].includes(c.name),
    );
  }

  token(body: string): Response {
    const fields = Object.fromEntries(new URLSearchParams(body));
    this.tokenRequests.push(fields);
    if (this.tokenError) return json(400, { error: this.tokenError });
    if (fields.grant_type === 'authorization_code' && (fields.code !== 'good-code' || !fields.code_verifier))
      return json(400, { error: 'invalid_grant' });
    const claims = {
      sub: `sub-${this.address}`,
      oid: `oid-${this.address}`,
      tid: 'tenant',
      email: this.address,
    };
    return json(200, {
      access_token: `access-${++this.keys}`,
      refresh_token: `refresh-${this.provider}-${this.keys}`,
      scope: `openid email ${this.withoutCalendar ? '' : CALENDAR_SCOPE[this.provider]} ${this.withoutFiles ? '' : FILES_SCOPE[this.provider]} ${this.withoutMail ? '' : MAIL_SCOPE[this.provider]}`,
      id_token: unsigned(claims),
    });
  }

  /** Runs one call, or gives the scripted problem. */
  private run(name: string, args: Record<string, unknown>, act: () => unknown): Response | { body: unknown } {
    this.calls.push({ name, args });
    const next = this.script.shift();
    if (typeof next === 'number') return json(next, { error: { message: 'scripted' } });
    const body = act();
    if (next === 'lost') throw new TypeError('fetch failed');
    return { body };
  }
  private find = (id: unknown) => this.events.find((e) => e.id === id);
  private between = (from: string, to: string) =>
    this.events.filter(
      (e) => e.start.slice(0, 19) < to.slice(0, 19) && e.end.slice(0, 19) > from.slice(0, 19),
    );
  private change(event: FakeEvent, next: Partial<FakeEvent>): void {
    Object.assign(event, next, { version: (event.version ?? 1) + 1 });
  }
  private remove(id: unknown): void {
    this.events = this.events.filter((e) => e.id !== id && e.seriesId !== id);
  }

  private oneDrive(url: URL): Response {
    const [, id = '', tail] = /\/me\/drive\/(?:items\/)?([^/]+)\/?(.*)$/u.exec(url.pathname) ?? [];
    const show = (f: FakeFile) => ({
      id: f.id,
      name: f.name,
      size: f.size ?? f.bytes?.byteLength ?? 0,
      ...(f.bytes ? { file: { mimeType: f.mimeType } } : { folder: { childCount: 1 } }),
    });
    if (tail === 'children') {
      const parent = id === 'root' ? undefined : decodeURIComponent(id);
      const out = this.run('folder', { parent }, () => ({
        value: [
          ...this.files.filter((f) => f.parent === parent).map(show),
          { id: 'notebook', name: 'Notes', package: { type: 'oneNote' } },
        ],
      }));
      return out instanceof Response ? out : json(200, out.body);
    }
    const file = this.files.find((f) => f.id === decodeURIComponent(id));
    if (!file) return json(404, { error: { code: 'itemNotFound' } });
    const out = this.run(tail === 'content' ? 'content' : 'file', { id: file.id }, () => show(file));
    if (out instanceof Response) return out;
    if (tail !== 'content') return json(200, out.body);
    const location = `${url.origin}${url.pathname.split('/me/')[0]!}/download/${encodeURIComponent(file.id)}`;
    return new Response(null, { status: 302, headers: { location } });
  }

  private outlook(url: URL, method: string, body: string | null): Response {
    const people = (list: string[] = []) =>
      list.map((address) => ({ emailAddress: { address, name: address.split('@')[0] } }));
    const show = (m: FakeMail) => ({
      id: m.id,
      subject: m.subject,
      from: people([m.from])[0],
      toRecipients: people(m.to ?? [this.address]),
      ccRecipients: people(m.cc),
      receivedDateTime: m.at,
      isRead: m.read ?? false,
      isDraft: false,
      hasAttachments: (m.attachments ?? []).length > 0,
      bodyPreview: m.text.slice(0, 255),
      webLink: `https://outlook.test/mail/${m.id}`,
    });
    const reply = (out: ReturnType<FakeCalendar['run']>, status = 200) =>
      out instanceof Response ? out : json(status, status === 202 ? null : out.body);
    if (method === 'POST') {
      const id = /\/messages\/([^/]+)\/reply$/u.exec(url.pathname)?.[1];
      if (id && !this.mails.some((m) => m.id === id))
        return json(404, { error: { code: 'ErrorItemNotFound' } });
      return reply(
        this.run(id ? 'reply' : 'send', { id, ...JSON.parse(body ?? '{}') }, () => null),
        202,
      );
    }
    const one = /\/messages\/([^/]+)(\/attachments)?$/u.exec(url.pathname);
    if (one) {
      const mail = this.mails.find((m) => m.id === one[1]);
      if (!mail) return json(404, { error: { code: 'ErrorItemNotFound' } });
      if (one[2])
        return reply(
          this.run('attachments', { id: mail.id }, () => ({
            value: (mail.attachments ?? []).map((name) => ({ name })),
          })),
        );
      return reply(
        this.run('mail', { id: mail.id }, () => ({
          ...show(mail),
          replyTo: people(mail.replyTo),
          body: { contentType: 'text', content: mail.text },
        })),
      );
    }
    const folder = /\/mailFolders\/([^/]+)\//u.exec(url.pathname)?.[1];
    const query = Object.fromEntries(url.searchParams);
    const filter = query.$filter ?? '';
    // Microsoft refuses words together with a filter or an order.
    if (query.$search && (filter || query.$orderby))
      return json(400, { error: { code: 'SearchWithFilter' } });
    const wanted = (query.$search ?? '').replaceAll('"', '').split(' ').filter(Boolean);
    const [ge, lt] = ['ge', 'lt'].map(
      (op) => new RegExp(`receivedDateTime ${op} (\\S+)`, 'u').exec(filter)?.[1],
    );
    return reply(
      this.run('mails', query, () => ({
        value: this.mails
          .filter((m) => !folder || (m.folder ?? 'inbox') === folder)
          .filter(
            (m) => (!ge || Date.parse(m.at) >= Date.parse(ge)) && (!lt || Date.parse(m.at) < Date.parse(lt)),
          )
          .filter((m) => !filter.includes('isRead eq false') || !m.read)
          .filter((m) =>
            wanted.every((w) =>
              w.startsWith('from:')
                ? m.from.includes(w.slice(5))
                : `${m.subject} ${m.text}`.toLowerCase().includes(w),
            ),
          )
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, Number(query.$top))
          .map(show),
      })),
    );
  }

  graph(url: URL, method: string, body: string | null): Response {
    const download = /\/download\/([^/]+)$/u.exec(url.pathname);
    if (download) {
      const file = this.files.find((f) => f.id === decodeURIComponent(download[1]!));
      return new Response(Buffer.from(file?.bytes ?? []));
    }
    if (url.pathname.includes('/me/drive/')) return this.oneDrive(url);
    if (/\/me\/(sendMail|messages|mailFolders)/u.test(url.pathname)) return this.outlook(url, method, body);
    const show = (e: FakeEvent) => {
      const at = (v: string) => ({
        dateTime: `${v.length === 10 ? `${v}T00:00:00` : v}.0000000`,
        timeZone: 'UTC',
      });
      return {
        id: e.id,
        changeKey: `v${e.version ?? 1}`,
        lastModifiedDateTime: e.changedAt,
        subject: e.title,
        bodyPreview: e.description ?? '',
        start: at(e.start),
        end: at(e.end),
        isAllDay: e.start.length === 10,
        isOrganizer: e.mine ?? true,
        seriesMasterId: e.seriesId ?? null,
        location: { displayName: e.location ?? '' },
        attendees: (e.guests ?? []).map((address) => ({ emailAddress: { address, name: address } })),
      };
    };
    const args = JSON.parse(body || '{}') as Record<string, unknown>;
    const fields = () => {
      const day = args.isAllDay === true ? 10 : 19;
      const time = (v: unknown) => (v as { dateTime: string } | undefined)?.dateTime.slice(0, day);
      const people = args.attendees as { emailAddress: { address: string } }[] | undefined;
      return {
        ...(args.subject === undefined ? {} : { title: args.subject as string }),
        ...(args.start ? { start: time(args.start)! } : {}),
        ...(args.end ? { end: time(args.end)! } : {}),
        ...(args.location ? { location: (args.location as { displayName: string }).displayName } : {}),
        ...(people ? { guests: people.map((p) => p.emailAddress.address) } : {}),
      };
    };
    const [, id, verb] = /\/me\/events\/?([^/]*)\/?(.*)$/u.exec(url.pathname) ?? [];
    const target = this.find(decodeURIComponent(id ?? ''));
    let out: ReturnType<FakeCalendar['run']>;
    if (url.pathname.endsWith('/me/calendarView')) {
      const { searchParams: q } = url;
      out = this.run('list', {}, () => ({
        value: this.between(q.get('startDateTime')!, q.get('endDateTime')!).map(show),
      }));
    } else if (method === 'POST' && !id) {
      out = this.run('create', args, () => {
        const made = { id: `new-${this.events.length + 1}`, ...fields() } as FakeEvent;
        this.events.push(made);
        return show(made);
      });
    } else if (!target) return json(404, { error: { code: 'ErrorItemNotFound' } });
    else if (method === 'GET') out = this.run('get', { id }, () => show(target));
    else if (method === 'PATCH')
      out = this.run(
        'update',
        { id: target.id, ...args },
        () => (this.change(target, fields()), show(target)),
      );
    else
      out = this.run(verb === 'cancel' ? 'cancel' : 'delete', { id: target.id }, () =>
        this.remove(target.id),
      );
    return out instanceof Response ? out : json(out.body === undefined ? 204 : 200, out.body ?? null);
  }

  mcp(body: string | null): Response {
    const { params } = JSON.parse(body ?? '{}') as {
      params: {
        name: string;
        arguments: Record<string, unknown>;
        _meta?: unknown;
        requestState?: string;
        inputResponses?: Record<string, { action: string }>;
      };
    };
    const { name, arguments: args } = params;
    if (this.asks && ['create_event', 'update_event', 'delete_event'].includes(name)) {
      const asked = `state of ${name} ${JSON.stringify(args)}`;
      const reply = (result: unknown) => json(200, { jsonrpc: '2.0', id: 1, result });
      if (!JSON.stringify(params._meta ?? {}).includes('"elicitation":{"form":{}}'))
        return reply({ isError: true, content: [{ type: 'text', text: 'This needs user confirmation.' }] });
      const given = params.inputResponses?.approval_choice;
      if (given?.action !== 'accept' || params.requestState !== asked)
        return reply({
          resultType: 'input_required',
          requestState: asked,
          inputRequests: {
            approval_choice: {
              method: 'elicitation/create',
              params: {
                mode: 'form',
                message: `**${name}** for this person`,
                requestedSchema: {
                  type: 'object',
                  required: ['approval_choice'],
                  properties: {
                    approval_choice: {
                      type: 'string',
                      title: 'Allow this?',
                      enum: ['ALLOW_ONCE', 'DENY_ONCE'],
                      enumNames: ['Allow once', "Don't allow"],
                    },
                  },
                },
              },
            },
          },
        });
    }
    const show = (e: FakeEvent) => {
      const at = (v: string) => (v.length === 10 ? { date: v } : { dateTime: `${v}Z` });
      return {
        id: e.id,
        summary: e.title,
        description: e.description,
        location: e.location,
        start: at(e.start),
        end: at(e.end),
        updated: e.changedAt ?? `v${e.version ?? 1}`,
        organizer: { self: e.mine ?? true },
        recurringEventId: e.seriesId,
        attendees: (e.guests ?? []).map((email) => ({ email })),
      };
    };
    const target = this.find(args.eventId);
    const fields = () => {
      const size = args.allDay ? 10 : 19;
      const added = ((args.addedAttendees ?? args.attendees) as { email: string }[] | undefined) ?? [];
      const removed = (args.removedAttendeeEmails as string[] | undefined) ?? [];
      return {
        ...(args.summary === undefined ? {} : { title: args.summary as string }),
        ...(args.startTime ? { start: (args.startTime as string).slice(0, size) } : {}),
        ...(args.endTime ? { end: (args.endTime as string).slice(0, size) } : {}),
        ...(args.location === undefined ? {} : { location: args.location as string }),
        guests: [...(target?.guests ?? []).filter((g) => !removed.includes(g)), ...added.map((a) => a.email)],
      };
    };
    const answer = (value: unknown, isError = false) =>
      json(200, {
        jsonrpc: '2.0',
        id: 1,
        result: { isError, content: [{ type: 'text', text: JSON.stringify(value ?? {}) }] },
      });
    if (name === 'get_file_metadata' || name === 'download_file_content') {
      const file = this.files.find((f) => f.id === args.fileId);
      if (!file) return answer('File not found', true);
      const got = this.run(name === 'get_file_metadata' ? 'file' : 'content', args, () =>
        name === 'get_file_metadata'
          ? {
              id: file.id,
              title: file.name,
              mimeType: file.mimeType,
              fileSize: String(file.size ?? file.bytes!.byteLength),
            }
          : { id: file.id, title: file.name, content: Buffer.from(file.bytes!).toString('base64') },
      );
      return got instanceof Response ? got : answer(got.body);
    }
    if (name !== 'list_events' && name !== 'create_event' && !target) return answer('Not Found', true);
    const out =
      name === 'list_events'
        ? this.run('list', args, () => ({
            events: this.between(args.startTime as string, args.endTime as string).map(show),
          }))
        : name === 'get_event'
          ? this.run('get', args, () => show(target!))
          : name === 'create_event'
            ? this.run('create', args, () => {
                const made = { id: `new-${this.events.length + 1}`, ...fields() } as FakeEvent;
                this.events.push(made);
                return show(made);
              })
            : name === 'update_event'
              ? this.run('update', args, () => (this.change(target!, fields()), show(target!)))
              : this.run('delete', args, () => this.remove(target!.id));
    return out instanceof Response ? out : answer(out.body);
  }
}

export const calendars: Record<FakeProvider, FakeCalendar> = {
  microsoft: new FakeCalendar('microsoft'),
  google: new FakeCalendar('google'),
};

/** Null: the address belongs to neither. Real hosts in integration tests, `/ms-apps` and `/google-apps` in browser tests. */
export function calendarResponse(url: string, method: string, body: string | null): Response | null {
  const at = new URL(url);
  const { hostname: host, pathname: path } = at;
  const { microsoft, google } = calendars;
  const ms = path.startsWith('/ms-apps/');
  const gg = path.startsWith('/google-apps/');
  if ((ms || host === 'login.microsoftonline.com') && path.endsWith('/common/oauth2/v2.0/token'))
    return microsoft.token(body ?? '');
  if (ms || host === 'graph.microsoft.com') return microsoft.graph(at, method, body);
  if (
    host === 'calendarmcp.googleapis.com' ||
    host === 'drivemcp.googleapis.com' ||
    (gg && path.endsWith('/mcp/v1'))
  )
    return google.mcp(body);
  if (!gg && host !== 'oauth2.googleapis.com') return null;
  if (path.endsWith('/revoke')) {
    google.revoked.push(new URLSearchParams(body ?? '').get('token') ?? '');
    return json(200, {});
  }
  return google.token(body ?? '');
}
