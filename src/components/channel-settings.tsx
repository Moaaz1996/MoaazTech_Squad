'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { FormMessage } from './form-message';
import { reauthBody } from './one-time-code';
import { ReauthCodeField } from './reauth-code-field';
import { grantUsable, ReauthForm, type ReauthGrant } from './reauth-form';
import { nonCredentialInputProps } from './form-fields';
import { SECTION_TITLE } from './ui/card';
import { useFormMessage } from './ui/toast';
import { PasswordField } from './ui/password-field';

/** API ChannelLink. */
export interface ChannelLinkView {
  id: string;
  channel: 'telegram' | 'teams';
  displayName: string | null;
  status: 'active' | 'unlinked';
  linkedAt: string;
  blocked: boolean;
}

const field = 'mt-1 block w-full max-w-xs rounded-control border border-line px-3 py-2';
const primaryButton =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:opacity-60';
const secondaryButton =
  'inline-block rounded-control press border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-accent';

/**
 * Telegram or Microsoft Teams (CR-036, RULE-173) on the settings page (US-041, US-043; RULE-042, RULE-043): link with a one-time code (10 minutes,
 * single use; the code needs a re-authentication first, CR-007 D-2) and see the link confirmed here once the bot
 * has it; unlink after re-authentication; the expert
 * access switch (off by default) with a short terms notice the owner confirms before switching it on.
 */
export function ChannelSettings({
  channel,
  initialLinks,
  expertAccess,
  configured,
}: {
  channel: ChannelLinkView['channel'];
  initialLinks: ChannelLinkView[];
  expertAccess: boolean;
  configured: boolean;
}) {
  const t = useTranslations<'telegram' | 'teams'>(channel);
  const telegram = useTranslations('telegram');
  const tt = useTranslations('teams');
  const teams = channel === 'teams';
  const isAdmin = useIsAdmin(); // CR-020 C2b: the expert access is a setting of the account
  const trc = useTranslations('reauthCode');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [links, setLinks] = useState(initialLinks.filter((l) => l.channel === channel));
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
        const mine = res.ok ? res.data.filter((l) => l.channel === channel) : [];
        if (mine.length > 0) {
          setLinks(mine);
          setCode(null);
          setMessage({ kind: 'success', text: t('linked') });
          router.refresh(); // Telegram (or Teams) becomes selectable in the notification preferences
        }
      });
      if (new Date(code.expiresAt).getTime() <= Date.now()) {
        setCode(null);
        setMessage({ kind: 'error', text: t('codeExpired') });
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [channel, code, locale, router, t, setMessage]);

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
      `/channels/${channel}/link-codes`,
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
    const body = reauthBody(new FormData(e.currentTarget));
    if (!body) return setMessage({ kind: 'error', text: trc('chooseFirst') });
    setBusy(true);
    const auth = await api<{ reauthToken: string }>(locale, '/auth/reauthenticate', {
      method: 'POST',
      body,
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
    const res = await api(locale, '/settings', {
      method: 'PATCH',
      body: teams ? { teamsExpertAccess: on } : { telegramExpertAccess: on },
    });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setExperts(on);
    setTermsRead(false);
    setMessage({ kind: 'success', text: on ? t('expertsOn') : t('expertsOff') });
  }

  return (
    <section className="mt-10" aria-labelledby={`${ids}-title`} data-testid={`${channel}-settings`}>
      <h2 id={`${ids}-title`} className={SECTION_TITLE}>
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-mute">{t('intro')}</p>

      {!configured ? <p className="mt-3 text-sm text-warn">{t('notConfigured')}</p> : null}

      {teams ? (
        <>
          <h3 className="mt-4 font-semibold">{tt('installTitle')}</h3>
          <p className="mt-1 max-w-2xl text-sm text-mute">{tt('installHelp')}</p>
          <a
            href="/api/v1/channels/teams/package"
            download
            className={`mt-2 ${secondaryButton}`}
            data-testid="teams-package"
          >
            {tt('getPackage')}
          </a>
          <h3 className="mt-6 font-semibold">{tt('linkTitle')}</h3>
          <p className="mt-1 text-sm text-mute">{tt('adminNotice')}</p>
        </>
      ) : null}

      {link ? (
        <div
          className="mt-3 rounded-control border border-line bg-surface p-3"
          data-testid={`${channel}-link`}
        >
          <p className="text-sm">
            {t('linkedAs')}{' '}
            <bdi dir="ltr" className="font-semibold">
              {link.displayName ?? t('noName')}
            </bdi>
          </p>
          {link.blocked && teams ? (
            <p className="mt-1 text-sm text-warn" data-testid="teams-blocked">
              {tt('blocked')}
            </p>
          ) : null}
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
            data-testid={`${channel}-link-button`}
          >
            {code ? t('newCode') : t('link')}
          </button>
          {linkReauth ? (
            <ReauthForm
              testId={`${channel}-link-reauth`}
              labels={{
                title: t('reauthTitle'),
                help: t('linkReauthHelp'),
                password: t('password'),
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
              data-testid={`${channel}-code`}
            >
              <p className="text-sm">{t('codeHelp')}</p>
              <p className="mt-2 text-2xl font-bold tracking-widest">
                <bdi dir="ltr" data-testid={`${channel}-code-value`}>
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
          <p className="mt-1 text-sm text-mute">{t('reauthHelp')}</p>
          <PasswordField
            label={t('password')}
            name="password"
            autoComplete="current-password"
            required
            width="max-w-xs"
          />
          <ReauthCodeField attempt={reauthAttempt} busy={busy} className={field} />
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

      {isAdmin ? (
        <div className="mt-6" data-testid={`${channel}-experts`}>
          <h3 className="font-semibold">{t('expertsTitle')}</h3>
          <p className="mt-1 text-sm" data-testid={`${channel}-experts-state`}>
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
          ) : teams ? (
            <button
              type="button"
              className={`mt-2 ${secondaryButton}`}
              disabled={busy}
              onClick={() => void saveExperts(true)}
            >
              {t('expertsTurnOn')}
            </button>
          ) : (
            <div className="mt-2 rounded-control border border-line bg-surface p-3">
              <p className="text-sm text-mute">{telegram('terms')}</p>
              <p className="mt-1 text-sm">
                <Link href="/privacy" className="text-accent underline">
                  {telegram('privacyLink')}
                </Link>
              </p>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  checked={termsRead}
                  onChange={(e) => setTermsRead(e.target.checked)}
                />
                {telegram('termsRead')}
              </label>
              <button
                type="button"
                className={`mt-2 ${primaryButton}`}
                disabled={busy || !termsRead}
                onClick={() => void saveExperts(true)}
                data-testid={`${channel}-experts-on`}
              >
                {t('expertsTurnOn')}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </section>
  );
}
