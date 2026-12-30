import { createHash } from 'node:crypto';

import { openBlob, sealToBlob, type Keyring } from '@/lib/crypto/envelope';
import { sha256Hex, randomToken } from '@/lib/crypto/hash';
import { deleteSecret, revealSecret, storeSecret } from '@/lib/crypto/secrets';
import type { Db } from '@/lib/db/types';
import type { Locale } from '@/lib/i18n/config';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';
import type { ActivityEvent, ActivityMetadata, RequestMeta, SessionUser } from '@/modules/auth';
import type { DocumentApi } from '@/modules/documents';

import { mimeOf } from '@/modules/documents';

import { asDraft, changeOf, draftFrom, toLocal } from './draft';
import {
  AppProviderError,
  type AppEvent,
  type AppPart,
  type AppProviderId,
  type FolderEntry,
  type AppProvider,
} from './provider';
import * as repo from './repo';
import {
  fileIdSchema,
  type AppActionPatch,
  type AppCallback,
  type AppConnectionPatch,
  type AppFileInput,
  type AppStart,
} from './schemas';
import { appTools, type AppTools, type ToolContext } from './tools';

/** RULE-149: the notice the person agrees to. A new text gets a new version. */
export const CONSENT_VERSION = '2026-12-30';
/** ADR-049 §1.3. */
const STATE_TTL_MS = 10 * 60_000;
/** RULE-153 (P). */
export const CARD_TTL_MS = 24 * 3_600_000;
/** RULE-011: files at once. */
export const MAX_PICKED = 10;
/** Names here have at most 255 characters; the ending stays. */
const shortName = (name: string) =>
  name
    .trim()
    .replace(/^(.{200}).{40,}(\.[^.]{1,10})$/su, '$1$2')
    .slice(0, 255);
/** A confirmation that never ended (the server stopped in the middle) is unclear, never repeated (EC-298). */
const SENDING_MS = 2 * 60_000;
/** The parts that are built; the others are not offered. */
export const BUILT_PARTS: readonly AppPart[] = ['files', 'calendar'];

/** `AppConnection` (API-257). */
export interface AppConnection {
  id: string;
  provider: AppProviderId;
  address: string;
  parts: AppPart[];
  agentIds: string[];
  inToday: boolean;
  inReport: boolean;
  /** `paused`: the plan, the team or the platform does not include it now. */
  state: 'active' | 'reconnect' | 'paused';
  /** EC-348: copies of files that are deleted when this connection ends (Google only). */
  copiedFiles: number;
  lastUsedAt: string | null;
  connectedAt: string;
}
export interface AppOverview {
  apps: { provider: AppProviderId; part: AppPart; reason: Exclude<repo.AppReason, 'not_open'> | null }[];
  connections: AppConnection[];
  /** Null in a personal account. */
  team: { enabled: boolean } | null;
}

/** `AppAction` (API-265): a card. Times are local times of the person. */
export interface AppAction {
  id: string;
  messageId: string;
  kind: repo.ActionKind;
  state: repo.ActionState;
  version: number;
  expiresAt: string;
  provider: AppProviderId;
  address: string;
  timeZone: string;
  scope: 'one' | 'all';
  repeats: boolean;
  gone: boolean;
  event: CardEvent | null;
  before: CardEvent | null;
}
export interface CardEvent {
  title: string;
  start: string;
  /** For an all-day event the last day itself. */
  end: string;
  allDay: boolean;
  location: string | null;
  description: string | null;
  guests: string[];
}

export interface AppServiceDeps {
  db: Db;
  clock: Clock;
  keyring: Keyring;
  /** Missing: this provider is not set up on the server. */
  providers: Partial<Record<AppProviderId, AppProvider>>;
  activity(
    accountId: string,
    event: ActivityEvent,
    meta: RequestMeta | null,
    metadata: ActivityMetadata,
  ): Promise<void>;
  notify(
    accountId: string,
    template: 'appConnected' | 'appReconnect',
    params: Record<string, string>,
    key: string,
  ): Promise<void>;
  files: FileTarget;
}

