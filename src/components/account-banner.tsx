import { useTranslations } from 'next-intl';

import { Icon } from './ui/icons';

/** CR-020 C2 (US-103, RULE-119, EC-182): on every page of an account that waits for its activation. */
export function AccountBanner() {
  const t = useTranslations('accounts');
  return (
    <section
      aria-labelledby="account-waiting"
      data-testid="account-waiting"
      className="mb-6 flex items-start gap-3 rounded-card border border-warn/40 bg-warn-bg p-4 text-warn"
    >
      <Icon name="clock" size={20} className="mt-0.5 shrink-0" />
      <div>
        <h2 id="account-waiting" className="text-sm font-semibold">
          {t('waitingTitle')}
        </h2>
        <p className="mt-0.5 text-sm">{t('waitingText')}</p>
      </div>
    </section>
  );
}
