/** The signed-in person in the open account, resolved from the session cookie on every request. */
export interface SessionUser {
  sessionId: string;
  userId: string;
  accountId: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  /**
   * CR-017 RULE-096 (amended by CR-018): the session was opened with a password that does not meet RULE-097; every
   * web request except the change-password steps, the own profile and sign-out answers `403 PASSWORD_CHANGE_REQUIRED`.
   */
  passwordChangeRequired?: boolean;
  /** CR-020 C2 (W-C2e): when this session ends if nothing else happens (the idle or the 12-hour limit). */
  endsAt?: Date;
  /** RULE-121: the open account is being deleted; its owner can only restore it, until this moment. */
  accountDeleteAfter?: Date | null;
  /** RULE-122: the login itself is being deleted; the session can only restore it, until this moment. */
  loginDeleteAfter?: Date | null;
}

/**
 * CR-020 C2b (RULE-105, TC-400): the signed-in login, whether or not it can open the account of its session. No account
 * (`role` null): the person left or was removed from the only one, or the account cannot be opened now. Only the
 * requests about the login itself accept it (`requireLogin`).
 */
export interface LoginUser extends Omit<SessionUser, 'accountId' | 'role'> {
  accountId: string | null;
  role: SessionUser['role'] | null;
}

/** Request metadata kept for the activity log and counters, in hashed or truncated form only. */
export interface RequestMeta {
  ipHash: string;
  userAgent: string | null;
}

export type ActivityEvent =
  | 'sign_in'
  | 'sign_in_failed'
  | 'lockout'
  | 'mfa_enrolled'
  | 'mfa_disabled'
  | 'mfa_backup_code_used'
  | 'mfa_backup_codes_created'
  | 'app_connected'
  | 'app_disconnected'
  | 'app_event_changed'
  | 'app_mail_sent'
  | 'sign_out'
  | 'key_added'
  | 'key_removed'
  | 'channel_linked'
  | 'channel_unlinked'
  | 'export_requested'
  | 'export_downloaded'
  | 'export_cancelled'
  | 'delete_everything'
  | 'settings_changed'
  | 'agent_deleted'
  | 'password_changed'
  | 'password_reset'
  | 'member_invited'
  | 'invitation_cancelled'
  | 'member_joined'
  | 'member_role_changed'
  | 'place_changed'
  | 'member_removed'
  | 'member_left'
  | 'ownership_offered'
  | 'ownership_offer_ended'
  | 'ownership_transferred'
  | 'account_deleted'
  | 'account_restored';

/** Activity-log metadata: identifiers and codes only, never content (NFR-008). */
export type ActivityMetadata = Record<string, string | number | boolean>;
