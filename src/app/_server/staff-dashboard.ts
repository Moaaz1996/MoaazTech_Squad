import type { DashboardAccess } from '@/modules/staff';
import { staffCan, type StaffUser } from '@/modules/staff-auth';

/** RULE-141, EC-264: which parts of the dashboard this person gets. */
export function dashboardAccess(user: StaffUser): DashboardAccess {
  const accounts = staffCan(user, 'accounts.view');
  const attention = user.isPlatformOwner ? 'owner' : staffCan(user, 'accounts.state') ? 'state' : 'view';
  return {
    accounts,
    answers: staffCan(user, 'usage.view'),
    failures: staffCan(user, 'errors.view'),
    attention: accounts ? attention : null,
  };
}
