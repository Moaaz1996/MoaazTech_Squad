/**
 * ADR-049 §2: one interface for the calendars and files of Microsoft and Google. Nothing else of a connected account exists in our code:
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
}

export interface EventDraft {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  description: string | null;
  guests: string[];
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

/** `none`: it is certain that nothing was done. `unclear`: it may have been done (EC-298). */
export type AppFailure = 'reconnect' | 'unavailable' | 'not_found' | 'refused' | 'too_large';
export class AppProviderError extends Error {
  constructor(
    readonly failure: AppFailure,
    /** False when the request may have reached the provider without a clear answer. */
    readonly certain: boolean = true,
  ) {
    super(`APP_${failure.toUpperCase()}`);
    this.name = 'AppProviderError';
  }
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
  listEvents(token: string, from: Date, to: Date): Promise<AppEvent[]>;
  getEvent(token: string, id: string): Promise<AppEvent>;
  createEvent(token: string, event: EventDraft, onceKey: string): Promise<void>;
  updateEvent(token: string, before: AppEvent, change: EventChange): Promise<void>;
  cancelEvent(token: string, event: AppEvent): Promise<void>;
  /** Google: the address of its own window to choose files. Null: we show the folders ourselves. */
  windowUrl(args: { state: string; redirectUri: string; address: string }): string | null;
  /** One folder, the top one without an id. `more`: not everything fits. */
  listFolder(token: string, folderId: string | null): Promise<{ entries: FolderEntry[]; more: boolean }>;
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

/** Events read at once; more are left out and the agent is told. */
export const MAX_EVENTS = 200;
