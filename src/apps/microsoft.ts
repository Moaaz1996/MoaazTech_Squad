import { z } from 'zod';

import { apiRequest, DOWNLOAD_TIMEOUT_MS, readLimited, tokenRequest } from './oauth';
import {
  AppProviderError,
  MAX_EVENTS,
  type AppEvent,
  type AppPart,
  type AppProvider,
  type EventChange,
  type EventDraft,
  type FolderEntry,
  type PickedFile,
  type ProviderConfig,
} from '@/modules/apps';

const SCOPES: Record<AppPart, string[]> = {
  files: ['Files.Read'],
  calendar: ['Calendars.ReadWrite'],
  mail: ['Mail.Read', 'Mail.Send'],
};

const time = z.looseObject({ dateTime: z.string() });
const eventSchema = z.looseObject({
  id: z.string().min(1),
  '@odata.etag': z.string().optional(),
  changeKey: z.string().optional(),
  subject: z.string().nullish(),
  bodyPreview: z.string().nullish(),
  start: time,
  end: time,
  isAllDay: z.boolean().default(false),
  isCancelled: z.boolean().default(false),
  isOrganizer: z.boolean().default(false),
  showAs: z.string().nullish(),
  responseStatus: z.looseObject({ response: z.string().nullish() }).nullish(),
  seriesMasterId: z.string().nullish(),
  location: z.looseObject({ displayName: z.string().nullish() }).nullish(),
  attendees: z
    .array(
      z.looseObject({
        emailAddress: z.looseObject({ address: z.string().nullish(), name: z.string().nullish() }),
      }),
    )
    .default([]),
});
const listSchema = z.looseObject({ value: z.array(z.unknown()) });
const itemSchema = z.looseObject({
  id: z.string().min(1).max(500),
  name: z.string().min(1),
  size: z.number().optional(),
  file: z.unknown().optional(),
  folder: z.unknown().optional(),
});
const MAX_ENTRIES = 200;
const FIELDS =
  'id,changeKey,subject,bodyPreview,start,end,isAllDay,isCancelled,isOrganizer,showAs,responseStatus,seriesMasterId,location,attendees';

/** Asked for in UTC, without a "Z". An all-day event is at midnight of its own date. */
const instant = (value: string, allDay: boolean) =>
  allDay ? value.slice(0, 10) : new Date(`${value.slice(0, 19)}Z`).toISOString();

function toEvent(raw: unknown): AppEvent | null {
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return null; // EC-351: an unknown form counts as not available
  const e = parsed.data;
  if (e.isCancelled) return null;
  return {
    id: e.id,
    title: e.subject ?? '',
    start: instant(e.start.dateTime, e.isAllDay),
    end: instant(e.end.dateTime, e.isAllDay),
    allDay: e.isAllDay,
    location: e.location?.displayName || null,
    description: e.bodyPreview || null,
    guests: e.attendees.flatMap(({ emailAddress: a }) =>
      a.address ? [{ email: a.address, name: a.name ?? null }] : [],
    ),
    canChange: e.isOrganizer,
    free: e.showAs === 'free' || e.responseStatus?.response === 'declined',
    seriesId: e.seriesMasterId ?? null,
    version: e.changeKey ?? e['@odata.etag'] ?? '',
  };
}

/** The body of a new or changed event; only the given fields. */
function toBody(change: EventChange): Record<string, unknown> {
  const at = (value: string) => ({ dateTime: value.replace(/(\.\d+)?Z$/u, ''), timeZone: 'UTC' });
  const day = (value: string) => ({ dateTime: `${value}T00:00:00`, timeZone: 'UTC' });
  const when = change.allDay ? day : at;
  return {
    ...(change.title === undefined ? {} : { subject: change.title }),
    ...(change.start === undefined ? {} : { start: when(change.start), isAllDay: change.allDay ?? false }),
    ...(change.end === undefined ? {} : { end: when(change.end) }),
    ...(change.location === undefined ? {} : { location: { displayName: change.location ?? '' } }),
    ...(change.description === undefined
      ? {}
      : { body: { contentType: 'text', content: change.description ?? '' } }),
    ...(change.guests === undefined
      ? {}
      : { attendees: change.guests.map((address) => ({ type: 'required', emailAddress: { address } })) }),
  };
}

/** ADR-049: Microsoft Graph v1.0. The person's main calendar and own OneDrive. */
export class MicrosoftApps implements AppProvider {
  readonly id = 'microsoft' as const;
  private readonly login: string;
  private readonly graph: string;

  constructor(private readonly config: ProviderConfig) {
    const fake = config.upstreamOrigin && `${config.upstreamOrigin}/ms-apps`;
    // "common": work, school and personal accounts.
    this.login = `${fake || 'https://login.microsoftonline.com'}/common/oauth2/v2.0`;
    this.graph = fake ? `${fake}/graph` : 'https://graph.microsoft.com/v1.0';
  }

