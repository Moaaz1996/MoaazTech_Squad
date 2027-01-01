import { createHash } from 'node:crypto';

import { openBlob, sealToBlob, type Keyring } from '@/lib/crypto/envelope';
import { sha256Hex, randomToken } from '@/lib/crypto/hash';
import { keyedHash, keyedHashes } from '@/lib/crypto/keyed-hash';
import { deleteSecret, revealSecret, storeSecret } from '@/lib/crypto/secrets';
import type { Db } from '@/lib/db/types';
import type { Locale } from '@/lib/i18n/config';
import { recordError } from '@/lib/error-log';
import { errorReference } from '@/lib/error-reference';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';
import type { ActivityEvent, ActivityMetadata, RequestMeta, SessionUser } from '@/modules/auth';
import type { DocumentApi } from '@/modules/documents';

import { mimeOf } from '@/modules/documents';

import { asDraft, changeOf, draftFrom, toLocal } from './draft';
import { mailFrom, mailTools, type MailsAnswer } from './mail';
import {
  AppProviderError,
  AppQuestionError,
  type AppEvent,
  type AppPart,
  type AppProviderId,
  type FolderEntry,
  type AppProvider,
  type AppQuestion,
  type EventChange,
  type AppReply,
  type MailApi,
  type MailSearch,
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
import { calendarTools, type AnswerTools, type ToolBase } from './tools';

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
/** RULE-153 (P): mails that one person may confirm in 24 hours. */
export const MAILS_PER_DAY = 20;
/** The database allows 20,000 bytes for a card, written with spaces. */
const MAX_CARD_BYTES = 18_000;
/** Room in the request for the descriptions of the calendar tools, and of the mail tools. */
const TOOL_OVERHEAD = 700;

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

/** What one answer may use of the connected apps. */
export interface AppTools extends AnswerTools {
  /** Room in the request for the descriptions of the tools. */
  overhead: number;
}

/** `AppAction` (API-265): a card. Times are local times of the person. */
export interface AppAction {
  id: string;
  messageId: string | null;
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
  mail: CardMail | null;
  /** What Google asks before it does this (DEF-055); the answer goes with the next Confirm. */
  question: Pick<AppQuestion, 'title' | 'message' | 'options'> | null;
}
export interface CardMail {
  to: CardRecipient[];
  cc: CardRecipient[];
  subject: string;
  text: string;
  /** The mail that is answered; null for a new mail. */
  answers: { from: string | null; subject: string; at: string } | null;
}
export interface CardRecipient {
  address: string;
  /** RULE-153: this person has not confirmed a mail to this address before. */
  isNew: boolean;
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

/** A calendar that new entries of My day can go to. */
export interface DayCalendar {
  id: string;
  provider: AppProviderId;
  address: string;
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

const isMail = (row: repo.ActionRow) => row.kind === 'mail' || row.kind === 'reply';
const mailOf = (row: repo.ActionRow): repo.MailPayload | null =>
  'mail' in row.payload ? (row.payload as repo.MailPayload) : null;
const eventOf = (row: repo.ActionRow): AppEvent | null =>
  row.before && !('mail' in row.before) ? row.before : null;

export interface EventsAnswer {
  events: { event: AppEvent; connection: repo.ConnectionRow }[];
  /** Addresses of calendars that could not be read (EC-305). */
  failed: string[];
  /** Addresses of calendars with more events in this time than one answer reads (DEF-049). */
  cut: string[];
}

/**
 * CR-035 (US-147..US-153; FR-166..FR-172; RULE-149..RULE-156; ADR-049): the person's own
 * calendars, files and mail at Microsoft and Google. Events and mails are read when they are needed and not stored. Nothing is
 * changed or sent without the person's Confirm on a card.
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
      const adapter = this.deps.providers[provider];
      return reason === 'not_open' || !adapter || (part === 'mail' && !adapter.mail)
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

  /** `open`: the platform, the plan and the team allow this part at one provider or more. */
  private async linked(
    accountId: string,
    part: AppPart,
    which: (row: repo.ConnectionRow) => boolean,
  ): Promise<{ rows: repo.ConnectionRow[]; open: boolean }> {
    const states = (await this.states()).filter((s) => s.part === part && s.reason === null);
    if (states.length === 0) return { rows: [], open: false };
    const rows = (await repo.connections(this.deps.db, accountId)).filter(
      (row) => row.parts.includes(part) && states.some((s) => s.provider === row.provider) && which(row),
    );
    return { rows, open: true };
  }

  /** Each calendar for itself: one that does not answer never hides the others. */
  async events(
    accountId: string,
    rows: repo.ConnectionRow[],
    from: Date,
    to: Date,
    keyOf: (row: repo.ConnectionRow) => Promise<string> = (row) =>
      row.state === 'active' ? this.token(accountId, row) : Promise.reject(new AppProviderError('reconnect')),
  ): Promise<EventsAnswer> {
    const answer: EventsAnswer = { events: [], failed: [], cut: [] };
    await Promise.all(
      rows.map(async (connection) => {
        try {
          const key = await keyOf(connection);
          const { events, more } = await this.provider(connection.provider).listEvents(key, from, to);
          if (more) answer.cut.push(connection.address);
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

  /** The connected calendars that the person can use now (RULE-190); `reconnect` ones are not among them. */
  async calendars(accountId: string): Promise<DayCalendar[]> {
    const { rows } = await this.linked(accountId, 'calendar', (r) => r.state === 'active');
    return rows.map(({ id, provider, address }) => ({ id, provider, address }));
  }

  /** One calendar with a fresh key, for the entries of My day that belong to it. */
  async openCalendar(
    accountId: string,
    connectionId: string,
  ): Promise<{ provider: AppProvider; key: string }> {
    const { rows } = await this.linked(accountId, 'calendar', (r) => r.id === connectionId);
    const [row] = rows;
    if (!row) throw new AppProviderError('unavailable');
    if (row.state !== 'active') throw new AppProviderError('reconnect');
    return { provider: this.provider(row.provider), key: await this.token(accountId, row) };
  }

  /**
   * RULE-189: the events of a period for My day, without those that belong to a task or reminder. Null when no calendar is
   * switched on for it. A calendar that takes too long counts as failed.
   */
  async period(
    accountId: string,
    from: Date,
    to: Date,
    /** For an answer of this agent: only the calendars that the person opened for it (RULE-151). */
    agentId?: string,
  ): Promise<EventsAnswer | null> {
    const { rows } = await this.linked(accountId, 'calendar', (r) =>
      agentId === undefined ? r.in_today : r.agent_ids.includes(agentId),
    );
    if (rows.length === 0) return null;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<EventsAnswer>((resolve) => {
      timer = setTimeout(
        () => resolve({ events: [], cut: [], failed: rows.map((r) => r.address) }),
        DAY_WAIT_MS,
      );
    });
    const answer = await Promise.race([this.events(accountId, rows, from, to), late]).finally(() =>
      clearTimeout(timer),
    );
    const linked = await repo.linkedEvents(this.deps.db, accountId);
    return {
      ...answer,
      events: answer.events.filter(
        ({ event, connection }) =>
          !linked.has(`${connection.id}:${event.id}`) && !linked.has(`${connection.id}:${event.seriesId}`),
      ),
    };
  }

  /**
   * RULE-190: the person wants to change or delete an event on the page My day. It becomes a card without a message, so that the same
   * checks, the question of Google and the single use apply (RULE-153); the person's Confirm on the page sends it.
   */
  async prepareEvent(
    accountId: string,
    input: { connectionId: string; eventId: string; action: 'change' | 'delete' },
    /** What an entry of My day has now, when Google wants the person's own answer for it. */
    change: EventChange = {},
  ): Promise<AppAction> {
    const { db, clock } = this.deps;
    try {
      const { provider, key } = await this.openCalendar(accountId, input.connectionId);
      const before = await provider.getEvent(key, input.eventId);
      if (!before.canChange) throw new AppError('CONFLICT');
      const now = clock.now();
      const id = await repo.insertAction(db, {
        accountId,
        messageId: null,
        connectionId: input.connectionId,
        kind: input.action === 'change' ? 'event_update' : 'event_cancel',
        payload: { event: { ...asDraft(before), ...change }, scope: 'one' },
        before,
        expiresAt: new Date(now.getTime() + CARD_TTL_MS),
        now,
      });
      return await this.getCard(accountId, id);
    } catch (error) {
      if (!(error instanceof AppProviderError)) throw error;
      if (error.failure === 'not_found') throw new AppError('NOT_FOUND');
      throw new AppError(error.failure === 'reconnect' ? 'APP_RECONNECT_NEEDED' : 'SERVICE_UNAVAILABLE');
    }
  }

  /** Every mailbox for itself, then all together, newest first. */
  private async mails(
    accountId: string,
    rows: repo.ConnectionRow[],
    query: MailSearch,
    max: number,
    keyOf: (row: repo.ConnectionRow) => Promise<string>,
  ): Promise<MailsAnswer> {
    const answer: MailsAnswer = { mails: [], more: false, failed: [] };
    await Promise.all(
      rows.map(async (connection) => {
        try {
          const found = await this.mailApi(connection.provider).search(await keyOf(connection), query, max);
          answer.mails.push(...found.mails.map((mail) => ({ mail, connection })));
          answer.more ||= found.more;
        } catch (error) {
          if (!(error instanceof AppProviderError)) throw error;
          answer.failed.push(connection.address);
        }
      }),
    );
    answer.mails.sort((a, b) => b.mail.at.localeCompare(a.mail.at));
    if (answer.mails.length > max) answer.more = true;
    answer.mails.length = Math.min(answer.mails.length, max);
    return answer;
  }
  private mailApi(id: AppProviderId): MailApi {
    const { mail } = this.provider(id);
    if (!mail) throw new AppProviderError('unavailable');
    return mail;
  }

  /**
   * Retrieval hook: the tools of one answer, only for the agents that the person chose. `web`: the question was written in the web
   * app; mail stays closed for every other one (RULE-152).
   */
  async tools(context: {
    accountId: string;
    agentId: string;
    /** The answer that is being written; its cards belong to it. */
    messageId: string;
    web: boolean;
    lock: ToolBase['lock'];
    /** Characters of events and mails that still fit in this answer. */
    room: { left: number };
  }): Promise<AppTools | null> {
    const { db, clock } = this.deps;
    const { accountId, agentId, messageId, lock } = context;
    const chosen = (row: repo.ConnectionRow) => row.agent_ids.includes(agentId);
    const calendar = await this.linked(accountId, 'calendar', chosen);
    const mail = context.web ? await this.linked(accountId, 'mail', chosen) : { rows: [], open: false };
    if (!calendar.open && !mail.open) return null;
    await repo.clearOpen(db, accountId, messageId);
    const keys = new Map<string, Promise<string>>();
    const keyOf = async (row: repo.ConnectionRow): Promise<string> => {
      if (row.state !== 'active') throw new AppProviderError('reconnect');
      const key = keys.get(row.id) ?? this.token(accountId, row);
      keys.set(row.id, key);
      return key;
    };
    const base = {
      lock,
      room: Object.assign(context.room, { cards: 0 }),
      now: clock.now(),
      zone: await repo.timeZone(db),
      prepare: async (card: repo.NewCard) => {
        const now = clock.now();
        const expiresAt = new Date(now.getTime() + CARD_TTL_MS);
        await repo.insertAction(db, { accountId, messageId, ...card, now, expiresAt });
      },
    };
    const parts: AnswerTools[] = [];
    if (calendar.open)
      parts.push(
        calendarTools({
          ...base,
          rows: calendar.rows,
          read: (from, to) => this.events(accountId, calendar.rows, from, to, keyOf),
        }),
      );
    if (mail.open)
      parts.push(
        mailTools({
          ...base,
          rows: mail.rows,
          search: (query, max) => this.mails(accountId, mail.rows, query, max, keyOf),
          read: async (row, id) => this.mailApi(row.provider).read(await keyOf(row), id),
        }),
      );
    return {
      tools: Object.assign({}, ...parts.map((p) => p.tools)) as AppTools['tools'],
      block: parts.map((p) => p.block).join('\n'),
      sources: (answer) => parts.flatMap((p) => p.sources?.(answer) ?? []),
      overhead: TOOL_OVERHEAD * parts.filter((p) => Object.keys(p.tools).length > 0).length,
    };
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

  private card(accountId: string, row: repo.ActionRow, zone: string, known: Set<string>): AppAction {
    const now = this.deps.clock.now().getTime();
    const event = 'event' in row.payload ? row.payload : null;
    const mail = mailOf(row);
    const before = row.before && 'mail' in row.before ? row.before.mail : null;
    const old = row.before && !('mail' in row.before) ? row.before : null;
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
    const recipient = (address: string): CardRecipient => ({
      address,
      isNew: row.state === 'open' && !this.hashes(accountId, address).some((h) => known.has(h)),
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
      scope: event?.scope ?? 'one',
      repeats: Boolean(old?.seriesId),
      gone: event?.gone ?? mail?.gone ?? false,
      event: event ? show(event.event) : null,
      before: old ? show({ ...asDraft(old) }) : null,
      question:
        event?.ask && state === 'open'
          ? { title: event.ask.title, message: event.ask.message, options: event.ask.options }
          : null,
      mail: mail
        ? {
            to: mail.mail.to.map(recipient),
            cc: mail.mail.cc.map(recipient),
            subject: mail.mail.subject,
            text: mail.mail.text,
            answers: before && {
              from:
                before.from &&
                (before.from.name ? `${before.from.name} <${before.from.email}>` : before.from.email),
              subject: before.subject,
              at: toLocal(before.at, zone),
            },
          }
        : null,
    };
  }

  async cards(accountId: string, threadId: string): Promise<{ items: AppAction[] }> {
    const { db } = this.deps;
    const rows = await repo.threadActions(db, accountId, threadId);
    return { items: await this.show(accountId, rows) };
  }
  private async show(accountId: string, rows: repo.ActionRow[]): Promise<AppAction[]> {
    const { db } = this.deps;
    if (rows.length === 0) return [];
    const zone = await repo.timeZone(db);
    const open = rows.filter((row) => row.state === 'open');
    const addresses = open.flatMap(({ payload }) =>
      'mail' in payload ? [...payload.mail.to, ...payload.mail.cc] : [],
    );
    const hashes = [...new Set(addresses)].flatMap((address) => this.hashes(accountId, address));
    const known = await repo.knownRecipients(db, accountId, hashes);
    return rows.map((row) => this.card(accountId, row, zone, known));
  }
  /** ADR-049 §3.4: no address is stored, only a hash that nobody can make without our key. */
  private hashes(accountId: string, address: string): string[] {
    return keyedHashes(this.deps.keyring, 'mail_recipient', `${accountId}:${address}`);
  }

  private async find(accountId: string, id: string): Promise<repo.ActionRow> {
    const row = await repo.action(this.deps.db, accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    return row;
  }
  async getCard(accountId: string, id: string): Promise<AppAction> {
    const [card] = await this.show(accountId, [await this.find(accountId, id)]);
    if (!card) throw new AppError('NOT_FOUND');
    return card;
  }

  /** The person corrects the card before Confirm. A cancellation has only "this one or all". */
  async editCard(accountId: string, id: string, patch: AppActionPatch): Promise<AppAction> {
    const { db, clock } = this.deps;
    const row = await this.find(accountId, id);
    if (row.version !== patch.version) throw new AppError('CONFLICT');
    const mail = mailOf(row);
    if (mail) return this.editMail(accountId, row, mail, patch);
    if (!('event' in row.payload)) throw new AppError('CONFLICT');
    const { payload } = row;
    const { version, scope = payload.scope, to, cc, subject, text, ...input } = patch;
    if (to ?? cc ?? subject ?? text) throw new AppError('VALIDATION_FAILED');
    if (scope === 'all' && !eventOf(row)?.seriesId) throw new AppError('VALIDATION_FAILED');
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

  /** The subject of a reply is the one of the mail that it answers. */
  private async editMail(
    accountId: string,
    row: repo.ActionRow,
    payload: repo.MailPayload,
    patch: AppActionPatch,
  ): Promise<AppAction> {
    const { version, to, cc, subject, text, ...others } = patch;
    if (Object.keys(others).length > 0 || (row.kind === 'reply' && subject !== undefined))
      throw new AppError('VALIDATION_FAILED');
    const mail = mailFrom({ to, cc, subject, text }, payload.mail);
    if (typeof mail === 'string')
      throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: mail, message: 'Not valid.' }] });
    const { db, clock } = this.deps;
    if (!(await repo.changeAction(db, accountId, row.id, version, { mail }, clock.now())))
      throw new AppError('CONFLICT');
    return this.getCard(accountId, row.id);
  }

  /** EC-303: a new time counts for one occurrence only; the days of the others would move with it. */
  private assertScope(row: repo.ActionRow, event: repo.EventPayload['event'], scope: 'one' | 'all'): void {
    const before = eventOf(row);
    if (row.kind !== 'event_update' || scope !== 'all' || !before) return;
    if (changeOf(asDraft(before), event).start !== undefined)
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
  async confirm(
    user: SessionUser,
    id: string,
    version: number,
    meta: RequestMeta,
    { answer, locale }: { answer?: string; locale: Locale },
  ): Promise<AppAction> {
    const { db } = this.deps;
    const { accountId } = user;
    const row = await this.find(accountId, id);
    const question = 'event' in row.payload ? row.payload.ask : undefined;
    if (answer !== undefined && row.state === 'open' && row.version === version) {
      if (!question?.options.some((o) => o.id === answer)) throw new AppError('VALIDATION_FAILED');
      // "Don't allow" ends the card here; Google never gets the second call.
      if (answer.startsWith('DENY')) return this.discard(accountId, id);
    }
    const reply: AppReply = {
      locale,
      ...(question && answer !== undefined ? { answered: { question, option: answer } } : {}),
    };
    // EC-300: the plan, the switches and the connection are checked again.
    const connection = await repo.connection(db, accountId, row.connection_id);
    const part = isMail(row) ? 'mail' : 'calendar';
    if (!connection?.parts.includes(part) || !(await this.usable(row.provider, part)))
      throw new AppError('APP_LINK_UNAVAILABLE', { rule: 'RULE-154' });
    if (connection.state !== 'active') throw new AppError('APP_RECONNECT_NEEDED');
    if (!(await this.claim(accountId, row, version))) {
      const now = await this.find(accountId, id);
      if (now.state === 'open' && now.version !== version) throw new AppError('CONFLICT');
      return this.getCard(accountId, id);
    }
    // SEC-104: what is sent is what the row holds, read again after the claim.
    const claimed = await this.find(accountId, id);
    try {
      const done = await this.send(accountId, claimed, connection, reply);
      const event = part === 'mail' ? 'app_mail_sent' : 'app_event_changed';
      if (done) await this.deps.activity(accountId, event, meta, { provider: row.provider });
    } catch (caught) {
      let error: unknown = caught;
      if (error instanceof AppQuestionError) {
        const size = Buffer.byteLength(JSON.stringify({ ...claimed.payload, ask: error.question }));
        if (size <= MAX_CARD_BYTES) {
          await repo.askAction(db, accountId, id, error.question);
          return this.getCard(accountId, id);
        }
        error = new AppProviderError('refused', true, 'CONSENT');
      }
      if (!(error instanceof AppProviderError)) {
        await repo.endAction(db, accountId, id, 'sending', 'unclear');
        throw error;
      }
      // DEF-053: the Logs page shows why; the person sees only that it was refused.
      if (!error.certain || error.failure === 'refused')
        await recordError({
          action: `app:${row.provider}.${row.kind}`,
          code: error.certain ? `APP_REFUSED_${error.reason ?? 'OTHER'}` : 'APP_UNCLEAR',
          httpStatus: null,
          reference: errorReference(id),
        });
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

  /** EC-297: only one press gets the card. RULE-153: a mail also needs room in the limit of the day. */
  private async claim(accountId: string, row: repo.ActionRow, version: number): Promise<boolean> {
    const { db, clock } = this.deps;
    const now = clock.now();
    if (!isMail(row)) return repo.claimAction(db, accountId, row.id, version, now);
    return db.transaction(async (tx) => {
      const sent = await repo.confirmedMails(tx, accountId, new Date(now.getTime() - 86_400_000));
      const mine = await repo.claimAction(tx, accountId, row.id, version, now);
      // Thrown after the claim, so a second press on a mail that was sent shows the result; the transaction takes the claim back.
      if (mine && sent >= MAILS_PER_DAY) throw new AppError('MAIL_LIMIT_REACHED');
      return mine;
    });
  }

  private async sendMail(
    accountId: string,
    row: repo.ActionRow,
    payload: repo.MailPayload,
    connection: repo.ConnectionRow,
  ): Promise<void> {
    const { db, keyring, clock } = this.deps;
    const { mail } = payload;
    const replyTo = row.before && 'mail' in row.before ? row.before.mail.id : null;
    if (row.kind === 'reply' && !replyTo) throw new AppProviderError('refused');
    const key = await this.token(accountId, connection);
    await this.mailApi(row.provider).send(key, mail, replyTo);
    await repo.endAction(db, accountId, row.id, 'sending', 'done');
    const hashes = [...mail.to, ...mail.cc].map((a) =>
      keyedHash(keyring, 'mail_recipient', `${accountId}:${a}`),
    );
    await repo.rememberRecipients(db, accountId, hashes, clock.now());
  }

  /** False: the event was changed elsewhere and nothing was sent (EC-299). */
  private async send(
    accountId: string,
    row: repo.ActionRow,
    connection: repo.ConnectionRow,
    reply: AppReply,
  ): Promise<boolean> {
    const { db } = this.deps;
    const mail = mailOf(row);
    if (mail) {
      await this.sendMail(accountId, row, mail, connection);
      return true;
    }
    const provider = this.provider(row.provider);
    const { event, scope } = row.payload as repo.EventPayload;
    const key = await this.token(accountId, connection);
    if (row.kind === 'event_create') {
      await provider.createEvent(key, event, row.id, reply);
    } else {
      const before = eventOf(row);
      if (!before) throw new AppProviderError('refused');
      const current = await provider.getEvent(key, before.id);
      if (current.version !== before.version) {
        await repo.endAction(db, accountId, row.id, 'sending', 'changed', { before: current });
        return false;
      }
      const target =
        scope === 'all' && current.seriesId ? await provider.getEvent(key, current.seriesId) : current;
      if (row.kind === 'event_cancel') await provider.cancelEvent(key, target, reply);
      else await provider.updateEvent(key, target, changeOf(asDraft(before), event), reply);
    }
    await repo.endAction(db, accountId, row.id, 'sending', 'done');
    return true;
  }
}
