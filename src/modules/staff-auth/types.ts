import type { Locale } from '@/lib/i18n/config';

export const STAFF_ROLES = ['platform_owner', 'account_manager', 'operations'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** The closed list (ADR-027 §1). There is no permission for customers' content or knowledge (RULE-130). */
export const STAFF_PERMISSIONS = [
  'accounts.view',
  'members.view',
  'usage.view',
  'errors.view',
  'accounts.state',
  'accounts.limits',
  'accounts.agents',
  'catalogue.manage',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];
/** What only the platform owner may do; no permission gives it to anybody else (RULE-115). */
export type PlatformOwnerAction =
  | 'settings.change'
  | 'platform_ai.view'
  | 'platform_ai.change'
  | 'plan.change'
  | 'catalogue.publish'
  | 'catalogue.reject'
  | 'catalogue.change'
  | 'catalogue.delete'
  | 'catalogue.accounts'
  | 'catalogue.knowledge_withdraw';

/** The signed-in staff member of one request, read again from the database every time (ADR-038 §3). */
export interface StaffUser {
  sessionId: string;
  staffId: string;
  email: string;
  role: StaffRole;
  /** Empty for the platform owner (implicit). */
  permissions: StaffPermission[];
  /** The role AND the configured staff id (RULE-115): a wrong row alone gives no owner power. */
  isPlatformOwner: boolean;
  /** Until the authenticator app is set up: only the set-up steps work (RULE-134). */
  enrolmentOnly: boolean;
  signedInWithBackupCode: boolean;
  expiresAt: Date;
}

export function staffCan(user: StaffUser, permission: StaffPermission): boolean {
  if (user.enrolmentOnly) return false;
  if (user.role === 'platform_owner') return user.isPlatformOwner;
  return user.permissions.includes(permission);
}

export type StaffCodeMethod = 'totp' | 'backup_code';

export type StaffAuditAction =
  | 'staff.sign_in'
  | 'staff.setup_done'
  | 'staff.app_enrolled'
  | 'staff.app_replaced'
  | 'staff.backup_code_used'
  | 'staff.backup_codes_created'
  | 'permission.refused';

export interface BackupCodeSet {
  codes: string[];
  createdAt: string;
}

/** What a request brings along for the session row, the mails and the audit log. */
export interface StaffRequestMeta {
  ipHash: string;
  userAgent: string | null;
  requestId: string;
  /** The language of the portal page; staff mails use it. */
  locale: Locale;
}

/** Security alerts to the staff member's own address: no code, no link. */
export type StaffAlert = 'locked' | 'backupCodeUsed' | 'backupCodesCreated' | 'appReplaced';
