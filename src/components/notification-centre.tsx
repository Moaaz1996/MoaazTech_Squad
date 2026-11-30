'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialInputProps } from './form-fields';

export interface NotificationView {
  id: string;
  type: 'reminder' | 'daily_report' | 'scheduled_report' | 'system_alert';
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  deliveries: { channel: string; status: string; attempts: number; lastErrorCode: string | null }[];
}

interface PageView {
  items: NotificationView[];
  nextCursor: string | null;
}

const FAILED = new Set(['failed', 'fallback_used']);

/**
 * US-039 notification centre (API-094..096, FR-041): newest first, unread marked, delivery failures shown per
 * channel (RULE-044, RULE-046), mark one or all read, unread filter, older pages. History is kept 90 days.
 */
export function NotificationCentre({ initial, timeZone }: { initial: PageView; timeZone: string }) {
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [unreadOnly, setUnreadOnly] = useState(false);
  // RULE-057 / US-052: Gregorian calendar, Western digits, the owner's time zone.
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (unread: boolean, after: string | null) => {
      const query = new URLSearchParams({ limit: '20' });
      if (unread) query.set('unread', 'true');
      if (after) query.set('cursor', after);
      const res = await api<PageView>(locale, `/notifications?${query.toString()}`);
      if (!res.ok) {
        setError(res.problem.title);
        return null;
      }
      return res.data;
    },
    [locale],
  );

  async function toggleUnread(next: boolean) {
    setUnreadOnly(next);
    const page = await load(next, null);
    if (page) {
      setItems(page.items);
      setCursor(page.nextCursor);
    }
  }

  async function more() {
    const page = await load(unreadOnly, cursor);
    if (page) {
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    }
  }

  async function read(id: string) {
    const res = await api(locale, `/notifications/${id}/read`, { method: 'POST' });
    if (!res.ok) return setError(res.problem.title);
    const now = new Date().toISOString();
    setItems((prev) =>
      unreadOnly
        ? prev.filter((n) => n.id !== id)
        : prev.map((n) => (n.id === id ? { ...n, readAt: now } : n)),
    );
  }

  async function readAll() {
    const res = await api(locale, '/notifications/read-all', { method: 'POST' });
    if (!res.ok) return setError(res.problem.title);
    const now = new Date().toISOString();
    setItems((prev) => (unreadOnly ? [] : prev.map((n) => ({ ...n, readAt: n.readAt ?? now }))));
  }

  return (
    <section aria-labelledby="centre-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="centre-title" className="text-2xl font-bold">
          {t('title')}
        </h1>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => void toggleUnread(e.target.checked)}
            />
            {t('unreadOnly')}
          </label>
          <button
            type="button"
            onClick={() => void readAll()}
            className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50"
          >
            {t('markAllRead')}
          </button>
        </div>
      </div>
      <p className="mt-2 text-sm text-slate-700">{t('historyNote')}</p>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {items.length === 0 ? (
        <p className="mt-6 text-slate-700">{t('empty')}</p>
      ) : (
        <ul className="mt-6 space-y-3" aria-label={t('listLabel')}>
          {items.map((n) => {
            const failures = n.deliveries.filter((d) => FAILED.has(d.status));
            const unread = n.readAt === null;
            return (
              <li
                key={n.id}
                data-testid="notification"
                className={`rounded-md border p-4 ${unread ? 'border-brand-600 bg-blue-50' : 'border-slate-200 bg-white'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-700">
                      {unread ? (
                        <span className="me-2 font-semibold text-brand-700">{t('unread')}</span>
                      ) : null}
                      {t(`type_${n.type}`)} · <bdi dir="ltr">{format.format(new Date(n.createdAt))}</bdi>
                    </p>
                    <p className="mt-1 font-semibold break-words">{n.title}</p>
                    {n.body ? <p className="mt-1 text-sm break-words text-slate-800">{n.body}</p> : null}
                    {n.link ? (
                      <Link href={n.link} className="mt-1 inline-block text-sm text-brand-700 underline">
                        {t('open')}
                      </Link>
                    ) : null}
                  </div>
                  {unread ? (
                    <button
                      type="button"
                      onClick={() => void read(n.id)}
                      className="shrink-0 rounded-md border border-slate-300 px-2 py-1 text-sm hover:bg-slate-50"
                      aria-label={`${t('markRead')}: ${n.title}`}
                    >
                      {t('markRead')}
                    </button>
                  ) : null}
                </div>
                {failures.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-sm text-red-800" data-testid="delivery-failures">
                    {failures.map((d) => (
                      <li key={d.channel}>
                        {t('deliveryFailed', { channel: t(`channel_${d.channel}`) })}{' '}
                        {d.lastErrorCode ? t(`error_${d.lastErrorCode}`) : null}
                        {d.status === 'fallback_used' ? ` ${t('fallbackUsed')}` : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {cursor ? (
        <button
          type="button"
          onClick={() => void more()}
          className="mt-4 rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          {t('more')}
        </button>
      ) : null}
    </section>
  );
}
