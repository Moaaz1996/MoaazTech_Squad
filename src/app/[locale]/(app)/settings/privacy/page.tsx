import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { PrivacyCentre } from '@/components/privacy-centre';

/** US-055 export, US-056 delete everything by category (FR-064, FR-065; RULE-062, RULE-063, RULE-093). */
export default async function PrivacySettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  const [exports, settings, receipt] = await Promise.all([
    c.dataRights.listExports(user.accountId),
    c.settings.get(user.accountId),
    c.dataRights.latestDeletion(user.accountId),
  ]);
  return (
    <PrivacyCentre
      exports={exports}
      timeZone={settings.timeZone}
      lastReceipt={
        receipt
          ? {
              deletionId: receipt.deletionId,
              requestedAt: receipt.requestedAt,
              backupsPurgeBy: receipt.backupsPurgeBy,
              categories: receipt.categories,
            }
          : null
      }
    />
  );
}
