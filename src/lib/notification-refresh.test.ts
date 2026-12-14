import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REFRESH_INTERVAL_MS, startNotificationRefresh, type VisibilitySource } from './notification-refresh';

function fakeDocument(state = 'visible') {
  const listeners = new Set<() => void>();
  const doc: VisibilitySource & { show(state: string): void } = {
    visibilityState: state,
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
    show(next) {
      doc.visibilityState = next;
      for (const listener of listeners) listener();
    },
  };
  return { doc, listeners };
}

describe('FR-113 NFR-023 EC-108 notification number refresh without live updates', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('TC-320 refreshes every 60 seconds while the tab is visible', () => {
    const refresh = vi.fn();
    const { doc } = fakeDocument();
    startNotificationRefresh({ refresh, doc });
    expect(REFRESH_INTERVAL_MS).toBe(60_000);
    vi.advanceTimersByTime(59_999);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('TC-320 refreshes when the tab becomes visible again, not when it is hidden; a hidden tab does not poll', () => {
    const refresh = vi.fn();
    const { doc } = fakeDocument();
    startNotificationRefresh({ refresh, doc });
    doc.show('hidden');
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(180_000);
    expect(refresh).not.toHaveBeenCalled();
    doc.show('visible');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('stops on cleanup', () => {
    const refresh = vi.fn();
    const { doc, listeners } = fakeDocument();
    const stop = startNotificationRefresh({ refresh, doc });
    stop();
    vi.advanceTimersByTime(300_000);
    doc.show('visible');
    expect(refresh).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });
});
