import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { profile } from '@/app/_server/profile';
import { currentUser } from '@/app/_server/session';
import { AppearanceSetting } from '@/components/appearance-setting';
import { NotificationPreferencesForm } from '@/components/notification-preferences';
import { OrganizationSettings } from '@/components/organization-settings';
import { PlanSettings } from '@/components/plan-settings';
import { ProfileSettings } from '@/components/profile-settings';
import { AuthenticatorSettings } from '@/components/authenticator-settings';
import { ChangePasswordForm } from '@/components/change-password-form';
import { SettingsForm } from '@/components/settings-form';
import { TelegramSettings } from '@/components/telegram-settings';
import { CARD, PageHeader, SectionTitle } from '@/components/ui/card';
import { isLocale, toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { formatDateTime, supportedTimeZones } from '@/lib/time/zones';

/**
 * CR-012 US-065: Profile (display name). US-050, US-052: language, time zone, daily report time; US-063: appearance (CR-011); US-039: channels per notification type; US-041 /
 * US-043: Telegram link and expert access. CR-017 US-096: the authenticator-app switch (Sign-in security);
 * US-099: Change password (B3).
 */
export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const t = await getTranslations('settings');
  const tp = await getTranslations('changePassword');
  const tm = await getTranslations('members');
  const c = container();
  const [me, settings, prefs, channels, links, mine, plan, backupCodes] = await Promise.all([
    profile(user),
    c.settings.get(user.accountId),
    c.settings.getPreferences(user.accountId),
    c.notifications.channelStatus(user.accountId),
    c.channels.list(user.accountId),
    c.accounts.mine(user.userId, toLocale(locale)),
    user.role === 'owner' ? c.accounts.plan(toLocale(locale)) : null,
    c.auth.backupCodeStatus(user.userId),
  ]);
  const account = mine.accounts.find((a) => a.accountId === user.accountId);
  const isAdmin = user.role !== 'member'; // CR-020 C2b (RULE-107)
  return (
    <>
      <PageHeader title={t('title')} />
      {/* CR-012 (FR-102, D-1): Profile at the top; the profile menu's "Profile" entry opens it. */}
      <ProfileSettings email={me.email} initialName={me.displayName} />
      {account?.type === 'organization' && isAdmin ? (
        <OrganizationSettings initialName={account.name ?? ''} />
      ) : null}
      {plan?.planName ? (
        <PlanSettings
          name={plan.planName}
          live={plan.live}
          price={plan.price ?? null}
          ends={plan.endsAt && formatDateTime(new Date(plan.endsAt), locale, settings.timeZone)}
        />
      ) : null}
      <SettingsForm
        initial={settings}
        zones={supportedTimeZones()}
        now={formatDateTime(c.clock.now(), locale, settings.timeZone)}
      />
      <AppearanceSetting initial={settings.uiTheme} />
      {/* CR-017 (US-096, UC-025, RULE-091): Settings → Sign-in security, the authenticator-app switch. */}
      <AuthenticatorSettings initialEnabled={me.authenticatorAppEnabled} codesLeft={backupCodes} />
      {/* CR-017 B3 (US-099, FR-115, RULE-092; SEC-022): Settings → Security → Change password. */}
      <section
        id="change-password"
        aria-labelledby="change-password-title"
        className={`${CARD} mt-6 scroll-mt-6 p-4 sm:p-5`}
      >
        <SectionTitle id="change-password-title">{tp('title')}</SectionTitle>
        {/* CR-018 (RULE-099): a save still being checked shows "We couldn't confirm the change yet". */}
        <ChangePasswordForm savePending={me.passwordSavePending} />
      </section>
      {isAdmin ? (
        <NotificationPreferencesForm
          initial={prefs.items}
          telegramLinked={channels.telegramLinked}
          emailVerified={channels.emailVerified}
        />
      ) : null}
      <TelegramSettings
        initialLinks={links}
        expertAccess={settings.telegramExpertAccess}
        configured={Boolean(c.env.TELEGRAM_BOT_TOKEN && c.env.TELEGRAM_BOT_USERNAME)}
      />
      <nav aria-labelledby="more-settings" className="mt-10">
        <h2 id="more-settings" className="text-xl font-bold">
          {t('moreTitle')}
        </h2>
        <ul className="mt-3 list-inside list-disc space-y-1">
          {account?.type === 'organization' ? (
            <li>
              <Link href="/settings/members" className="text-accent underline">
                {isAdmin ? tm('menu') : tm('membership')}
              </Link>
            </li>
          ) : null}
          {isAdmin ? (
            <li>
              <Link href="/usage" className="text-accent underline">
                {t('linkUsage')}
              </Link>
            </li>
          ) : null}
          <li>
            <Link href="/settings/privacy" className="text-accent underline">
              {user.role === 'owner' ? t('linkPrivacy') : tm('leaveExport')}
            </Link>
          </li>
          {isAdmin ? (
            <li>
              <Link href="/settings/activity" className="text-accent underline">
                {t('linkActivity')}
              </Link>
            </li>
          ) : null}
          <li>
            <Link href="/trash" className="text-accent underline">
              {t('linkTrash')}
            </Link>
          </li>
        </ul>
      </nav>
    </>
  );
}
