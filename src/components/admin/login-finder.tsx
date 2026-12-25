'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT_INLINE, LINK } from '../ui/field';
import { ReasonDialog, type StaffStep } from './reason-dialog';
import { useSingleRun } from './use-single-run';

/** `LoginSummary` (API-178, API-179). */
interface Login {
  userId: string;
  email: string;
  state: 'active' | 'deactivated' | 'deleting';
  authenticatorAppEnabled: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  accounts: {
    accountId: string;
    role: 'owner' | 'admin' | 'member';
    type: 'individual' | 'organization';
    name: string | null;
  }[];
}

/**
 * CR-020 C3 (US-116; API-178, API-179; RULE-116, RULE-123, EC-211): one customer login by its exact address: its state and
 * accounts, never content. Deactivating stops only the person; the accounts and their data stay.
 */
export function LoginFinder({ mayOpenAccounts }: { mayOpenAccounts: boolean }) {
  const t = useTranslations('admin.logins');
  const locale = useLocale() as Locale;
  const [found, setFound] = useState<Login | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [step, setStep] = useState<StaffStep | null>(null);
  const [busy, run] = useSingleRun();

  async function find(address: string): Promise<Login | null | undefined> {
    const res = await api<{ items: Login[] }>(
      locale,
      `/admin/logins?${new URLSearchParams({ email: address })}`,
    );
    if (res.ok) return res.data.items[0] ?? null;
    setMessage({ kind: 'error', text: res.problem.title });
    return undefined;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = String(new FormData(event.currentTarget).get('person') ?? '').trim();
    void run(async () => {
      setMessage(null);
      setFound(null);
      const login = await find(address);
      if (login) setFound(login);
      else if (login === null) setMessage({ kind: 'info', text: t('nobody') });
    });
  }

  function change(login: Login) {
    const state = login.state === 'active' ? 'deactivated' : 'active';
    setMessage(null);
    setStep({
      title: t(`${state}_title`, { person: login.email }),
      help: t(`${state}_help`),
      confirm: t(state),
      danger: state === 'deactivated',
      request: (reason) => ({
        path: `/admin/logins/${login.userId}/state`,
        method: 'POST',
        body: { state, reason },
      }),
      onDone: () => {
        setFound({ ...login, state });
        setMessage({ kind: 'success', text: t(`${state}_done`) });
      },
    });
  }

  const when = (iso: string) => <bdi>{formatDateTime(new Date(iso), locale, DEFAULT_TIME_ZONE)}</bdi>;
  return (
    <>
      <form
        {...nonCredentialFormProps}
        role="search"
        className="flex flex-wrap items-end gap-2"
        onSubmit={onSubmit}
      >
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium sm:max-w-sm">
          {t('address')}
          <input
            {...nonCredentialInputProps}
            type="text"
            inputMode="email"
            name="person"
            required
            minLength={3}
            maxLength={320}
            dir="ltr"
            spellCheck={false}
            className={INPUT_INLINE}
          />
        </label>
        <Button type="submit" loading={busy}>
          {t('find')}
        </Button>
      </form>
      <p className={HINT}>{t('exact')}</p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      {found ? (
        <section className={`mt-6 ${CARD} p-4 sm:p-5`} data-testid="login-found">
          <SectionTitle>
            <bdi className="break-all">{found.email}</bdi>
          </SectionTitle>
          <dl className="mt-3 grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-mute">{t('state')}</dt>
            <dd className="text-end font-medium" data-testid="login-state">
              {t(`state_${found.state}`)}
            </dd>
            <dt className="text-mute">{t('created')}</dt>
            <dd className="text-end font-medium">{when(found.createdAt)}</dd>
            <dt className="text-mute">{t('lastSignIn')}</dt>
            <dd className="text-end font-medium">
              {found.lastSignInAt ? when(found.lastSignInAt) : t('never')}
            </dd>
            <dt className="text-mute">{t('app')}</dt>
            <dd className="text-end font-medium">{t(found.authenticatorAppEnabled ? 'appOn' : 'appOff')}</dd>
          </dl>
          <h3 className="mt-4 text-sm font-semibold">{t('accounts')}</h3>
          {found.accounts.length === 0 ? <p className={HINT}>{t('noAccounts')}</p> : null}
          <ul className="mt-2 grid gap-1 text-sm">
            {found.accounts.map((a) => {
              const name = a.name ?? t('personalAccount');
              return (
                <li key={a.accountId}>
                  {mayOpenAccounts ? (
                    <Link href={`/admin/accounts/${a.accountId}`} prefetch={false} className={LINK}>
                      <bdi>{name}</bdi>
                    </Link>
                  ) : (
                    <bdi>{name}</bdi>
                  )}{' '}
                  <span className="text-mute">{t(`role_${a.role}`)}</span>
                </li>
              );
            })}
          </ul>
          {found.state === 'deleting' ? null : (
            <Button
              variant={found.state === 'active' ? 'danger' : 'primary'}
              className="mt-4"
              onClick={() => change(found)}
            >
              {t(found.state === 'active' ? 'deactivated' : 'active')}
            </Button>
          )}
        </section>
      ) : null}
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </>
  );
}
