/**
 * CR-016 (DEF-038, FR-113, NFR-023, EC-108): keeps the unread number current when no live event arrives. Calls
 * `refresh` every `intervalMs` (60 s, P) and whenever the tab becomes visible again. Framework-free so it is unit
 * tested with fake timers; returns the function that stops it.
 */
export const REFRESH_INTERVAL_MS = 60_000;

export interface VisibilitySource {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export function startNotificationRefresh(options: {
  refresh: () => void;
  intervalMs?: number;
  doc?: VisibilitySource;
}): () => void {
  const { refresh, intervalMs = REFRESH_INTERVAL_MS, doc } = options;
  // A tab in the background does not need to poll; it refreshes when it comes back (EC-108).
  const timer = setInterval(() => {
    if (!doc || doc.visibilityState === 'visible') refresh();
  }, intervalMs);
  const onVisible = () => {
    if (doc?.visibilityState === 'visible') refresh();
  };
  doc?.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    doc?.removeEventListener('visibilitychange', onVisible);
  };
}
