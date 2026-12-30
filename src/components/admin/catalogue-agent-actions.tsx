'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL } from '../ui/field';
import { ReasonDialog, type StaffStep } from './reason-dialog';
import { useSingleRun } from './use-single-run';

/** The version on the page: publish it, or refuse it while it waits (API-212, API-213; platform owner only). */
export function CatalogueVersionActions({
  agentId,
  version,
  revision,
  waiting,
  again,
  languages,
}: {
  agentId: string;
  version: number;
  revision: number;
  waiting: boolean;
  /** An older version that was published before. */
  again: boolean;
  /** RULE-166: the check in Arabic and English is only a warning. */
  languages: 'passed' | 'failed' | 'unchecked';
}) {
  const t = useTranslations('admin.agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const path = `/admin/catalogue/agents/${agentId}/versions/${version}`;
  const finished = (text: string) => () => {
    setDone(text);
    router.push(`/${locale}/admin/agents/${agentId}`);
    router.refresh();
  };
  return (
    <div data-testid="version-actions">
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() =>
            setStep({
              title: t('publishTitle', { version }),
              help: `${languages === 'passed' ? '' : `${t(`publish_${languages}`)} `}${t('publishHelp')}`,
              confirm: t('publish'),
              reauth: true,
              request: (reason) => ({ path: `${path}/publish`, method: 'POST', body: { revision, reason } }),
              onDone: finished(t('publishedDone')),
            })
          }
        >
          {t(again ? 'publishAgain' : 'publish')}
        </Button>
        {waiting ? (
          <Button
            variant="danger"
            onClick={() =>
              setStep({
                title: t('rejectTitle', { version }),
                help: t('rejectHelp'),
                confirm: t('reject'),
                danger: true,
                request: (reason) => ({ path: `${path}/reject`, method: 'POST', body: { reason } }),
                onDone: finished(t('rejectedDone')),
              })
            }
          >
            {t('reject')}
          </Button>
        ) : null}
      </div>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </div>
  );
}

/** API-189, API-191: on or off for every customer, open to all or for chosen accounts, delete (platform owner only). */
export function CatalogueAgentActions({
  agent,
}: {
  agent: {
    id: string;
    name: string;
    enabled: boolean;
    published: boolean;
    visibility: 'all' | 'restricted';
  };
}) {
  const t = useTranslations('admin.agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { id, name, enabled, published, visibility } = agent;
  const path = `/admin/catalogue/agents/${id}`;
  const saved = () => {
    setDone(t('saved'));
    router.refresh();
  };
  const change = (key: string, body: object, danger = false): StaffStep => ({
    title: t(`${key}Title`, { name }),
    help: t(`${key}Help`),
    confirm: t(key),
    danger,
    request: (reason) => ({ path, method: 'PATCH', body: { ...body, reason } }),
    onDone: saved,
  });
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="catalogue-agent-actions">
      <SectionTitle>{t('availability')}</SectionTitle>
      <p className={HINT}>{t(!published ? 'availabilityUnpublished' : enabled ? 'nowOn' : 'nowOff')}</p>
      <p className={HINT}>{t(`visibility_${visibility}_help`)}</p>
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {enabled ? (
          <Button variant="secondary" onClick={() => setStep(change('turnOff', { enabled: false }, true))}>
            {t('turnOff')}
          </Button>
        ) : published ? (
          <Button onClick={() => setStep(change('turnOn', { enabled: true }))}>{t('turnOn')}</Button>
        ) : null}
        <Button
          variant="secondary"
          onClick={() =>
            setStep(
              visibility === 'all'
                ? change('restrict', { visibility: 'restricted' })
                : change('openToAll', { visibility: 'all' }),
            )
          }
        >
          {t(visibility === 'all' ? 'restrict' : 'openToAll')}
        </Button>
        <Button
          variant="danger"
          onClick={() =>
            setStep({
              title: t('deleteTitle', { name }),
              help: t('deleteHelp'),
              confirm: t('delete'),
              danger: true,
              request: (reason) => ({
                path: `${path}?${new URLSearchParams({ reason }).toString()}`,
                method: 'DELETE',
              }),
              onDone: () => router.push(`/${locale}/admin/agents`),
            })
          }
        >
          {t('delete')}
        </Button>
      </div>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}

interface AccountName {
  id: string;
  name: string | null;
}

/** API-192 (RULE-145): the accounts that may use a restricted agent, found by name or e-mail. */
export function CatalogueAgentAccounts({ agentId, accounts }: { agentId: string; accounts: AccountName[] }) {
  const t = useTranslations('admin.agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [list, setList] = useState(accounts);
  const [found, setFound] = useState<AccountName[] | null>(null);
  const [step, setStep] = useState<StaffStep | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    if (!q) return;
    void run(async () => {
      setMessage(null);
      const res = await api<{ items: { accountId: string; name: string | null; ownerEmail?: string }[] }>(
        locale,
        `/staff/accounts?${new URLSearchParams({ q, limit: '10' }).toString()}`,
      );
      if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
      setFound(res.data.items.map((a) => ({ id: a.accountId, name: a.name ?? a.ownerEmail ?? null })));
    });
  }

  const label = (account: AccountName) => <bdi className="break-all">{account.name ?? account.id}</bdi>;
  const others = found?.filter((a) => !list.some((x) => x.id === a.id));
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="catalogue-agent-accounts">
      <SectionTitle>{t('accountsTitle')}</SectionTitle>
      <p className={HINT}>{t('accountsHelp')}</p>
      {list.length === 0 ? <p className="mt-3 text-sm text-mute">{t('accountsEmpty')}</p> : null}
      <ul className="mt-3 divide-y divide-line">
        {list.map((account) => (
          <li key={account.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            {label(account)}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setList(list.filter((a) => a.id !== account.id))}
            >
              {t('remove')}
            </Button>
          </li>
        ))}
      </ul>
      <form {...nonCredentialFormProps} onSubmit={onSearch} className="mt-3">
        <label className={LABEL}>
          {t('accountsSearch')}
          <input
            {...nonCredentialInputProps}
            name="q"
            type="search"
            maxLength={120}
            dir="auto"
            className={`mt-1 ${INPUT}`}
          />
        </label>
        <Button type="submit" variant="secondary" size="sm" className="mt-2" loading={busy}>
          {t('search')}
        </Button>
      </form>
      {others?.length === 0 ? <p className="mt-2 text-sm text-mute">{t('accountsNone')}</p> : null}
      <ul className="mt-2 divide-y divide-line">
        {others?.map((account) => (
          <li key={account.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            {label(account)}
            <Button variant="ghost" size="xs" onClick={() => setList([...list, account])}>
              {t('add')}
            </Button>
          </li>
        ))}
      </ul>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <Button
        className="mt-4"
        onClick={() =>
          setStep({
            title: t('accountsSaveTitle'),
            help: t('accountsSaveHelp'),
            confirm: t('accountsSave'),
            request: (reason) => ({
              path: `/admin/catalogue/agents/${agentId}/accounts`,
              method: 'PUT',
              body: { accountIds: list.map((a) => a.id), reason },
            }),
            onDone: () => {
              setMessage({ kind: 'success', text: t('saved') });
              router.refresh();
            },
          })
        }
      >
        {t('accountsSave')}
      </Button>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
