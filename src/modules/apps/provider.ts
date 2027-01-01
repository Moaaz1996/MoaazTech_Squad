/**
 * ADR-049 §2: one interface for the calendars, files and mail of Microsoft and Google. Nothing else of a connected account exists in our code:
 * no list of people, no deletion of mails or files, no sharing.
 */
export const PROVIDERS = ['microsoft', 'google'] as const;
export type AppProviderId = (typeof PROVIDERS)[number];
export const PARTS = ['files', 'calendar', 'mail'] as const;
export type AppPart = (typeof PARTS)[number];

export interface AppGuest {
  email: string;
  name: string | null;
}

export interface AppEvent {
  id: string;
  title: string;
  /** UTC instants; for an all-day event the dates `YYYY-MM-DD`, the last one not included. */
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  description: string | null;
  guests: AppGuest[];
  /** The person may change it: their own event, or one that they organise. */
  canChange: boolean;
  /** Free or declined: it does not take time. */
  free: boolean;
  /** The id of the whole series for one occurrence of a repeated event. */
  seriesId: string | null;
  /** The provider's mark; another value means that somebody changed the event (EC-299). */
  version: string;
  /** When it was changed last, if the provider says so (EC-387). UTC instant. */
  changedAt?: string | null;
}

export interface EventDraft {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  description: string | null;
  guests: string[];
  /** RULE-190: shown as free and without an alarm of its own; only for a new event. */
  quiet?: boolean;
}
/** Only what changes; `guests` is the whole new list, with the old one to compare. */
export type EventChange = Partial<EventDraft>;

/** One entry of a folder (RULE-150: names are shown and never kept). */
export interface FolderEntry {
  id: string;
  name: string;
  folder: boolean;
  size: number | null;
}
export interface PickedFile {
  /** With the ending that fits its type; Google's own formats become Office files. */
  name: string;
  bytes: Uint8Array;
}

/** One mail of a list (RULE-152: read when it is asked for, never stored). */
export interface MailHead {
  id: string;
  subject: string;
  from: AppGuest | null;
  to: AppGuest[];
  cc: AppGuest[];
  /** UTC instant. */
  at: string;
  unread: boolean;
  hasAttachments: boolean;
  /** The first words of the text. */
  preview: string;
  /** The mail in the person's own mailbox. */
  link: string | null;
}
export interface MailText extends MailHead {
  text: string;
  /** Who gets a reply: the sender, or the address that the sender asked for. */
  replyTo: AppGuest[];
  /** Names only; attachments are not opened. */
  attachments: string[];
}
export interface MailSearch {
  /** Words from the mail or its subject. */
  text?: string;
  /** A name or an address of the sender. */
  from?: string;
  after?: Date;
  before?: Date;
  unread?: boolean;
  folder: 'inbox' | 'sent' | 'all';
}
export interface MailDraft {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
}
/** RULE-152, RULE-153: search, read, send. Nothing here marks, moves or deletes a mail. */
export interface MailApi {
  /** Newest first. `more`: there may be other mails that fit. */
  search(token: string, query: MailSearch, max: number): Promise<{ mails: MailHead[]; more: boolean }>;
  read(token: string, id: string): Promise<MailText>;
  /** `replyTo`: the id of the mail that is answered; the subject is then the provider's. */
  send(token: string, mail: MailDraft, replyTo: string | null): Promise<void>;
}

/** `none`: it is certain that nothing was done. `unclear`: it may have been done (EC-298). */
export type AppFailure = 'reconnect' | 'unavailable' | 'not_found' | 'refused' | 'too_large';
export type AppRefusal = 'CONSENT' | 'LIMIT' | 'FORBIDDEN' | 'INVALID' | 'OTHER';
/** DEF-053: what a refusal means, from its status and text. */
export function refusalOf(status: number, text: string): AppRefusal {
  if (/elicitation|user confirmation|ClientCapability/iu.test(text)) return 'CONSENT';
  if (/usage ?limit|quota|rate ?limit|too many|throttl/iu.test(text)) return 'LIMIT';
  if (
    status === 403 ||
    /forbidden|permission|access ?denied|not (allowed|authorized)|insufficient/iu.test(text)
  )
    return 'FORBIDDEN';
  if (status === 400 || /invalid|bad request|malformed|required|parse/iu.test(text)) return 'INVALID';
  return 'OTHER';
}
export class AppProviderError extends Error {
  constructor(
    readonly failure: AppFailure,
    /** False when the request may have reached the provider without a clear answer. */
    readonly certain: boolean = true,
    /** Why it was refused, as one of our own codes; the text of the provider can repeat the event or an address. */
    readonly reason: AppRefusal | null = null,
  ) {
    super(`APP_${failure.toUpperCase()}`);
    this.name = 'AppProviderError';
  }
}

