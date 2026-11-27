import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { NotificationPreferencesForm } from '@/components/notification-preferences';
import { SettingsForm } from '@/components/settings-form';
import { TelegramSettings } from '@/components/telegram-settings';
import { isLocale } from '@/lib/i18n/config';
import { formatDateTime, supportedTimeZones } from '@/lib/time/zones';

/**
 * US-050, US-052: language, time zone, daily report time; US-039: channels per notification type; US-041 /
 * US-043: Telegram link and expert access.
 */
export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const c = container();
  const [settings, prefs, channels, links] = await Promise.all([
    c.settings.get(user.accountId),
    c.settings.getPreferences(user.accountId),
    c.notifications.channelStatus(user.accountId),
    c.channels.list(user.accountId),
  ]);
  return (
    <>
      <SettingsForm
        initial={settings}
        zones={supportedTimeZones()}
        now={formatDateTime(c.clock.now(), locale, settings.timeZone)}
      />
      <NotificationPreferencesForm
        initial={prefs.items}
        telegramLinked={channels.telegramLinked}
        emailVerified={channels.emailVerified}
      />
      <TelegramSettings
        initialLinks={links}
        expertAccess={settings.telegramExpertAccess}
        configured={Boolean(c.env.TELEGRAM_BOT_TOKEN && c.env.TELEGRAM_BOT_USERNAME)}
      />
    </>
  );
}
