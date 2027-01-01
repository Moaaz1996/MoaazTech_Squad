import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { MembersPanel } from '@/components/members-panel';
import { PageHeader } from '@/components/ui/card';
import { toLocale } from '@/lib/i18n/config';

/**
 * CR-020 C2b (US-107, US-108; FR-123, FR-124): people, invitations and ownership of an organization. An individual account
 * has no members, so the page does not exist there (RULE-106, TC-401); a member sees only how to leave (RULE-107).
 */
export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  const account = (await c.accounts.mine(user.userId, toLocale(locale))).accounts.find(
    (a) => a.accountId === user.accountId,
  );
  if (account?.type !== 'organization') redirect(`/${locale}/settings`);
  const t = await getTranslations('members');
  const organization = account.name ?? '';
  const { items: places, team: totals } = await c.members.places();
  let team = null;
  if (user.role !== 'member' && totals) {
    const [members, invitations, seats, transfer] = await Promise.all([
      c.members.list(user),
      c.members.invitations(user),
      c.members.seats(),
      c.members.transfer(user),
    ]);
    const [list, invited] = await Promise.all([
      listPage('members', searchParams),
      listPage('invitations', {}),
    ]);
    team = {
      members: members.items,
      invitations: invitations.items,
      seats,
      transfer,
      totals,
      rows: list.rows,
      invitationRows: invited.rows,
    };
  }
  return (
    <>
      <PageHeader
        title={team ? t('title') : t('membership')}
        subtitle={team ? t('intro', { organization }) : t('membershipIntro', { organization })}
      />
      <MembersPanel
        me={{ userId: user.userId, role: user.role }}
        organization={organization}
        team={team}
        places={places}
        readOnly={account.state !== 'active' || !account.subscription.live}
      />
    </>
  );
}
