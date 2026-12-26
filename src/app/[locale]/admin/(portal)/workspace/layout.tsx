import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { container } from '@/app/_server/container';
import { transferNoticeFor } from '@/app/_server/knowledge-page';
import { platformOwnerPage } from '@/app/_server/staff-pages';
import { workspaceUser } from '@/app/_server/workspace';
import { ACCOUNT_META_NAME } from '@/components/account-header';
import { AccountRoleProvider } from '@/components/account-role';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { WorkspaceNotice, WorkspaceStart } from '@/components/admin/workspace-start';
import { NotificationProvider } from '@/components/notification-state';
import { toLocale } from '@/lib/i18n/config';

/** CR-028 (US-158, RULE-161): "My workspace" of the platform owner, with the screens of the user app. */
export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.workspace');
  if (!(await platformOwnerPage(locale, 'workspace.open'))) return <NoStaffPermission title={t('title')} />;
  const user = await workspaceUser();
  if (!user) return <WorkspaceStart />;
  const { notifications, agents, gateway } = container();
  const [unread, hasCoordinator, providers] = await Promise.all([
    notifications.unreadCount(user.accountId),
    agents.hasCoordinator(user.accountId),
    gateway.chatProviders(user.accountId),
  ]);
  const notice = await transferNoticeFor(user.accountId, providers);
  return (
    <>
      <meta name={ACCOUNT_META_NAME} content={user.accountId} />
      {notice ? (
        <WorkspaceNotice key={notice.provider} notice={notice} />
      ) : (
        <NotificationProvider initialUnread={unread} accountId={user.accountId} userId={user.userId}>
          <AccountRoleProvider role={user.role} hasCoordinator={hasCoordinator}>
            {children}
          </AccountRoleProvider>
        </NotificationProvider>
      )}
    </>
  );
}