/**
 * DEF-055: Google asks the person itself before some changes (a cancellation, a guest from outside). Nothing has happened yet; the
 * same call with the person's answer goes on. We show the question and never answer it ourselves.
 */
export interface AppQuestion {
  title: string;
  message: string;
  options: { id: string; label: string }[];
  /** For the second call: the names in Google's form, its own mark, and earlier answers. */
  key: string;
  field: string;
  state: string | null;
  answers: Record<string, unknown>;
}
export class AppQuestionError extends Error {
  constructor(readonly question: AppQuestion) {
    super('APP_QUESTION');
    this.name = 'AppQuestionError';
  }
}
/** The person who confirms: the language for a question, and the answer to the last one. */
export interface AppReply {
  locale: string;
  answered?: { question: AppQuestion; option: string };
}

export interface Tokens {
  accessToken: string;
  /** Microsoft gives a new one each time; Google only at the first agreement. */
  refreshToken: string | null;
  scopes: string[];
  /** Only at the first exchange. */
  person: { id: string; address: string } | null;
}

export interface AppProvider {
  readonly id: AppProviderId;
  /** The scopes for a part; the test of the fixed list compares them (TC-570). */
  authUrl(args: {
    parts: AppPart[];
    state: string;
    challenge: string;
    redirectUri: string;
    address?: string;
  }): string;
  exchange(args: { code: string; verifier: string; redirectUri: string }): Promise<Tokens>;
  refresh(refreshToken: string): Promise<Tokens>;
  /** The parts that the person allowed (EC-291). */
  granted(scopes: string[], asked: AppPart[]): AppPart[];
  /** Withdraws the access where the provider offers it; never throws. */
  revoke(refreshToken: string): Promise<void>;
  /** `more`: the calendar has more events in this time than were read (DEF-049). */
  listEvents(token: string, from: Date, to: Date): Promise<{ events: AppEvent[]; more: boolean }>;
  getEvent(token: string, id: string): Promise<AppEvent>;
  /** The event as the provider has it now; null when its answer cannot be read, although it was done. */
  createEvent(token: string, event: EventDraft, onceKey: string, reply: AppReply): Promise<AppEvent | null>;
  updateEvent(
    token: string,
    before: AppEvent,
    change: EventChange,
    reply: AppReply,
  ): Promise<AppEvent | null>;
  cancelEvent(token: string, event: AppEvent, reply: AppReply): Promise<void>;
  /** Google: the address of its own window to choose files. Null: we show the folders ourselves. */
  windowUrl(args: { state: string; redirectUri: string; address: string }): string | null;
  /** One folder, the top one without an id. `more`: not everything fits. */
  listFolder(token: string, folderId: string | null): Promise<{ entries: FolderEntry[]; more: boolean }>;
  /** Missing: mail is not built for this provider. */
  readonly mail?: MailApi;
  /** The newest version of one file that the person chose. */
  downloadFile(token: string, id: string, maxBytes: number): Promise<PickedFile>;
}

export interface ProviderConfig {
  clientId: string;
  clientSecret: string;
  fetch: typeof fetch;
  timeoutMs?: number;
  /** Test-only origin replacing the addresses of the provider (e2e fake). */
  upstreamOrigin?: string;
}

/** RULE-152 (P): mails that one answer may look at. */
export const MAX_MAILS = 20;
/** Events read at once; more are left out and the agent is told. */
export const MAX_EVENTS = 200;

export function isoOrNull(value: string | null | undefined): string | null {
  const at = Date.parse(value ?? '');
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}