/** What the documents module does with a fetched file (RULE-150: the rules of an upload). */
export interface FileTarget {
  readonly maxBytes: number;
  add(
    accountId: string,
    input: Omit<AppFileInput, 'fileId'> & { filename: string },
    bytes: Uint8Array,
    onNew: (documentId: string) => Promise<void>,
  ): Promise<{ document: DocumentApi; duplicate: boolean }>;
  get(accountId: string, documentId: string): Promise<DocumentApi>;
  deleteStored(keys: string[]): Promise<void>;
}

/** Today must not wait for a calendar that hangs. */
const DAY_WAIT_MS = 5_000;

const LABEL: Record<AppProviderId, string> = { microsoft: 'Microsoft', google: 'Google' };
/** `picked`: the person comes back from Google's window with files (not read yet). */
export type LinkAnswer = (
  { result: LinkResult } | { picked: string[]; connectionId: string; place: string }
) & {
  /** The language of the page that the person left; missing when the request is unknown. */
  locale?: Locale;
};
export type LinkResult = 'connected' | 'cancelled' | 'administrator' | 'missing' | 'failed';

export interface EventsAnswer {
  events: { event: AppEvent; connection: repo.ConnectionRow }[];
  /** Addresses of calendars that could not be read (EC-305). */
  failed: string[];
}

/**
 * CR-035 (US-147, US-149, US-150, US-153; FR-166, FR-168, FR-169, FR-172; RULE-149..RULE-156; ADR-049): the person's own
 * calendars at Microsoft and Google. Reading needs no copy: events are read when they are needed and not stored. Nothing is
 * changed without the person's Confirm on a card.
 */
export class AppService {
  constructor(private readonly deps: AppServiceDeps) {}

