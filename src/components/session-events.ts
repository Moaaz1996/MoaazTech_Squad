import { LAST_ACTIVITY_KEY } from '@/lib/session-activity';

/** CR-020 C2: what the API helper tells the signed-in shell (`session-guard.tsx`). */
export const ACCOUNT_SWITCHED_EVENT = 'msq:account-switched';
export const SESSION_ENDED_EVENT = 'msq:session-ended';
/** CR-020 C2b (EC-185, TC-399): the person was removed from the open account, or it cannot be opened any more. */
export const MEMBERSHIP_ENDED_EVENT = 'msq:membership-ended';

/** The name of the account this tab shows, so that the page after losing it can say which one it was. */
const ACCOUNT_NAME_KEY = 'msq_open_account_name';

export function rememberAccountName(name: string | null): void {
  try {
    if (name) window.sessionStorage.setItem(ACCOUNT_NAME_KEY, name);
    else window.sessionStorage.removeItem(ACCOUNT_NAME_KEY);
  } catch {
    // storage blocked: the page says it without the name
  }
}

export function rememberedAccountName(): string | null {
  try {
    return window.sessionStorage.getItem(ACCOUNT_NAME_KEY);
  } catch {
    return null;
  }
}

/** The account the signed-in page of this browser shows; another tab notices when it changes (EC-184). */
const OPEN_ACCOUNT_KEY = 'msq_open_account';

/** This tab shows `accountId`; `onOther` is called when another tab opens a different account, or goes back to this one. */
export function watchOpenAccount(accountId: string, onOther: (other: boolean) => void): () => void {
  try {
    window.localStorage.setItem(OPEN_ACCOUNT_KEY, accountId);
  } catch {
    // storage blocked: the server's 409 ACCOUNT_SWITCHED still stops this page
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === OPEN_ACCOUNT_KEY && event.newValue) onOther(event.newValue !== accountId);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** The page's clock when storage is blocked: this tab only. */
let memory = 0;

/** The server just accepted a request that counts as activity (ADR-038 §2); every tab of this browser sees it. */
export function noteActivity(at = Date.now()): void {
  memory = at;
  try {
    window.localStorage.setItem(LAST_ACTIVITY_KEY, String(at));
  } catch {
    // storage blocked
  }
}

export function lastActivity(): number {
  try {
    const stored = Number(window.localStorage.getItem(LAST_ACTIVITY_KEY));
    return Math.max(memory, Number.isFinite(stored) ? Math.min(stored, Date.now()) : 0);
  } catch {
    return memory;
  }
}
