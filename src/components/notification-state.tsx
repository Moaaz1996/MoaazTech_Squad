'use client';

import { useLocale } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { Locale } from '@/lib/i18n/config';
import { startNotificationRefresh } from '@/lib/notification-refresh';
import { subscribeLive } from '@/lib/realtime-client';

import { api } from './api-client';

const REALTIME_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const REALTIME_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** API-094 returns at most 100 unread items; the menu shows "99+" above 99, so 100 is enough. */
const COUNT_LIMIT = 100;

interface NotificationState {
  /** Unread notifications (what the menu badge shows). */
  unread: number;
  /** Goes up when the list on screen may be stale (a live event arrived or the number changed on its own). */
  revision: number;
  /** After the owner's own change: show this number now; a refresh follows. */
  setUnread(count: number | ((current: number) => number)): void;
  /** Reads the number from the server (API-094) and updates it. */
  refresh(): Promise<void>;
}

const Ctx = createContext<NotificationState | null>(null);

/**
 * CR-016 (DEF-038, FR-113, NFR-023): the unread number lives here, shared by the menu and the notification
 * centre, instead of being read once when the layout is built. It changes at once after "Mark read" / "Mark all
 * read" (the centre calls `setUnread`), when `notification.created` arrives on `notifications:<account>:<user>`
 * (ADR-017), every 60 seconds and when the tab becomes visible (EC-108).
 */
export function NotificationProvider({
  initialUnread,
  accountId,
  userId,
  children,
}: {
  initialUnread: number;
  accountId: string;
  userId: string;
  children: ReactNode;
}) {
  const locale = useLocale() as Locale;
  const [unread, setUnreadState] = useState(initialUnread);
  const [revision, setRevision] = useState(0);
  const current = useRef(initialUnread);
  /** Counts the owner's own changes: a refresh that started before one is stale and is dropped. */
  const changes = useRef(0);

  const setUnread = useCallback((next: number | ((value: number) => number)) => {
    changes.current += 1;
    const value = Math.max(0, typeof next === 'function' ? next(current.current) : next);
    current.current = value;
    setUnreadState(value);
  }, []);

  const refresh = useCallback(async () => {
    const started = changes.current;
    const res = await api<{ items: unknown[] }>(locale, `/notifications?unread=true&limit=${COUNT_LIMIT}`);
    if (!res.ok || started !== changes.current) return; // no error is shown for a background refresh
    const count = res.data.items.length;
    if (count !== current.current) {
      current.current = count;
      setUnreadState(count);
      setRevision((r) => r + 1);
    }
  }, [locale]);

  // EC-108: refresh every 60 s and when the tab becomes visible, with or without live updates.
  useEffect(() => startNotificationRefresh({ refresh: () => void refresh(), doc: document }), [refresh]);

  // ADR-017: `notification.created` on `notifications:<account>:<user>` (NFR-023: within 5 s).
  useEffect(() => {
    if (!REALTIME_URL || !REALTIME_KEY) return;
    let subscription: { close(): Promise<void> } | null = null;
    let cancelled = false;
    void subscribeLive({
      url: REALTIME_URL,
      apikey: REALTIME_KEY,
      topic: `notifications:${accountId}:${userId}`,
      token: async () => {
        const res = await api<{ token: string }>(locale, '/realtime/token', { method: 'POST' });
        if (!res.ok) throw new Error(res.problem.code);
        return res.data.token;
      },
      onStatus: () => undefined, // the 60-second refresh above is the fallback; nothing to show
      onEvent: (event) => {
        if (cancelled || event !== 'notification.created') return;
        setRevision((r) => r + 1); // the list reloads even if the number happens to stay the same
        void refresh();
      },
    })
      .then((sub) => {
        if (cancelled) void sub.close();
        else subscription = sub;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      void subscription?.close();
    };
  }, [accountId, userId, locale, refresh]);

  const value = useMemo(
    () => ({ unread, revision, setUnread, refresh }),
    [unread, revision, setUnread, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNotificationState(): NotificationState {
  const value = useContext(Ctx);
  if (!value) throw new Error('useNotificationState needs NotificationProvider');
  return value;
}