  authUrl(args: Parameters<AppProvider['authUrl']>[0]): string {
    return `${this.login}/authorize?${new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      response_mode: 'query',
      redirect_uri: args.redirectUri,
      scope: ['openid', 'email', 'profile', 'offline_access', ...args.parts.flatMap((p) => SCOPES[p])].join(
        ' ',
      ),
      state: args.state,
      code_challenge: args.challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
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
    return tokenRequest(this.config, `${this.login}/token`, fields, (who) =>
      typeof who.oid === 'string' && typeof who.tid === 'string'
        ? `${who.tid}:${who.oid}`
        : typeof who.sub === 'string'
          ? who.sub
          : null,
    );
  }

  granted(scopes: string[], asked: AppPart[]): AppPart[] {
    const have = new Set(scopes.map((s) => s.replace('https://graph.microsoft.com/', '').toLowerCase()));
    return asked.filter((part) => SCOPES[part].every((s) => have.has(s.toLowerCase())));
  }

  /** Microsoft has no way to withdraw one app from here; the page links to the person's own page. */
  async revoke(): Promise<void> {}

  private call(token: string, path: string, init: { method?: string; body?: unknown } = {}) {
    const { method = 'GET', body } = init;
    return apiRequest(
      this.config,
      `${this.graph}${path}`,
      {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
          prefer: 'outlook.timezone="UTC"',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      method === 'GET',
    );
  }

  async listEvents(token: string, from: Date, to: Date): Promise<AppEvent[]> {
    const query = new URLSearchParams({
      startDateTime: from.toISOString(),
      endDateTime: to.toISOString(),
      $select: FIELDS,
      $orderby: 'start/dateTime',
      $top: String(MAX_EVENTS),
    });
    const { body } = await this.call(token, `/me/calendarView?${query.toString()}`);
    const list = listSchema.safeParse(body);
    if (!list.success) throw new AppProviderError('unavailable');
    return list.data.value.map(toEvent).filter((e) => e !== null);
  }

  async getEvent(token: string, id: string): Promise<AppEvent> {
    const { body } = await this.call(token, `/me/events/${encodeURIComponent(id)}?$select=${FIELDS}`);
    const event = toEvent(body);
    if (!event) throw new AppProviderError('not_found');
    return event;
  }

  async createEvent(token: string, event: EventDraft, onceKey: string): Promise<void> {
    await this.call(token, '/me/events', {
      method: 'POST',
      body: { ...toBody(event), transactionId: onceKey },
    });
  }

  async updateEvent(token: string, before: AppEvent, change: EventChange): Promise<void> {
    await this.call(token, `/me/events/${encodeURIComponent(before.id)}`, {
      method: 'PATCH',
      body: toBody(change),
    });
  }

  /** With guests everybody is told; without guests there is nobody to tell. */
  async cancelEvent(token: string, event: AppEvent): Promise<void> {
    const path = `/me/events/${encodeURIComponent(event.id)}`;
    if (event.guests.length > 0) await this.call(token, `${path}/cancel`, { method: 'POST', body: {} });
    else await this.call(token, path, { method: 'DELETE' });
  }

  windowUrl(): null {
    return null;
  }

  /** Files and folders of the own OneDrive; notebooks and links to files of others are left out. */
  async listFolder(
    token: string,
    folderId: string | null,
  ): Promise<{ entries: FolderEntry[]; more: boolean }> {
    const folder = folderId === null ? 'root' : `items/${encodeURIComponent(folderId)}`;
    const query = `$select=id,name,size,file,folder&$orderby=name&$top=${MAX_ENTRIES}`;
    const { body } = await this.call(token, `/me/drive/${folder}/children?${query}`);
    const list = listSchema.safeParse(body);
    if (!list.success) throw new AppProviderError('unavailable');
    const entries = list.data.value.flatMap((raw) => {
      const { success, data } = itemSchema.safeParse(raw);
      return success && (data.file || data.folder)
        ? [{ id: data.id, name: data.name, folder: Boolean(data.folder), size: data.size ?? null }]
        : [];
    });
    return { entries, more: '@odata.nextLink' in list.data };
  }

  async downloadFile(token: string, id: string, maxBytes: number): Promise<PickedFile> {
    const path = `/me/drive/items/${encodeURIComponent(id)}`;
    const { body } = await this.call(token, `${path}?$select=id,name,size,file`);
    const item = itemSchema.safeParse(body);
    if (!item.success) throw new AppProviderError('unavailable');
    if (!item.data.file) throw new AppProviderError('not_found');
    if ((item.data.size ?? 0) > maxBytes) throw new AppProviderError('too_large');
    try {
      const signal = AbortSignal.timeout(this.config.timeoutMs ?? DOWNLOAD_TIMEOUT_MS);
      // Graph answers with a short-lived address of the file; our key must not go there.
      const first = await this.config.fetch(`${this.graph}${path}/content`, {
        headers: { authorization: `Bearer ${token}` },
        signal,
        cache: 'no-store',
        redirect: 'manual',
      });
      const target = first.headers.get('location');
      if (first.status === 404) throw new AppProviderError('not_found');
      if (first.status !== 302 || !target) throw new AppProviderError('unavailable');
      if (!this.config.upstreamOrigin && !target.startsWith('https://'))
        throw new AppProviderError('unavailable');
      const res = await this.config.fetch(target, { signal, cache: 'no-store', redirect: 'error' });
      if (!res.ok) throw new AppProviderError(res.status === 404 ? 'not_found' : 'unavailable');
      return { name: item.data.name, bytes: await readLimited(res, maxBytes) };
    } catch (error) {
      if (error instanceof AppProviderError) throw error;
      throw new AppProviderError('unavailable');
    }
  }
}
