import type { Locale } from '@/lib/i18n/config';
import type { StaffCall } from '@/modules/staff';
import {
  staffCan,
  type PlatformOwnerAction,
  type StaffPermission,
  type StaffUser,
} from '@/modules/staff-auth';

import { container } from './container';
import { requireStaffPage } from './staff';

export interface StaffPage {
  user: StaffUser;
  call: StaffCall;
}

/**
 * A page of the portal that shows customers' account data: the permission is checked on the server for every request and a
 * refusal goes to the audit log, as for the API (RULE-115). Null: the page says that the person may not see it.
 */
export async function staffPage(locale: Locale, permission: StaffPermission): Promise<StaffPage | null> {
  const user = await requireStaffPage(locale);
  const requestId = crypto.randomUUID();
  if (!staffCan(user, permission)) {
    await container().staffAuth.recordRefusal(user, permission, requestId);
    return null;
  }
  return { user, call: { staffId: user.staffId, requestId, locale } };
}

/** The same for a page of the platform owner alone; no permission opens it to anybody else (RULE-115). */
export async function platformOwnerPage(
  locale: Locale,
  action: PlatformOwnerAction,
): Promise<StaffPage | null> {
  const user = await requireStaffPage(locale);
  const requestId = crypto.randomUUID();
  if (!user.isPlatformOwner) {
    await container().staffAuth.recordRefusal(user, action, requestId);
    return null;
  }
  return { user, call: { staffId: user.staffId, requestId, locale } };
}
