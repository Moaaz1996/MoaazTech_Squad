import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { loginUser } from '@/app/_server/session';
import { InvitationView } from '@/components/invitation-view';
import { HomeLogo } from '@/components/home-logo';
import { SignedOutFrame } from '@/components/signed-out-frame';
import { ThemeSync } from '@/components/theme-sync';
import { buttonClasses } from '@/components/ui/button';
import { isAppError } from '@/lib/errors';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_UI_THEME } from '@/lib/theme';
import { invitationTokenSchema, type InvitationPreview } from '@/modules/members';

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  // The address holds the token: no search engine, no link preview, no referrer (SEC-077 b; also a response header).
  return {
    title: `${t('invitation.pageTitle')} · ${t('app.name')}`,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

/** CR-020 C2b (US-107, UC-031; RULE-108, EC-187, EC-188, EC-191): the page of an invitation link, for everyone who has it. */
export default async function InvitationPage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const user = await loginUser();
  if (user?.passwordChangeRequired) redirect(`/${locale}/change-password`);
  const t = await getTranslations('invitation');
  const c = container();
  let invitation: (InvitationPreview & { mine?: boolean }) | null = null;
  if (invitationTokenSchema.safeParse(token).success) {
    try {
      invitation = user ? await c.members.previewFor(token, user.email) : await c.members.preview(token);
    } catch (error) {
      if (!isAppError(error) || error.code !== 'INVITATION_INVALID') throw error;
    }
  }
  return (
    <>
      <ThemeSync theme={DEFAULT_UI_THEME} />
      {invitation ? (
        <SignedOutFrame
          logo={<HomeLogo signedIn={Boolean(user)} />}
          title={t('title', { organization: invitation.organizationName })}
          testId="invitation-page"
        >
          <InvitationView
            token={token}
            organization={invitation.organizationName}
            role={invitation.role}
            email={invitation.emailMasked}
            expiresAt={invitation.expiresAt}
            person={user ? { email: user.email, mine: invitation.mine === true } : null}
            signUpOpen={c.signUp.open}
          />
        </SignedOutFrame>
      ) : (
        <SignedOutFrame
          logo={<HomeLogo signedIn={Boolean(user)} />}
          title={t('invalidTitle')}
          intro={t('invalidText')}
          testId="invitation-invalid"
        >
          <Link href="/" className={`mt-5 w-full ${buttonClasses('secondary')}`}>
            {t('toApp')}
          </Link>
        </SignedOutFrame>
      )}
    </>
  );
}
