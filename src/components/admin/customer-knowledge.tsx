'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import type { Paging } from '@/lib/page-numbers';
import type { Rows } from '@/lib/rows';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';

import { api } from '../api-client';
import { nonCredentialFormProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { Dialog } from '../ui/dialog';
import { HINT } from '../ui/field';
import { Pagination } from '../ui/pagination';
import { Table } from '../ui/table';
import { useRows } from '../ui/use-rows';
import { ReasonField, reasonOf } from './reason-dialog';
import { StaffReauthForm } from './staff-reauth-form';
import { useSingleRun } from './use-single-run';

interface Entry {
  kind: 'kb_item' | 'knowledge_file';
  id: string;
  title: string;
  scope: 'private' | 'members' | 'account';
  updatedAt: string;
}
interface Page {
  items: Entry[];
  paging: Paging | null;
}
const NOTHING: Page = { items: [], paging: null };
interface Grant {
  grantId: string;
  expiresAt: string;
}

/**
 * CR-020 C3 (US-123; API-174..API-177; RULE-130, ADR-028): only the platform owner sees this. A reason, then the password and app
 * code once more; the knowledge stays open for 15 minutes. Every list, item and file is in the audit log before it is shown.
 * Customers' texts are shown as plain text, and files are downloaded, never opened here.
 */
export function CustomerKnowledge({ accountId, rows: initialRows }: { accountId: string; rows: Rows }) {
  const t = useTranslations('admin.knowledge');
  const ui = useTranslations('ui');
  const locale = useLocale() as Locale;
  const [reason, setReason] = useState<string | null>(null);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [page, setPage] = useState(NOTHING);
  const [rows, setRows] = useRows('customer-knowledge', initialRows);
  const [item, setItem] = useState<{ title: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSingleRun();

  /** Null: refused; the time is probably over. */
  async function read<T>(path: string, of: Grant, more: Record<string, string> = {}): Promise<T | null> {
    const query = new URLSearchParams({ grantId: of.grantId, ...more });
    const res = await api<T>(locale, `/staff/knowledge/${path}?${query}`);
    if (res.ok) return res.data;
    setError(res.status === 403 ? t('over') : res.problem.title);
    return null;
  }

  async function load(of: Grant, number: number, limit: Rows) {
    const next = await read<Page>('items', of, { page: String(number), limit: String(limit) });
    if (next) setPage(next);
  }

  async function open(reauthToken: string): Promise<string | undefined> {
    const res = await api<Grant>(locale, '/admin/knowledge-access', {
      method: 'POST',
      headers: { 'X-Reauth-Token': reauthToken },
      body: { accountId, reason },
    });
    if (!res.ok) return res.problem.title;
    setGrant(res.data);
    await load(res.data, 1, rows);
    return undefined;
  }

  function onReason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReason(reasonOf(new FormData(event.currentTarget)));
  }

  function show(entry: Entry) {
    if (!grant) return;
    void run(async () => {
      setError(null);
      if (entry.kind === 'kb_item') {
        const text = await read<{ title: string; body: string }>(`items/${entry.id}`, grant);
        if (text) setItem(text);
        return;
      }
      const file = await read<{ downloadUrl: string }>(`documents/${entry.id}`, grant);
      if (file) window.location.assign(file.downloadUrl);
    });
  }

  function turn(number: number, limit = rows) {
    if (!grant) return;
    void run(async () => {
      setError(null);
      await load(grant, number, limit);
    });
  }

  function close() {
    setGrant(null);
    setReason(null);
    setPage(NOTHING);
    setError(null);
  }

  if (!grant)
    return (
      <section className={`max-w-lg ${CARD} p-4 sm:p-5`} data-testid="knowledge-start">
        <SectionTitle>{t(reason === null ? 'reasonTitle' : 'confirmTitle')}</SectionTitle>
        {reason === null ? (
          <form {...nonCredentialFormProps} className="mt-3" onSubmit={onReason}>
            <ReasonField />
            <Button type="submit" className="mt-4">
              {t('continue')}
            </Button>
          </form>
        ) : (
          <StaffReauthForm className="mt-3" onConfirmed={open} onCancel={close} />
        )}
      </section>
    );
  return (
    <div data-testid="knowledge-open">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="text-sm" role="status">
          {t.rich('until', {
            time: () => <bdi>{formatDateTime(new Date(grant.expiresAt), locale, DEFAULT_TIME_ZONE)}</bdi>,
          })}
        </p>
        <Button variant="secondary" size="sm" onClick={close}>
          {t('close')}
        </Button>
      </div>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <Table
        caption={t('title')}
        captionHidden
        testId="knowledge-list"
        rows={page.items}
        rowKey={(k) => k.id}
        rowHeader
        empty={t('empty')}
        columns={[
          {
            key: 'title',
            header: t('name'),
            cell: (k) => (
              <bdi dir="auto" className="break-words">
                {k.title}
              </bdi>
            ),
          },
          { key: 'kind', header: t('kind'), cell: (k) => t(`kind_${k.kind}`) },
          { key: 'scope', header: t('scope'), cell: (k) => t(`scope_${k.scope}`) },
          {
            key: 'updated',
            header: t('updated'),
            className: 'whitespace-nowrap',
            cell: (k) => <bdi>{formatDateTime(new Date(k.updatedAt), locale, DEFAULT_TIME_ZONE)}</bdi>,
          },
          {
            key: 'open',
            header: t('action'),
            cell: (k) => (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                aria-label={t(k.kind === 'kb_item' ? 'readOne' : 'downloadOne', { name: k.title })}
                onClick={() => show(k)}
              >
                {t(k.kind === 'kb_item' ? 'read' : 'download')}
              </Button>
            ),
          },
        ]}
      />
      <Pagination
        paging={page.paging}
        label={ui('pagesOf', { list: t('title') })}
        busy={busy}
        onPage={turn}
        rows={rows}
        onRows={(next, number) => {
          setRows(next);
          turn(number, next);
        }}
      />
      <Dialog
        open={item !== null}
        onClose={() => setItem(null)}
        title={item?.title ?? ''}
        testId="knowledge-item"
      >
        <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
          {item?.body}
        </p>
        <p className={HINT}>{t('readOnly')}</p>
      </Dialog>
    </div>
  );
}
