'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { reauthBody } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { useSecondFactorEnabled } from './second-factor-state';
import { grantUsable, ReauthForm, type ReauthGrant } from './reauth-form';
import { nonCredentialInputProps } from './form-fields';
import { SECTION_TITLE } from './ui/card';
import { useFormMessage } from './ui/toast';

/** API ChannelLink. */
export interface ChannelLinkView {
  id: string;
  channel: 'telegram';
  displayName: string | null;
  status: 'active' | 'unlinked';
  linkedAt: string;
}

const field = 'mt-1 block w-full max-w-xs rounded-control border border-line px-3 py-2';
const primaryButton =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:opacity-60';
const secondaryButton =
  'rounded-control press border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-accent';

/**
 * Telegram on the settings page (US-041, US-043; RULE-042, RULE-043): link with a one-time code (10 minutes,
 * single use; the code needs a re-authentication first, CR-007 D-2) and see the link confirmed here once the bot
 * has it; unlink after re-authentication; the expert
 * access switch (off by default) with a short terms notice the owner confirms before switching it on.
 */
export function TelegramSettings({
  initialLinks,
  expertAccess,
  configured,
}: {
  initialLinks: ChannelLinkView[];
  expertAccess: boolean;
  configured: boolean;
}) {
  const t = useTranslations('telegram');
  const secondFactor = useSecondFactorEnabled(); // CR-016: no code field while the second factor is off
  const tsf = useTranslations('secondFactor');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [links, setLinks] = useState(initialLinks);
  const [code, setCode] = useState<{ code: string; deepLink: string; expiresAt: string } | null>(null);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [busy, setBusy] = useState(false);
  const [reauthAttempt, setReauthAttempt] = useState(0);
  const [reauth, setReauth] = useState<ChannelLinkView | null>(null);
  const [linkReauth, setLinkReauth] = useState(false);
  const [grant, setGrant] = useState<ReauthGrant | null>(null);
  const [experts, setExperts] = useState(expertAccess);
  const [termsRead, setTermsRead] = useState(false);
  const link = links[0];

  // While a code is shown, check every 3 s whether the bot has linked the chat ("both sides confirm").
  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => {
      void api<ChannelLinkView[]>(locale, '/channels').then((res) => {
        if (res.ok && res.data.length > 0) {
          setLinks(res.data);
          setCode(null);
          setMessage({ kind: 'success', text: t('linked') });
          router.refresh(); // Telegram becomes selectable in the notification preferences
        }
      });
      if (new Date(code.expiresAt).getTime() <= Date.now()) {
        setCode(null);
        setMessage({ kind: 'error', text: t('codeExpired') });
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [code, locale, router, t, setMessage]);

  /** API-098 with a re-authentication (CR-007 D-2): asks for password and code unless a recent one is usable. */
  async function createCode(withGrant: ReauthGrant | null = grant) {
    setMessage(null);
    if (!grantUsable(withGrant)) {
      setGrant(null);
      return setLinkReauth(true);
    }
    setBusy(true);
    const res = await api<{ code: string; deepLink: string; expiresAt: string }>(
      locale,
      '/channels/telegram/link-codes',
      { method: 'POST', headers: { 'X-Reauth-Token': withGrant.token } },
    );
    setBusy(false);
    if (res.ok) {
      setLinkReauth(false);
      return setCode(res.data);
    }
    if (res.problem.code === 'REAUTH_REQUIRED') {
      setGrant(null);
      setLinkReauth(true);
    }
    setMessage({ kind: 'error', text: res.problem.title });
  }

  async function unlink(e: FormEvent<HTMLFormElement>, target: ChannelLinkView) {
    e.preventDefault();
    if (busy) return; // ENH-002: no second submit while the first is running
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const auth = await api<{ reauthToken: string }>(locale, '/auth/reauthenticate', {
      method: 'POST',
      body: reauthBody(form, secondFactor),
    });
    if (!auth.ok) {
      setBusy(false);
      setReauthAttempt((n) => n + 1); // DEF-023: the code field is cleared and focused again
      return setMessage({ kind: 'error', text: auth.problem.title });
    }
    const res = await api(locale, `/channels/${target.id}`, {
      method: 'DELETE',
      headers: { 'X-Reauth-Token': auth.data.reauthToken },
    });
    setBusy(false);
    setReauth(null);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setLinks([]);
    setMessage({ kind: 'success', text: t('unlinked') });
    router.refresh();
  }

  async function saveExperts(on: boolean) {
    setBusy(true);
    const res = await api(locale, '/settings', { method: 'PATCH', body: { telegramExpertAccess: on } });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setExperts(on);
    setTermsRead(false);
    setMessage({ kind: 'success', text: on ? t('expertsOn') : t('expertsOff') });
  }

  return (
    <section className="mt-10" aria-labelledby={`${ids}-title`} data-testid="telegram-settings">
      <h2 id={`${ids}-title`} className={SECTION_TITLE}>
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-mute">{t('intro')}</p>

      {!configured ? <p className="mt-3 text-sm text-warn">{t('notConfigured')}</p> : null}

      {link ? (
        <div className="mt-3 rounded-control border border-line bg-surface p-3" data-testid="telegram-link">
          <p className="text-sm">
            {t('linkedAs')}{' '}
            <bdi dir="ltr" className="font-semibold">
              {link.displayName ?? t('noName')}
            </bdi>
          </p>
          <button type="button" className={`mt-2 ${secondaryButton}`} onClick={() => setReauth(link)}>
            {t('unlink')}
          </button>
        </div>
      ) : configured ? (
        <div className="mt-3">
          <button
            type="button"
            className={primaryButton}
            disabled={busy || linkReauth}
            onClick={() => void createCode()}
            data-testid="telegram-link-button"
          >
            {code ? t('newCode') : t('link')}
          </button>
          {linkReauth ? (
            <ReauthForm
              testId="telegram-link-reauth"
              labels={{
                title: t('reauthTitle'),
                help: t('linkReauthHelp'),
                password: t('password'),
                code: t('code'),
                submit: t('continue'),
                cancel: t('cancel'),
              }}
              onGranted={async (granted) => {
                setGrant(granted);
                await createCode(granted);
              }}
              onCancel={() => setLinkReauth(false)}
            />
          ) : null}
          {code ? (
            <div
              className="mt-3 rounded-control border border-accent bg-surface p-3"
              data-testid="telegram-code"
            >
              <p className="text-sm">{t('codeHelp')}</p>
              <p className="mt-2 text-2xl font-bold tracking-widest">
                <bdi dir="ltr" data-testid="telegram-code-value">
                  {code.code}
                </bdi>
              </p>
              <p className="mt-2 text-sm">
                <a
                  href={code.deepLink}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-medium text-accent underline"
                >
                  {t('openBot')}
                </a>
              </p>
              <p className="mt-1 text-sm text-mute" role="status">
                {t('waiting')}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {reauth ? (
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${ids}-reauth`}
          onSubmit={(e) => void unlink(e, reauth)}
          className="mt-4 max-w-lg rounded-control border-2 border-accent bg-surface p-4"
        >
          <h3 id={`${ids}-reauth`} className="font-semibold">
            {t('reauthTitle')}
          </h3>
          <p className="mt-1 text-sm text-mute">
            {secondFactor ? t('reauthHelp') : tsf('reauthPasswordOnly')}
          </p>
          <label className="mt-3 block text-sm font-medium">
            {t('password')}
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className={field}
            />
          </label>
          {secondFactor ? (
            <label className="mt-3 block text-sm font-medium">
              {t('code')}
              <OneTimeCodeInput
                key={reauthAttempt}
                busy={busy}
                focusOnMount={reauthAttempt > 0}
                className={field}
              />
            </label>
          ) : null}
          <div className="mt-4 flex gap-3">
            <button type="submit" className={primaryButton} disabled={busy}>
              {t('unlink')}
            </button>
            <button type="button" className={secondaryButton} onClick={() => setReauth(null)}>
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-6" data-testid="telegram-experts">
        <h3 className="font-semibold">{t('expertsTitle')}</h3>
        <p className="mt-1 text-sm" data-testid="telegram-experts-state">
          {experts ? t('expertsStateOn') : t('expertsStateOff')}
        </p>
        {experts ? (
          <button
            type="button"
            className={`mt-2 ${secondaryButton}`}
            disabled={busy}
            onClick={() => void saveExperts(false)}
          >
            {t('expertsTurnOff')}
          </button>
        ) : (
          <div className="mt-2 rounded-control border border-line bg-surface p-3">
            <p className="text-sm text-mute">{t('terms')}</p>
            <p className="mt-1 text-sm">
              <Link href="/privacy" className="text-accent underline">
                {t('privacyLink')}
              </Link>
            </p>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                {...nonCredentialInputProps}
                type="checkbox"
                checked={termsRead}
                onChange={(e) => setTermsRead(e.target.checked)}
              />
              {t('termsRead')}
            </label>
            <button
              type="button"
              className={`mt-2 ${primaryButton}`}
              disabled={busy || !termsRead}
              onClick={() => void saveExperts(true)}
              data-testid="telegram-experts-on"
            >
              {t('expertsTurnOn')}
            </button>
          </div>
        )}
      </div>

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </section>
  );
}
