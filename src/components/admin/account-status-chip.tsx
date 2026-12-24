import { useTranslations } from 'next-intl';

import type { AccountStatus } from '@/lib/account-menu';

import { Chip, type ChipTone } from '../ui/chip';

const TONES: Record<AccountStatus, ChipTone> = {
  active: 'ok',
  waiting: 'warn',
  read_only: 'neutral',
  plan_ended: 'warn',
  deactivated: 'err',
  deleting: 'err',
};

export function AccountStatusChip({ status }: { status: AccountStatus }) {
  const t = useTranslations('admin.status');
  return (
    <Chip tone={TONES[status]} data-testid="account-status" data-status={status}>
      {t(status)}
    </Chip>
  );
}
