import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { staffPage, type StaffPage } from '@/app/_server/staff-pages';
import { AccountAddOns } from '@/components/admin/account-add-ons';
import { AccountAgents } from '@/components/admin/account-agents';
import { AccountActions, type PlanChoice } from '@/components/admin/account-actions';
import { AccountLimits } from '@/components/admin/account-limits';
import { AccountPlaces } from '@/components/admin/account-places';
import { AccountPlan } from '@/components/admin/account-plan';
import { AccountStatusChip } from '@/components/admin/account-status-chip';
import { DiscountPanel } from '@/components/admin/discount-panel';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PriceTag } from '@/components/price-tag';
import { buttonClasses } from '@/components/ui/button';
import { CARD, PageHeader, SectionTitle } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { accountStatus } from '@/lib/account-menu';
import { isAppError } from '@/lib/errors';
import { intlLocaleOf, toLocale, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { localDayBounds } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import {
  ADD_ON_MAX,
  ADD_ON_SUB_ADMIN_MAX,
  memberListQuerySchema,
  staffAccountIdSchema,
  type PriceNow,
  type StaffAccountDetails,
  type StaffPlanList,
} from '@/modules/staff';
import { staffCan, type StaffUser } from '@/modules/staff-auth';

const MEGABYTE = 1024 * 1024;

/**
 * US-114, US-116 (API-169, API-170, API-172; W-C3a): one account: names, states and numbers, never content. Opening it is
 * written to the audit log before anything is read.
 */
export default async function StaffAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale: raw, accountId } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  const t = await getTranslations('admin.account');
  const page = await staffPage(locale, 'accounts.view');
  if (!page) return <NoStaffPermission title={t('title')} />;
  if (!staffAccountIdSchema.safeParse(accountId).success) notFound();
  const details = await container()
    .staff.account(page.call, accountId)
    .catch((error: unknown) => {
      if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
      throw error;
    });
  const { account, ownerEmail } = details;
  const name = account.name ?? ownerEmail ?? account.id;
  const { user } = page;

  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/admin/accounts" prefetch={false} className={LINK}>
          {t('back')}
        </Link>
      </p>
      <PageHeader title={<bdi>{name}</bdi>} action={<AccountStatusChip status={accountStatus(account)} />} />
      <div className="grid gap-6 lg:grid-cols-2">
        {staffCan(user, 'accounts.state') ? (
          <AccountActions
            accountId={account.id}
            name={name}
            status={accountStatus(account)}
            state={account.state}
            plans={account.subscription.status === 'none' ? await activationPlans(user, account, locale) : []}
          />
        ) : null}
        <Facts details={details} locale={locale} showUsage={staffCan(user, 'usage.view')} />
      </div>
      <p className="mt-4 flex flex-wrap gap-2">
        {staffCan(user, 'usage.view') ? (
          <Link
            href={`/admin/accounts/${account.id}/usage`}
            prefetch={false}
            className={buttonClasses('secondary', 'sm')}
          >
            {t('agentUsage')}
          </Link>
        ) : null}
        {staffCan(user, 'errors.view') ? (
          <Link
            href={{ pathname: '/admin/error-logs', query: { accountId: account.id } }}
            prefetch={false}
            className={buttonClasses('secondary', 'sm')}
          >
            {t('errorLog')}
          </Link>
        ) : null}
        {user.isPlatformOwner ? (
          <Link
            href={`/admin/accounts/${account.id}/knowledge`}
            prefetch={false}
            className={buttonClasses('secondary', 'sm')}
          >
            {t('knowledge')}
          </Link>
        ) : null}
      </p>
      {staffCan(user, 'accounts.limits') ? (
        <PlanAndLimits user={user} account={account} locale={locale} />
      ) : null}
      {staffCan(user, 'accounts.agents') ? (
        <AccountAgents
          accountId={account.id}
          agents={await container().staff.accountAgents(page.call, account.id)}
        />
      ) : null}
      {staffCan(user, 'members.view') ? (
        <Members page={page} accountId={account.id} cursor={(await searchParams).cursor} />
      ) : null}
    </>
  );
}

