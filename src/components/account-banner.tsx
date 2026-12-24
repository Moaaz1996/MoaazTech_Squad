import { useTranslations } from 'next-intl';

import type { AccountStatus } from '@/lib/account-menu';

import { Icon } from './ui/icons';

const TEXTS = {
  waiting: ['waitingTitle', 'waitingText'],
  read_only: ['readOnlyTitle', 'readOnlyText'],
  plan_ended: ['planEndedTitle', 'planEndedText'],
} as const;

/**
 * CR-020 C2 and C3 (US-103, US-114, US-127; RULE-119, RULE-132, EC-182): on every page of an account that waits for its
 * activation, was set back to read-only, or whose trial or plan has ended.
 */
export function AccountBanner({ status }: { status: Exclude<AccountStatus, 'active'> }) {
  const t = useTranslations('accounts');
  if (!(status in TEXTS)) return null; // a deactivated or deleting account cannot be opened
  const [title, text] = TEXTS[status as keyof typeof TEXTS];
  return (
    <section
      aria-labelledby="account-waiting"
      data-testid="account-waiting"
      className="mb-6 flex items-start gap-3 rounded-card border border-warn/40 bg-warn-bg p-4 text-warn"
    >
      <Icon name="clock" size={20} className="mt-0.5 shrink-0" />
      <div>
        <h2 id="account-waiting" className="text-sm font-semibold">
          {t(title)}
        </h2>
        <p className="mt-0.5 text-sm">{t(text)}</p>
      </div>
    </section>
  );
}
