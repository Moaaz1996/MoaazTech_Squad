'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { lineDiff } from '@/lib/text-diff';

import { api } from './api-client';
import { FormMessage } from './form-message';

export interface VersionView {
  id: string;
  versionNo: number;
  text: string;
  createdAt: string;
  restoredFromVersion: number | null;
}

/** US-047 / FR-050: versions newest first, the differences with the current version, restore (API-031/033). */
export function VersionHistory({
  agentId,
  currentVersion,
  currentText,
  initial,
  initialCursor,
  formatted,
}: {
  agentId: string;
  currentVersion: number;
  currentText: string;
  initial: VersionView[];
  initialCursor: string | null;
  /** Creation times already formatted in the owner's zone (US-052), by version id. */
  formatted: Record<string, string>;
}) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [selected, setSelected] = useState<string | null>(
    initial.find((v) => v.versionNo !== currentVersion)?.id ?? initial[0]?.id ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const version = items.find((v) => v.id === selected) ?? null;

  async function loadMore() {
    if (!cursor) return;
    const res = await api<{ items: VersionView[]; nextCursor: string | null }>(
      locale,
      `/agents/${agentId}/instruction-versions?cursor=${encodeURIComponent(cursor)}`,
    );
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setItems((prev) => [...prev, ...res.data.items]);
    setCursor(res.data.nextCursor);
  }

  async function restore(v: VersionView) {
    setBusy(true);
    const res = await api<VersionView>(locale, `/agents/${agentId}/instruction-versions/${v.id}/restore`, {
      method: 'POST',
    });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setItems((prev) => [res.data, ...prev]);
    setSelected(res.data.id);
    setMessage({ kind: 'success', text: t('restored', { version: res.data.versionNo }) });
    router.refresh();
  }

  const diff = version ? lineDiff(currentText, version.text) : [];
  const isCurrent = (v: VersionView) => v.versionNo === currentVersion;

  return (
    <div className="mt-6 grid gap-6 md:grid-cols-[16rem_1fr]">
      <div>
        <ol className="flex flex-col gap-2" data-testid="version-list">
          {items.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => setSelected(v.id)}
                aria-current={v.id === selected ? 'true' : undefined}
                className={
                  v.id === selected
                    ? 'w-full rounded-md border border-brand-700 bg-blue-50 px-3 py-2 text-start'
                    : 'w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-start hover:bg-slate-50'
                }
              >
                <span className="font-medium">{t('versionLabel', { version: v.versionNo })}</span>
                {isCurrent(v) ? <span className="ms-2 text-xs text-green-900">({t('current')})</span> : null}
                <span className="block text-xs text-slate-600">
                  <bdi dir="ltr">{formatted[v.id] ?? v.createdAt}</bdi>
                  {v.restoredFromVersion ? ` · ${t('restoredFrom', { version: v.restoredFromVersion })}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ol>
        {cursor ? (
          <button
            type="button"
            onClick={() => void loadMore()}
            className="mt-3 text-sm text-brand-700 underline"
          >
            {t('loadMore')}
          </button>
        ) : null}
      </div>

      {version ? (
        <section aria-labelledby="version-title">
          <h2 id="version-title" className="text-xl font-semibold">
            {t('versionLabel', { version: version.versionNo })}
          </h2>
          {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
          <pre
            className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 text-sm"
            dir="auto"
            data-testid="version-text"
          >
            {version.text}
          </pre>
          <h3 className="mt-4 font-semibold">{t('compare')}</h3>
          {diff.every((l) => l.kind === 'same') ? (
            <p className="mt-1 text-sm text-slate-700">{t('noChanges')}</p>
          ) : (
            <ul
              className="mt-2 rounded-md border border-slate-200 bg-white p-3 text-sm"
              data-testid="version-diff"
            >
              {diff.map((line, i) => (
                <li
                  key={i}
                  dir="auto"
                  className={
                    line.kind === 'added'
                      ? 'bg-green-50 text-green-900'
                      : line.kind === 'removed'
                        ? 'bg-red-50 text-red-900 line-through'
                        : 'text-slate-700'
                  }
                >
                  {line.kind === 'added' ? (
                    <span className="sr-only">{t('added')}: </span>
                  ) : line.kind === 'removed' ? (
                    <span className="sr-only">{t('removed')}: </span>
                  ) : null}
                  {line.text || ' '}
                </li>
              ))}
            </ul>
          )}
          {version.versionNo !== currentVersion ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void restore(version)}
              className="mt-4 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
            >
              {t('restore')}
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
