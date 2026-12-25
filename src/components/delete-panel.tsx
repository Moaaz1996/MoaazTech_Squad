'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { grantUsable, ReauthForm, type ReauthGrant } from './reauth-form';
import { Button, buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { INPUT, LABEL } from './ui/field';

type What = 'account' | 'organization' | 'login';
const EFFECTS: Record<What, readonly string[]> = {
  account: ['access', 'work', 'telegram', 'undo', 'end'],
  organization: ['members', 'access', 'work', 'telegram', 'undo', 'end'],
  login: ['teams', 'account', 'signIn', 'undo', 'end'],
};

/**
 * CR-020 C7 (US-115; API-144, API-165): delete the account or the login. First what happens, then the phrase (for an
 * organization its name), then the password and a code.
 */
export function DeletePanel({
  what,
  name,
  timeZone,
}: {
  what: What;
  /** The organization, for `organization`. */
  name?: string;
  timeZone: string;
}) {
  const t = useTranslations('deletion');
  const locale = useLocale() as Locale;
  const id = useId();
  const [step, setStep] = useState<'closed' | 'phrase' | 'reauth'>('closed');
  const [typed, setTyped] = useState('');
  const [grant, setGrant] = useState<ReauthGrant | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [until, setUntil] = useState<string | null>(null);
  const phrase = name ?? t(`${what}.phrase`);
  const organization = name ?? '';

  function close() {
    setStep('closed');
    setTyped('');
    setGrant(null);
    setError(null);
  }

  async function submit(token: ReauthGrant) {
    setBusy(true);
    setError(null);
    const res = await api<{ deleteAfter: string | null }>(
      locale,
      what === 'login' ? '/me/delete-login' : '/account/delete',
      { method: 'POST', body: { confirmationPhrase: typed }, headers: { 'X-Reauth-Token': token.token } },
    );
    setBusy(false);
    if (!res.ok) {
      setGrant(res.problem.code === 'REAUTH_REQUIRED' ? null : token);
      setStep('phrase');
      return setError(res.problem.title);
    }
    if (what !== 'login') return fullLoad(`/${locale}`); // the page with the last day and "Restore", or "Create an account"
    setUntil(res.data.deleteAfter);
  }

  function onPhrase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (grantUsable(grant)) void submit(grant);
    else setStep('reauth');
  }

  if (until) {
    const date = new Intl.DateTimeFormat(intlLocaleOf(locale), {
      dateStyle: 'long',
      timeStyle: 'short',
      hourCycle: 'h23',
      timeZone,
    }).format(new Date(until));
    return (
      <section className={`${CARD} mt-6 p-4 sm:p-5`} data-testid="login-deleted">
        <FormMessage kind="success">{t('login.done', { date })}</FormMessage>
        <Button className="mt-4" onClick={() => fullLoad(`/${locale}/sign-in`)}>
          {t('toSignIn')}
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`${CARD} mt-6 p-4 sm:p-5`}
      data-testid={what === 'login' ? 'delete-login' : 'delete-account'}
    >
      <SectionTitle id={`${id}-title`}>{t(`${what}.title`, { organization })}</SectionTitle>
      <p className="mt-2 text-sm text-mute">{t(`${what}.intro`, { organization })}</p>
      {step === 'closed' ? (
        <Button variant="danger" className="mt-4" onClick={() => setStep('phrase')}>
          {t(`${what}.open`)}
        </Button>
      ) : (
        <>
          <h3 className="mt-4 font-semibold">{t('whatHappens')}</h3>
          <ul className="mt-1 list-disc space-y-1 ps-5 text-sm">
            {EFFECTS[what].map((effect) => (
              <li key={effect}>{t(`${what}.effects.${effect}`)}</li>
            ))}
          </ul>
        </>
      )}
      {step === 'phrase' ? (
        <form {...nonCredentialFormProps} onSubmit={onPhrase} className="mt-4">
          <label className={LABEL} htmlFor={`${id}-phrase`}>
            {t('typePhrase', { phrase })}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${id}-phrase`}
            name="phrase"
            type="text"
            dir="auto"
            required
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className={`mt-1 max-w-sm ${INPUT}`}
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={busy || typed.trim() === ''}
              className={`disabled:opacity-60 ${buttonClasses('danger-solid')}`}
            >
              {t('continue')}
            </button>
            <Button variant="secondary" onClick={close}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : null}
      {step === 'reauth' ? (
        <ReauthForm
          testId="delete-reauth"
          labels={{
            title: t('reauthTitle'),
            help: t('reauthHelp'),
            password: t('password'),
            submit: t(`${what}.confirm`),
            cancel: t('cancel'),
          }}
          onGranted={(token) => {
            setGrant(token);
            return submit(token);
          }}
          onCancel={close}
        />
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </section>
  );
}