/** Its plan (API-207), the places of a team, its add-ons (API-208) and own limits (API-173). */
async function PlanAndLimits({
  user,
  account,
  locale,
}: {
  user: StaffUser;
  account: StaffAccountDetails['account'];
  locale: Locale;
}) {
  const { staff } = container();
  const [{ items }, { discount, prices }, places, addOns] = await Promise.all([
    staff.plans(false),
    staff.prices(user.staffId, account.id),
    account.type === 'organization' ? staff.places(user.staffId, account.id) : null,
    staff.addOns(user.staffId, account.id),
  ]);
  const today = localDayBounds(new Date(), DEFAULT_TIME_ZONE).date;
  return (
    <>
      {account.state === 'active' ? (
        <AccountPlan
          accountId={account.id}
          planId={account.subscription.planId}
          // SEC-079: a sub-admin gives paid plans, with an end within 12 months.
          plans={items
            .filter((p) => p.accountType === account.type && (p.kind === 'paid' || user.isPlatformOwner))
            .map((p) => planChoice(p, prices, locale))}
          today={today}
          special={user.isPlatformOwner}
        />
      ) : null}
      {user.isPlatformOwner && account.state !== 'deleting' ? (
        <DiscountPanel of={{ accountId: account.id }} discount={discount} today={today} />
      ) : null}
      {places ? <AccountPlaces places={places} /> : null}
      <AccountAddOns
        accountId={account.id}
        live={account.state === 'active' && ['trial', 'active'].includes(account.subscription.status)}
        max={user.isPlatformOwner ? ADD_ON_MAX : ADD_ON_SUB_ADMIN_MAX}
        places={places}
        addOns={addOns.map((a) => ({
          ...a,
          until: formatDateTime(new Date(a.expiresAt), locale, DEFAULT_TIME_ZONE),
        }))}
      />
      <AccountLimits
        accountId={account.id}
        type={account.type}
        {...await staff.limitChoices(user.staffId, account.id)}
      />
    </>
  );
}

const planChoice = (p: StaffPlanList['items'][number], prices: PriceNow[], locale: Locale): PlanChoice => ({
  id: p.id,
  name: locale === 'ar' ? p.nameAr : p.nameEn,
  trialDays: p.trialDays,
  isDefault: p.isDefaultTrial,
  kind: p.kind,
  prices: prices.filter((price) => price.planId === p.id),
});

/** What a new account can start with. Only the platform owner starts it with a paid plan (RULE-132). */
async function activationPlans(
  user: StaffUser,
  { id, type }: StaffAccountDetails['account'],
  locale: Locale,
): Promise<PlanChoice[]> {
  const { staff } = container();
  const [{ items }, own] = await Promise.all([
    staff.plans(false),
    user.isPlatformOwner ? staff.prices(user.staffId, id) : null,
  ]);
  return items
    .filter((p) => p.accountType === type && (p.kind === 'trial' || user.isPlatformOwner))
    .map((p) => planChoice(p, own?.prices ?? [], locale));
}

