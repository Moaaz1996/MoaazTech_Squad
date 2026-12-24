'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { forgetInvitation, rememberInvitation } from './invitation-memory';
import { Button, buttonClasses } from './ui/button';

const never = () => () => undefined;

/** The end of the invitation in the time zone of the person looking at it (EC-216); empty until the page runs. */
function useLocalTime(iso: string): string {
  const locale = useLocale() as Locale;
  return useSyncExternalStore(
    never,
    () =>
      new Intl.DateTimeFormat(intlLocaleOf(locale), {
        dateStyle: 'long',
        timeStyle: 'short',
        hourCycle: 'h23',
      }).format(new Date(iso)),
    () => '',
  );
}

export interface InvitationViewProps {
  token: string;
  organization: string;
  role: 'admin' | 'member';
  /** The invited address, masked. */
  email: string;
  expiresAt: string;
  /** Null: nobody is signed in. `mine`: the invitation is for the signed-in address. */
  person: { email: string; mine: boolean } | null;
  signUpOpen: boolean;
}

/**
 * CR-020 C2b (US-107, UC-031; RULE-108; EC-187, EC-188): the page of the e-mailed link. Signed out, the person signs in or
 * creates a login and comes back; signed in with the invited address, one button joins the organization.
 */
export function InvitationView({
  token,
  organization,
  role,
  email,
  expiresAt,
  person,
  signUpOpen,
}: InvitationViewProps) {
  const t = useTranslations('invitation');
  const locale = useLocale() as Locale;
  const until = useLocalTime(expiresAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remember = () => rememberInvitation({ token, organization });

  async function accept() {
    setBusy(true);
    setError(null);
    const res = await api(locale, `/invitations/${token}/accept`, { method: 'POST' }).catch(() => null);
    if (res?.ok) {
      forgetInvitation();
      return fullLoad(`/${locale}`); // the organization is the open account now
    }
    setBusy(false);
    setError(res?.problem.detail ?? res?.problem.title ?? t('invalidTitle'));
  }

  async function signOut() {
    setBusy(true);
    await api(locale, '/auth/sign-out', { method: 'POST' }).catch(() => undefined);
    fullLoad(`/${locale}/invitations/${token}`);
  }

  return (
    <>
      <p className="mt-3">{t('text', { organization, role })}</p>
      <p className="mt-2 text-sm text-mute">
        {t.rich('for', {
          email: () => (
            <bdi dir="ltr" className="font-medium text-ink">
              {email}
            </bdi>
          ),
        })}{' '}
        {until ? <span data-testid="invitation-until">{t('until', { date: until })}</span> : null}
      </p>
      {person && !person.mine ? (
        <>
          <FormMessage kind="error">{t('wrongAddress', { email })}</FormMessage>
          <p className="mt-3 text-sm text-mute">{t('signedInAs', { email: person.email })}</p>
          <Button
            variant="secondary"
            className="mt-4 w-full"
            loading={busy}
            onClick={() => void signOut()}
            data-testid="invitation-sign-out"
          >
            {t('signOut')}
          </Button>
        </>
      ) : null}
      {person?.mine ? (
        <Button
          className="mt-5 w-full"
          loading={busy}
          onClick={() => void accept()}
          data-testid="invitation-accept"
        >
          {busy ? t('working') : t('accept')}
        </Button>
      ) : null}
      {person ? null : (
        <div className="mt-5 grid gap-4">
          <div className="rounded-control border border-line p-4">
            <h2 className="font-semibold">{t('newHere')}</h2>
            <p className="mt-0.5 text-sm text-mute">{signUpOpen ? t('newHereHint') : t('signUpClosed')}</p>
            {signUpOpen ? (
              <Link
                href="/sign-up"
                className={`mt-3 w-full ${buttonClasses('primary')}`}
                onClick={remember}
                data-testid="invitation-sign-up"
              >
                {t('signUp')}
              </Link>
            ) : null}
          </div>
          <div className="rounded-control border border-line p-4">
            <h2 className="font-semibold">{t('haveLogin')}</h2>
            <p className="mt-0.5 text-sm text-mute">{t('haveLoginHint')}</p>
            <Link
              href="/sign-in"
              className={`mt-3 w-full ${buttonClasses('secondary')}`}
              onClick={remember}
              data-testid="invitation-sign-in"
            >
              {t('signIn')}
            </Link>
          </div>
        </div>
      )}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </>
  );
}