  private provider(id: AppProviderId): AppProvider {
    const provider = this.deps.providers[id];
    if (!provider) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'This app is not set up.' });
    return provider;
  }

  /** Apps that the platform opened, that are set up and built; closed ones are not shown (RULE-155). */
  private async states() {
    const rows = await repo.appStates(this.deps.db);
    return rows.flatMap(({ app, reason }) => {
      const [provider, part] = app.split('_') as [AppProviderId, AppPart];
      return reason === 'not_open' || !this.deps.providers[provider] || !BUILT_PARTS.includes(part)
        ? []
        : [{ provider, part, reason }];
    });
  }
  private async usable(provider: AppProviderId, part: AppPart): Promise<boolean> {
    return (await this.states()).some((s) => s.provider === provider && s.part === part && s.reason === null);
  }

  // --- API-257, API-260, API-268 --------------------------------------------------------------------------------

  async overview(accountId: string): Promise<AppOverview> {
    const { db } = this.deps;
    const [apps, rows, team, copies] = await Promise.all([
      this.states(),
      repo.connections(db, accountId),
      repo.teamSwitch(db, accountId),
      repo.googleCopies(db, accountId),
    ]);
    const open = (row: repo.ConnectionRow) =>
      row.parts.some((part) =>
        apps.some((a) => a.provider === row.provider && a.part === part && a.reason === null),
      );
    return {
      apps,
      team: team.team ? { enabled: team.on } : null,
      connections: rows.map((row) => ({
        id: row.id,
        provider: row.provider,
        address: row.address,
        parts: row.parts,
        agentIds: row.agent_ids,
        inToday: row.in_today,
        inReport: row.in_report,
        state: open(row) ? row.state : 'paused',
        copiedFiles: copies.filter((x) => x.connection_id === row.id).length,
        lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
        connectedAt: new Date(row.created_at).toISOString(),
      })),
    };
  }

  async change(accountId: string, id: string, patch: AppConnectionPatch): Promise<AppOverview> {
    const { db } = this.deps;
    await this.checkAgents(accountId, patch.agentIds ?? []);
    if (!(await repo.patchConnection(db, accountId, id, patch))) throw new AppError('NOT_FOUND');
    return this.overview(accountId);
  }

  async setTeamSwitch(accountId: string, on: boolean): Promise<AppOverview> {
    await repo.setTeamSwitch(this.deps.db, on);
    return this.overview(accountId);
  }

  private async checkAgents(accountId: string, ids: string[]): Promise<void> {
    if (!(await repo.agentsExist(this.deps.db, accountId, ids)))
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'agentIds', message: 'Unknown agent.' }],
      });
  }

  // --- API-258, API-259: connect ----------------------------------------------------------------------------------

  async start(
    user: SessionUser,
    providerId: AppProviderId,
    input: AppStart,
    redirectUri: string,
    locale: Locale,
  ): Promise<{ authUrl: string }> {
    const { db, keyring, clock } = this.deps;
    const provider = this.provider(providerId);
    const parts = [...new Set(input.parts)];
    for (const part of parts)
      if (!(await this.usable(providerId, part)))
        throw new AppError('APP_LINK_UNAVAILABLE', { rule: 'RULE-154' });
    await this.checkAgents(user.accountId, input.agentIds);
    const verifier = randomToken();
    const state = randomToken();
    const now = clock.now();
    await repo.insertPending(db, {
      stateHash: sha256Hex(state),
      accountId: user.accountId,
      sessionId: user.sessionId,
      verifier: sealToBlob(keyring, verifier, `app:${user.sessionId}`),
      request: {
        provider: providerId,
        parts,
        agentIds: [...new Set(input.agentIds)],
        consentVersion: CONSENT_VERSION,
        locale,
      },
      expiresAt: new Date(now.getTime() + STATE_TTL_MS),
      now,
    });
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    return { authUrl: provider.authUrl({ parts, state, challenge, redirectUri }) };
  }

  /** What the page says afterwards. Nothing is stored unless the answer is `connected`. */
  async complete(
    user: SessionUser,
    providerId: AppProviderId,
    answer: AppCallback,
    redirectUri: string,
    meta: RequestMeta,
  ): Promise<LinkAnswer> {
    const { db, clock } = this.deps;
    const pending = await repo.takePending(db, {
      stateHash: sha256Hex(answer.state),
      accountId: user.accountId,
      sessionId: user.sessionId,
      now: clock.now(),
    });
    if (!pending || pending.request.provider !== providerId) return { result: 'failed' };
    const { pick, locale } = pending.request;
    // The one-time code of Google's window is not used: the files are read with the key of the connection.
    if (pick) {
      const ids = (answer.picked_file_ids ?? '')
        .split(',')
        .filter((id) => fileIdSchema.safeParse(id).success);
      return { ...pick, picked: ids.slice(0, MAX_PICKED), locale };
    }
    return { result: await this.connected(user, providerId, answer, pending, redirectUri, meta), locale };
  }

  private async connected(
    user: SessionUser,
    providerId: AppProviderId,
    answer: AppCallback,
    pending: { verifier: Buffer; request: repo.PendingLink },
    redirectUri: string,
    meta: RequestMeta,
  ): Promise<LinkResult> {
    const { db, keyring, clock } = this.deps;
    const provider = this.provider(providerId);
    if (!answer.code) {
      // EC-290: Microsoft's numbers for "an administrator must approve" (AADSTS65001, AADSTS90094, AADSTS90095).
      const text = `${answer.error ?? ''} ${answer.error_description ?? ''}`;
      if (/AADSTS(65001|9009[45])|admin_policy_enforced|consent_required/u.test(text)) return 'administrator';
      return answer.error === 'access_denied' ? 'cancelled' : 'failed';
    }
    const { parts: asked, agentIds, consentVersion } = pending.request;
    try {
      const tokens = await provider.exchange({
        code: answer.code,
        verifier: openBlob(keyring, pending.verifier, `app:${user.sessionId}`).toString('utf8'),
        redirectUri,
      });
      const { person, refreshToken } = tokens;
      if (!person || !refreshToken) return 'failed';
      const parts = provider.granted(tokens.scopes, asked);
      if (parts.length === 0) return 'missing'; // EC-291
      for (const part of parts) if (!(await this.usable(providerId, part))) return 'failed';
      const id = await db.transaction(async (tx) => {
        const secretId = await storeSecret(tx, keyring, user.accountId, refreshToken);
        const saved = await repo.saveConnection(tx, {
          accountId: user.accountId,
          provider: providerId,
          externalId: person.id,
          address: person.address,
          parts,
          agentIds,
          secretId,
          consentVersion,
          now: clock.now(),
        });
        if (saved.oldSecretId) await deleteSecret(tx, user.accountId, saved.oldSecretId);
        return saved.id;
      });
      await this.deps.activity(user.accountId, 'app_connected', meta, { provider: providerId });
      // SEC-103: the person sees which account was connected.
      await this.deps.notify(
        user.accountId,
        'appConnected',
        { provider: LABEL[providerId], address: person.address },
        `app-connected:${id}:${clock.now().getTime()}`,
      );
      return parts.length < asked.length ? 'missing' : 'connected';
    } catch (error) {
      if (error instanceof AppProviderError) return 'failed';
      throw error;
    }
  }

  /** API-261: from this moment nothing uses it. Then the access is withdrawn at the provider, where that exists. */
  async disconnect(user: SessionUser, id: string, meta: RequestMeta): Promise<void> {
    const { db, keyring, providers } = this.deps;
    const row = await repo.connection(db, user.accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    const key = await revealSecret(db, keyring, user.accountId, row.secret_id).catch(() => null);
    const copies = (await repo.googleCopies(db, user.accountId)).filter((x) => x.connection_id === id);
    // The database deletes the copies from Google with the connection (EC-348); their stored files go here.
    await repo.removeConnection(db, user.accountId, id);
    await this.deps.files.deleteStored(copies.flatMap((x) => [x.storage_key, x.text_key ?? []].flat()));
    await this.deps.activity(user.accountId, 'app_disconnected', meta, { provider: row.provider });
    if (key) await providers[row.provider]?.revoke(key);
  }

  // --- Reading ------------------------------------------------------------------------------------------------------

  /** A short-lived access key, in memory only. A refused one asks the person to connect again, once (EC-292). */
  private async token(accountId: string, row: repo.ConnectionRow): Promise<string> {
    const { db, keyring, clock } = this.deps;
    try {
      const old = await revealSecret(db, keyring, accountId, row.secret_id);
      const tokens = await this.provider(row.provider).refresh(old);
      if (tokens.refreshToken && tokens.refreshToken !== old) {
        const next = tokens.refreshToken;
        await db.transaction(async (tx) => {
          const secretId = await storeSecret(tx, keyring, accountId, next);
          const mine = await repo.replaceSecret(tx, accountId, row.id, row.secret_id, secretId);
          await deleteSecret(tx, accountId, mine ? row.secret_id : secretId);
        });
      }
      await repo.used(db, accountId, row.id, clock.now());
      return tokens.accessToken;
    } catch (error) {
      if (!(error instanceof AppProviderError)) throw error;
      if (error.failure === 'reconnect' && (await repo.markReconnect(db, accountId, row.id)))
        await this.deps.notify(
          accountId,
          'appReconnect',
          { provider: LABEL[row.provider], address: row.address },
          `app-reconnect:${row.id}:${clock.now().getTime()}`,
        );
      throw error;
    }
  }

  private async calendars(
    accountId: string,
    which: (row: repo.ConnectionRow) => boolean,
  ): Promise<{ rows: repo.ConnectionRow[]; open: boolean }> {
    const states = (await this.states()).filter((s) => s.part === 'calendar' && s.reason === null);
    if (states.length === 0) return { rows: [], open: false };
    const rows = (await repo.connections(this.deps.db, accountId)).filter(
      (row) =>
        row.parts.includes('calendar') && states.some((s) => s.provider === row.provider) && which(row),
    );
    return { rows, open: true };
  }

  /** Each calendar for itself: one that does not answer never hides the others. */
  async events(
    accountId: string,
    rows: repo.ConnectionRow[],
    from: Date,
    to: Date,
    keys: Map<string, Promise<string>> = new Map(),
  ): Promise<EventsAnswer> {
    const answer: EventsAnswer = { events: [], failed: [] };
    await Promise.all(
      rows.map(async (connection) => {
        try {
          if (connection.state !== 'active') throw new AppProviderError('reconnect');
          const key = keys.get(connection.id) ?? this.token(accountId, connection);
          keys.set(connection.id, key);
          const events = await this.provider(connection.provider).listEvents(await key, from, to);
          answer.events.push(...events.map((event) => ({ event, connection })));
        } catch (error) {
          if (!(error instanceof AppProviderError)) throw error;
          answer.failed.push(connection.address);
        }
      }),
    );
    answer.events.sort((a, b) => a.event.start.localeCompare(b.event.start));
    return answer;
  }

  /** Today and the daily report (RULE-151); null when no calendar is switched on for it. */
  async day(
    accountId: string,
    place: 'today' | 'report',
    from: Date,
    to: Date,
  ): Promise<{
    events: { id: string; title: string; at: string; end: string; allDay: boolean }[];
    failed: boolean;
  } | null> {
    const { rows } = await this.calendars(accountId, (r) => (place === 'today' ? r.in_today : r.in_report));
    if (rows.length === 0) return null;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<EventsAnswer>((resolve) => {
      timer = setTimeout(() => resolve({ events: [], failed: rows.map((r) => r.address) }), DAY_WAIT_MS);
    });
    const { events, failed } = await Promise.race([this.events(accountId, rows, from, to), late]).finally(
      () => clearTimeout(timer),
    );
    return {
      failed: failed.length > 0,
      events: events.map(({ event, connection }) => ({
        id: `${connection.id}:${sha256Hex(event.id).slice(0, 16)}`,
        title: event.title,
        at: event.start,
        end: event.end,
        allDay: event.allDay,
      })),
    };
  }

  /** Retrieval hook: the tools of one answer, only for the agents that the person chose. */
  async tools(
    context: Omit<ToolContext, 'zone' | 'now' | 'rows' | 'read' | 'prepare'>,
  ): Promise<AppTools | null> {
    const { db, clock } = this.deps;
    const { accountId, agentId, messageId } = context;
    const { rows, open } = await this.calendars(accountId, (row) => row.agent_ids.includes(agentId));
    if (!open) return null;
    await repo.clearOpen(db, accountId, messageId);
    const keys = new Map<string, Promise<string>>();
    return appTools({
      ...context,
      rows,
      now: clock.now(),
      zone: await repo.timeZone(db),
      read: (from, to) => this.events(accountId, rows, from, to, keys),
      prepare: async (card) => {
        const now = clock.now();
        await repo.insertAction(db, {
          accountId,
          messageId,
          ...card,
          now,
          expiresAt: new Date(now.getTime() + CARD_TTL_MS),
        });
      },
    });
  }

  // --- Files (API-262..API-264) -----------------------------------------------------------------------------------------

  private async fileConnection(accountId: string, id: string): Promise<repo.ConnectionRow> {
    const row = await repo.connection(this.deps.db, accountId, id);
    if (!row?.parts.includes('files')) throw new AppError('NOT_FOUND');
    if (!(await this.usable(row.provider, 'files')))
      throw new AppError('APP_LINK_UNAVAILABLE', { rule: 'RULE-154' });
    if (row.state !== 'active') throw new AppError('APP_RECONNECT_NEEDED');
    return row;
  }
  /** The connections that can give files now; `offer`: an app is open for this account. */
  async fileSources(
    accountId: string,
  ): Promise<{ sources: { id: string; provider: AppProviderId; address: string }[]; offer: boolean }> {
    const open = (await this.states()).filter((s) => s.part === 'files' && s.reason === null);
    if (open.length === 0) return { sources: [], offer: false };
    const rows = await repo.connections(this.deps.db, accountId);
    return {
      offer: true,
      sources: rows
        .filter(
          (r) =>
            r.state === 'active' && r.parts.includes('files') && open.some((s) => s.provider === r.provider),
        )
        .map(({ id, provider, address }) => ({ id, provider, address })),
    };
  }
  private async withFiles<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof AppProviderError)) throw error;
      const { maxBytes } = this.deps.files;
      if (error.failure === 'too_large') throw new AppError('FILE_TOO_LARGE', { extensions: { maxBytes } });
      if (error.failure === 'reconnect') throw new AppError('APP_RECONNECT_NEEDED');
      throw new AppError(error.failure === 'unavailable' ? 'SERVICE_UNAVAILABLE' : 'APP_FILE_NOT_FOUND');
    }
  }

  /** API-262: the names of one folder, for the person to choose; nothing is kept. */
  async folder(
    accountId: string,
    id: string,
    folderId: string | null,
  ): Promise<{ entries: (FolderEntry & { allowed: boolean })[]; more: boolean }> {
    const row = await this.fileConnection(accountId, id);
    return this.withFiles(async () => {
      const { entries, more } = await this.provider(row.provider).listFolder(
        await this.token(accountId, row),
        folderId,
      );
      const allowed = (e: FolderEntry) =>
        e.folder || (mimeOf(e.name) !== null && (e.size ?? 0) <= this.deps.files.maxBytes);
      return { entries: entries.map((e) => ({ ...e, allowed: allowed(e) })), more };
    });
  }

  /** API-262 for Google: the address of its own window; the person comes back through API-259. */
  async window(
    user: SessionUser,
    id: string,
    place: string,
    redirectUri: (provider: AppProviderId) => string,
    locale: Locale,
  ): Promise<{ url: string }> {
    const { db, keyring, clock } = this.deps;
    const row = await this.fileConnection(user.accountId, id);
    const state = randomToken();
    const url = this.provider(row.provider).windowUrl({
      state,
      redirectUri: redirectUri(row.provider),
      address: row.address,
    });
    if (!url) throw new AppError('VALIDATION_FAILED');
    const now = clock.now();
    await repo.insertPending(db, {
      stateHash: sha256Hex(state),
      accountId: user.accountId,
      sessionId: user.sessionId,
      verifier: sealToBlob(keyring, randomToken(), `app:${user.sessionId}`),
      request: {
        provider: row.provider,
        parts: ['files'],
        agentIds: [],
        consentVersion: CONSENT_VERSION,
        locale,
        pick: { connectionId: id, place },
      },
      expiresAt: new Date(now.getTime() + STATE_TTL_MS),
      now,
    });
    return { url };
  }

  /** API-263: one chosen file into Knowledge or a conversation, with the rules of an upload (EC-293, EC-294). */
  async importFile(
    accountId: string,
    id: string,
    input: AppFileInput,
  ): Promise<{ document: DocumentApi; duplicate: boolean }> {
    const connection = await this.fileConnection(accountId, id);
    return this.fetchInto(accountId, connection, input);
  }

  private async fetchInto(
    accountId: string,
    connection: repo.ConnectionRow,
    input: AppFileInput,
    keepName?: string,
  ): Promise<{ document: DocumentApi; duplicate: boolean }> {
    const { db, files } = this.deps;
    const { fileId, ...target } = input;
    const file = await this.withFiles(async () =>
      this.provider(connection.provider).downloadFile(
        await this.token(accountId, connection),
        fileId,
        files.maxBytes,
      ),
    );
    return files.add(
      accountId,
      { ...target, filename: keepName ?? shortName(file.name) },
      file.bytes,
      (documentId) => repo.saveSource(db, { accountId, documentId, connection, fileId }),
    );
  }

  /** API-264, "Get newest version": works like Replace (RULE-150). The copy stays as it is when anything fails (EC-295). */
  async refreshFile(
    accountId: string,
    documentId: string,
  ): Promise<{ document: DocumentApi; duplicate: boolean }> {
    const document = await this.deps.files.get(accountId, documentId);
    const source = await repo.source(this.deps.db, accountId, documentId);
    if (!source || document.purpose !== 'knowledge') throw new AppError('NOT_FOUND');
    if (!source.connection_id) throw new AppError('APP_RECONNECT_NEEDED');
    const connection = await this.fileConnection(accountId, source.connection_id);
    return this.fetchInto(
      accountId,
      connection,
      { fileId: source.file_id, purpose: 'knowledge', replaceDocumentId: documentId },
      document.filename,
    );
  }

  // --- Cards (API-265, API-266) -----------------------------------------------------------------------------------------

  private card(row: repo.ActionRow, zone: string): AppAction {
    const now = this.deps.clock.now().getTime();
    const payload = 'event' in row.payload ? (row.payload as repo.ActionPayload) : null;
    const show = (e: { start: string; end: string; allDay: boolean } & Omit<CardEvent, 'start' | 'end'>) => ({
      title: e.title,
      start: e.allDay ? e.start : toLocal(e.start, zone),
      end: e.allDay
        ? new Date(Date.parse(e.end) - 86_400_000).toISOString().slice(0, 10)
        : toLocal(e.end, zone),
      allDay: e.allDay,
      location: e.location,
      description: e.description,
      guests: e.guests,
    });
    let { state } = row;
    if (state === 'open' && new Date(row.expires_at).getTime() <= now) state = 'expired';
    if (state === 'sending' && now - new Date(row.confirmed_at ?? 0).getTime() > SENDING_MS)
      state = 'unclear';
    return {
      id: row.id,
      messageId: row.message_id,
      kind: row.kind,
      state,
      version: row.version,
      expiresAt: new Date(row.expires_at).toISOString(),
      provider: row.provider,
      address: row.address,
      timeZone: zone,
      scope: payload?.scope ?? 'one',
      repeats: Boolean(row.before?.seriesId),
      gone: payload?.gone ?? false,
      event: payload ? show(payload.event) : null,
      before: row.before ? show({ ...asDraft(row.before) }) : null,
    };
  }

  async cards(accountId: string, threadId: string): Promise<{ items: AppAction[] }> {
    const { db } = this.deps;
    const rows = await repo.threadActions(db, accountId, threadId);
    if (rows.length === 0) return { items: [] };
    const zone = await repo.timeZone(db);
    return { items: rows.map((row) => this.card(row, zone)) };
  }

  private async find(accountId: string, id: string): Promise<repo.ActionRow> {
    const row = await repo.action(this.deps.db, accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    return row;
  }
  async getCard(accountId: string, id: string): Promise<AppAction> {
    return this.card(await this.find(accountId, id), await repo.timeZone(this.deps.db));
  }

  /** The person corrects the card before Confirm. A cancellation has only "this one or all". */
  async editCard(accountId: string, id: string, patch: AppActionPatch): Promise<AppAction> {
    const { db, clock } = this.deps;
    const row = await this.find(accountId, id);
    if (!('event' in row.payload) || row.version !== patch.version) throw new AppError('CONFLICT');
    const payload = row.payload as repo.ActionPayload;
    const { version, scope = payload.scope, ...input } = patch;
    if (scope === 'all' && !row.before?.seriesId) throw new AppError('VALIDATION_FAILED');
    if (row.kind === 'event_cancel' && Object.keys(input).length > 0) throw new AppError('VALIDATION_FAILED');
    if (row.kind === 'event_update') delete input.description;
    const event =
      row.kind === 'event_cancel' ? payload.event : draftFrom(input, await repo.timeZone(db), payload.event);
    if (typeof event === 'string')
      throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: event, message: 'Not valid.' }] });
    this.assertScope(row, event, scope);
    if (!(await repo.changeAction(db, accountId, id, version, { event, scope }, clock.now())))
      throw new AppError('CONFLICT');
    return this.getCard(accountId, id);
  }

  /** EC-303: a new time counts for one occurrence only; the days of the others would move with it. */
  private assertScope(row: repo.ActionRow, event: repo.ActionPayload['event'], scope: 'one' | 'all'): void {
    if (row.kind !== 'event_update' || scope !== 'all' || !row.before) return;
    if (changeOf(asDraft(row.before), event).start !== undefined)
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'scope', message: 'A new time is possible for one event only.' }],
      });
  }

  async discard(accountId: string, id: string): Promise<AppAction> {
    await this.find(accountId, id);
    await repo.endAction(this.deps.db, accountId, id, 'open', 'discarded');
    return this.getCard(accountId, id);
  }

  /**
   * RULE-153: the only place that changes something at the provider. The row goes from `open` to `sending` in one statement, so
   * a second press finds nothing to do (EC-297); an answer that is not clear is never tried again (EC-298).
   */
  async confirm(user: SessionUser, id: string, version: number, meta: RequestMeta): Promise<AppAction> {
    const { db, clock } = this.deps;
    const { accountId } = user;
    const row = await this.find(accountId, id);
    // EC-300: the plan, the switches and the connection are checked again.
    const connection = await repo.connection(db, accountId, row.connection_id);
    if (!connection || !(await this.usable(row.provider, 'calendar')))
      throw new AppError('APP_LINK_UNAVAILABLE', { rule: 'RULE-154' });
    if (connection.state !== 'active') throw new AppError('APP_RECONNECT_NEEDED');
    if (!(await repo.claimAction(db, accountId, id, version, clock.now()))) {
      const now = await this.find(accountId, id);
      if (now.state === 'open' && now.version !== version) throw new AppError('CONFLICT');
      return this.getCard(accountId, id);
    }
    // SEC-104: what is sent is what the row holds, read again after the claim.
    const claimed = await this.find(accountId, id);
    try {
      const done = await this.send(accountId, claimed, connection);
      if (done) await this.deps.activity(accountId, 'app_event_changed', meta, { provider: row.provider });
    } catch (error) {
      if (!(error instanceof AppProviderError)) {
        await repo.endAction(db, accountId, id, 'sending', 'unclear');
        throw error;
      }
      if (!error.certain) await repo.endAction(db, accountId, id, 'sending', 'unclear');
      else if (error.failure === 'not_found')
        await repo.endAction(db, accountId, id, 'sending', 'changed', { gone: true });
      else if (error.failure === 'refused') await repo.endAction(db, accountId, id, 'sending', 'failed');
      else {
        // It is certain that nothing happened, so the person may press again.
        await repo.endAction(db, accountId, id, 'sending', 'open');
        throw new AppError(error.failure === 'reconnect' ? 'APP_RECONNECT_NEEDED' : 'SERVICE_UNAVAILABLE');
      }
    }
    return this.getCard(accountId, id);
  }

  /** False: the event was changed elsewhere and nothing was sent (EC-299). */
  private async send(
    accountId: string,
    row: repo.ActionRow,
    connection: repo.ConnectionRow,
  ): Promise<boolean> {
    const { db } = this.deps;
    const provider = this.provider(row.provider);
    const { event, scope } = row.payload as repo.ActionPayload;
    const key = await this.token(accountId, connection);
    if (row.kind === 'event_create') {
      await provider.createEvent(key, event, row.id);
    } else {
      const before = row.before as AppEvent;
      const current = await provider.getEvent(key, before.id);
      if (current.version !== before.version) {
        await repo.endAction(db, accountId, row.id, 'sending', 'changed', { before: current });
        return false;
      }
      const target =
        scope === 'all' && current.seriesId ? await provider.getEvent(key, current.seriesId) : current;
      if (row.kind === 'event_cancel') await provider.cancelEvent(key, target);
      else await provider.updateEvent(key, target, changeOf(asDraft(before), event));
    }
    await repo.endAction(db, accountId, row.id, 'sending', 'done');
    return true;
  }
}