async function Facts({
  details: { account, ownerEmail, counts, aiConnection },
  locale,
  showUsage,
}: {
  details: StaffAccountDetails;
  locale: Locale;
  showUsage: boolean;
}) {
  const t = await getTranslations('admin.account');
  const types = await getTranslations('admin.accounts');
  const number = new Intl.NumberFormat(intlLocaleOf(locale), { maximumFractionDigits: 1 });
  const dollars = new Intl.NumberFormat(intlLocaleOf(locale), { style: 'currency', currency: 'USD' });
  const when = (iso: string | null) =>
    iso ? <bdi>{formatDateTime(new Date(iso), locale, DEFAULT_TIME_ZONE)}</bdi> : '-';
  const megabytes = (bytes: number) => number.format(bytes / MEGABYTE);
  const { subscription, usage, limits } = account;
  const of = (used: number, limit: number) =>
    t('of', { used: number.format(used), limit: number.format(limit) });
  const about: [string, React.ReactNode][] = [
    [t('type'), types(`type_${account.type}`)],
    [
      t('owner'),
      <bdi key="owner" dir="ltr" className="break-all">
        {ownerEmail ?? '-'}
      </bdi>,
    ],
    [t('region'), t(`region_${account.region}`)],
    [t('created'), when(account.createdAt)],
    [t('activated'), when(account.activatedAt)],
    [t('plan'), subscription.planName ?? t('noPlan')],
    ...(subscription.status === 'none'
      ? []
      : ([[t('planEnds'), subscription.endsAt ? when(subscription.endsAt) : t('noEnd')]] as [
          string,
          React.ReactNode,
        ][])),
    ...(subscription.price
      ? ([[t('price'), <PriceTag key="price" price={subscription.price} />]] as [string, React.ReactNode][])
      : []),
    [t('ai'), t(`ai_${aiConnection.status}`)],
  ];
  const numbers: [string, React.ReactNode][] = [
    [t('members'), of(usage.members, limits.seats)],
    [t('invitations'), number.format(usage.openInvitations)],
    [t('agents'), of(usage.agents, limits.agents)],
    [t('tasks'), of(usage.activeTasks, limits.activeTasks)],
    [t('storage'), t('of', { used: megabytes(usage.storageBytes), limit: megabytes(limits.storageBytes) })],
    [t('files'), number.format(counts.files)],
    [t('messages'), number.format(counts.messages30d)],
    [t('tokens'), number.format(counts.aiTokens30d)],
    [t('cost'), <bdi key="cost">{dollars.format(counts.aiCostMicroUsd30d / 1_000_000)}</bdi>],
  ];
  return (
    <>
      <FactList title={t('about')} facts={about} testId="account-facts" />
      {showUsage ? <FactList title={t('usage')} facts={numbers} testId="account-numbers" /> : null}
    </>
  );
}

function FactList({
  title,
  facts,
  testId,
}: {
  title: string;
  facts: [string, React.ReactNode][];
  testId: string;
}) {
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid={testId}>
      <SectionTitle>{title}</SectionTitle>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-mute">{label}</dt>
            <dd className="min-w-0 text-end font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

async function Members({
  page: { call },
  accountId,
  cursor,
}: {
  page: StaffPage;
  accountId: string;
  cursor: string | string[] | undefined;
}) {
  const t = await getTranslations('admin.members');
  const roles = await getTranslations('accounts.role');
  const { staff } = container();
  const query = memberListQuerySchema.parse({});
  const asked = memberListQuerySchema.safeParse({ cursor });
  const members = await staff
    .members(call, accountId, asked.success ? asked.data : query)
    .catch((error: unknown) => {
      if (isAppError(error) && error.code === 'VALIDATION_FAILED')
        return staff.members(call, accountId, query);
      throw error;
    });
  return (
    <section className="mt-8" aria-labelledby="members-title">
      <SectionTitle id="members-title">{t('title')}</SectionTitle>
      <div className="mt-3">
        <Table
          caption={t('title')}
          captionHidden
          testId="staff-members"
          rows={members.items}
          rowKey={(m) => m.userId}
          rowHeader
          empty={t('empty')}
          columns={[
            {
              key: 'email',
              header: t('email'),
              cell: (m) => (
                <bdi dir="ltr" className="break-all">
                  {m.email}
                </bdi>
              ),
            },
            { key: 'name', header: t('name'), cell: (m) => <bdi>{m.displayName ?? '-'}</bdi> },
            { key: 'role', header: t('role'), cell: (m) => roles(m.role) },
            { key: 'app', header: t('app'), cell: (m) => t(m.authenticatorAppEnabled ? 'appOn' : 'appOff') },
            {
              key: 'last',
              header: t('lastSignIn'),
              className: 'whitespace-nowrap',
              cell: (m) =>
                m.lastSignInAt ? (
                  <bdi>{formatDateTime(new Date(m.lastSignInAt), call.locale, DEFAULT_TIME_ZONE)}</bdi>
                ) : (
                  t('never')
                ),
            },
          ]}
        />
      </div>
      {members.nextCursor ? (
        <Link
          href={{ pathname: `/admin/accounts/${accountId}`, query: { cursor: members.nextCursor } }}
          prefetch={false}
          className={`mt-4 ${buttonClasses('secondary', 'sm')}`}
        >
          {t('next')}
        </Link>
      ) : null}
    </section>
  );
}
