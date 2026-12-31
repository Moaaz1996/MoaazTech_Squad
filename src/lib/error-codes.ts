/**
 * Stable HTTP error codes from api-documentation.md §2. Codes never change; titles are localised in
 * messages/{ar,en}.json under `errors.<CODE>`.
 */
export const ERROR_DEFINITIONS = {
  VALIDATION_FAILED: { status: 400 },
  UNAUTHENTICATED: { status: 401, rule: 'RULE-065' },
  SESSION_IDLE_TIMEOUT: { status: 401, rule: 'RULE-065' },
  INVALID_CREDENTIALS: { status: 401, rule: 'RULE-066' },
  MFA_CODE_INVALID: { status: 401, rule: 'RULE-065' },
  WEBHOOK_SIGNATURE_INVALID: { status: 401, rule: 'RULE-042' },
  FORBIDDEN: { status: 403 },
  REAUTH_REQUIRED: { status: 403, rule: 'RULE-062' },
  CSRF_CHECK_FAILED: { status: 403 },
  /** CR-017 (RULE-096, amended by CR-018): the session's password does not meet RULE-097; only the change is allowed. */
  PASSWORD_CHANGE_REQUIRED: { status: 403, rule: 'RULE-096' },
  /** CR-020 C1 (EC-185): the session's account is no longer one the user belongs to. */
  MEMBERSHIP_ENDED: { status: 403, rule: 'RULE-109' },
  /** CR-020 C1 account state guard (ADR-032): the account is not active yet; reading, export and security work. */
  ACCOUNT_READ_ONLY: { status: 403, rule: 'RULE-119' },
  ACCOUNT_DEACTIVATED: { status: 403, rule: 'RULE-123' },
  /** CR-020 C3 (EC-211): the person cannot sign in; said only after the right password. */
  LOGIN_DEACTIVATED: { status: 403, rule: 'RULE-123' },
  /** CR-020 C7: a session of a login that is being deleted can only restore it. */
  LOGIN_DELETING: { status: 403, rule: 'RULE-122' },
  ACCOUNT_DELETING: { status: 403, rule: 'RULE-121' },
  /** CR-020 C3 (RULE-132): the account is active, but its trial or plan has ended (or it never had one). */
  SUBSCRIPTION_INACTIVE: { status: 403, rule: 'RULE-132' },
  /** CR-020 C3 (RULE-134, EC-241): a staff member whose authenticator app is not set up yet. */
  AUTHENTICATOR_APP_REQUIRED: { status: 403, rule: 'RULE-134' },
  /** CR-020 C2b (EC-188): signed in with another address than the invited one. */
  INVITATION_EMAIL_MISMATCH: { status: 403, rule: 'RULE-108' },
  NOT_FOUND: { status: 404 },
  CONFLICT: { status: 409 },
  /** CR-035 (RULE-154, EC-300): the plan, the team or the platform does not include this app now. */
  APP_LINK_UNAVAILABLE: { status: 409, rule: 'RULE-154' },
  /** CR-035 (EC-292): the access at the provider has ended. */
  APP_RECONNECT_NEEDED: { status: 409, rule: 'RULE-149' },
  /** CR-035 (EC-295): the file is not at the provider any more, or it belongs to another account there. */
  APP_FILE_NOT_FOUND: { status: 409, rule: 'RULE-150' },
  /** CR-020 C3 (EC-206): nobody changes, removes or resets the platform owner in the portal. */
  PLATFORM_OWNER_PROTECTED: { status: 409, rule: 'RULE-115' },
  IDEMPOTENCY_KEY_REUSED: { status: 409 },
  /** CR-027 (EC-316, EC-318): the plan has no price for the period, or costs something else than what was shown. */
  PRICE_MISSING: { status: 409, rule: 'RULE-159' },
  PRICE_CHANGED: { status: 409, rule: 'RULE-160' },
  /** CR-020 C1 (EC-184): `X-Account-Id` differs from the session's active account (a stale tab). */
  ACCOUNT_SWITCHED: { status: 409, rule: 'RULE-105' },
  /** CR-020 C2 (EC-171): the login already has its one individual account. */
  INDIVIDUAL_ACCOUNT_EXISTS: { status: 409, rule: 'RULE-100' },
  /** CR-020 C2b, members and invitations (EC-186, EC-192..EC-194). */
  ALREADY_MEMBER: { status: 409, rule: 'RULE-108' },
  /** CR-021 (EC-263): one team per person. */
  TEAM_ALREADY_OWNED: { status: 409, rule: 'RULE-138' },
  INVITATION_PENDING: { status: 409, rule: 'RULE-108' },
  OWNER_PROTECTED: { status: 409, rule: 'RULE-110' },
  OWNER_MUST_TRANSFER: { status: 409, rule: 'RULE-110' },
  /** CR-020 C7 (EC-214): the login owns an organization, also one that is being deleted. */
  OWNS_ORGANIZATION: { status: 409, rule: 'RULE-122' },
  TRANSFER_PENDING: { status: 409, rule: 'RULE-110' },
  /** CR-018 (RULE-099, EC-167): an earlier password save of this person is still being checked. */
  PASSWORD_SAVE_PENDING: { status: 409, rule: 'RULE-099' },
  CONFIRMATION_REQUIRED: { status: 409, rule: 'RULE-003' },
  TURN_NOT_RUNNING: { status: 409, rule: 'RULE-004' },
  AGENT_NAME_TAKEN: { status: 409, rule: 'RULE-006' },
  /** ENH-005 (DEV-104, next CR): a live document already has this file name. */
  DOCUMENT_NAME_EXISTS: { status: 409 },
  KB_DUPLICATE_OR_CONFLICT: { status: 409, rule: 'RULE-020' },
  PROPOSAL_ALREADY_DECIDED: { status: 409, rule: 'RULE-025' },
  /** CR-023 (EC-281): a training file of the draft is not read yet. */
  KNOWLEDGE_NOT_READY: { status: 409, rule: 'RULE-147' },
  EXPORT_IN_PROGRESS: { status: 409, rule: 'RULE-063' },
  NO_AI_CONNECTION: { status: 409, rule: 'RULE-049' },
  NO_SPEECH_CONNECTION: { status: 409, rule: 'RULE-049' },
  GONE: { status: 410, rule: 'RULE-064' },
  /** CR-020 C2b (EC-187, EC-191): expired, cancelled, sent again or used. */
  INVITATION_INVALID: { status: 410, rule: 'RULE-108' },
  PROPOSAL_EXPIRED: { status: 410, rule: 'RULE-024' },
  PAYLOAD_TOO_LARGE: { status: 413 },
  MESSAGE_EMPTY: { status: 422, rule: 'RULE-009' },
  MESSAGE_TOO_LONG: { status: 422, rule: 'RULE-009' },
  ROUTING_PICKER_REQUIRED: { status: 422, rule: 'RULE-002' },
  NO_VALID_ADDRESSEE: { status: 422, rule: 'RULE-005' },
  AGENT_LIMIT_REACHED: { status: 422, rule: 'RULE-067' },
  AGENT_DISABLED: { status: 422, rule: 'RULE-068' },
  BUILTIN_AGENT_NOT_DELETABLE: { status: 422, rule: 'RULE-067' },
  COORDINATOR_NOT_AVAILABLE: { status: 403, rule: 'RULE-148' },
  /** CR-021 (EC-259): the AI tokens of the month are used, by this person only. */
  TOKEN_LIMIT_REACHED: { status: 403, rule: 'RULE-139' },
  COORDINATOR_CANNOT_BE_DISABLED: { status: 422, rule: 'RULE-067' },
  INSTRUCTIONS_TOO_LONG: { status: 422, rule: 'RULE-047' },
  KB_TRANSFER_TARGET_INVALID: { status: 422, rule: 'RULE-017' },
  /** CR-012 (RULE-080, EC-084): more than 10 pinned conversations; raised by the `thread_pinned_limit` trigger. */
  PIN_LIMIT_REACHED: { status: 422, rule: 'RULE-080' },
  FILE_TOO_LARGE: { status: 422, rule: 'RULE-011' },
  TOO_MANY_FILES: { status: 422, rule: 'RULE-011' },
  FILE_TYPE_NOT_ALLOWED: { status: 422, rule: 'RULE-011' },
  /** CR-023 (RULE-147): 100 training items or 200 MB in one version. */
  KNOWLEDGE_LIMIT_REACHED: { status: 422, rule: 'RULE-147' },
  TASK_LIMIT_REACHED: { status: 422, rule: 'RULE-026' },
  SCHEDULE_INVALID: { status: 422, rule: 'RULE-026' },
  REMINDER_IN_PAST: { status: 422, rule: 'RULE-030' },
  CONSENT_REQUIRED: { status: 422, rule: 'RULE-033' },
  MEETING_LIMIT_REACHED: { status: 422, rule: 'RULE-034' },
  /** CR-037 (EC-360): no room for the video in the storage of the plan; the sound goes on. */
  STORAGE_FULL: { status: 422, rule: 'RULE-176' },
  VOICE_TOO_LONG: { status: 422, rule: 'RULE-010' },
  SPEECH_NOT_RECOGNISED: { status: 422, rule: 'RULE-010' },
  AI_KEY_REJECTED: { status: 422, rule: 'RULE-051' },
  AI_OUT_OF_CREDIT: { status: 422, rule: 'RULE-051' },
  CHANNEL_NOT_LINKED: { status: 422, rule: 'RULE-038' },
  DELETE_CONFIRMATION_MISMATCH: { status: 422, rule: 'RULE-062' },
  /** CR-017 (RULE-092; CR-018 RULE-097): the new password breaks the policy; `reasons` lists every failed rule. */
  PASSWORD_TOO_WEAK: { status: 422, rule: 'RULE-097' },
  /** CR-020 C2 (ADR-039 §1): the sign-up bot check (Cloudflare Turnstile) did not pass. */
  BOT_CHECK_FAILED: { status: 422, rule: 'RULE-101' },
  /** CR-020 C3 (RULE-117): every change a staff member makes needs a reason. */
  REASON_REQUIRED: { status: 422, rule: 'RULE-117' },
  WEB_SEARCH_MODE_UNSUPPORTED: { status: 422, rule: 'RULE-131' },
  /** CR-032 (EC-331): an entry with a password, code, key, card or bank number. */
  MEMORY_NOT_ALLOWED: { status: 422, rule: 'RULE-165' },
  SEAT_LIMIT_REACHED: { status: 422, rule: 'RULE-124' },
  AUTH_LOCKED: { status: 423, rule: 'RULE-066' },
  TRANSFER_NOTICE_REQUIRED: { status: 428, rule: 'RULE-012' },
  RATE_LIMITED: { status: 429 },
  /** CR-020 C2b (EC-190): the invitations of one organization per UTC day. */
  INVITATION_LIMIT_REACHED: { status: 429, rule: 'RULE-108' },
  AI_RATE_LIMITED: { status: 429, rule: 'RULE-052' },
  /** CR-022 (RULE-143, EC-269): the agent tests of the platform per UTC day. */
  MAIL_LIMIT_REACHED: { status: 429, rule: 'RULE-153' },
  TEST_LIMIT_REACHED: { status: 429, rule: 'RULE-143' },
  INTERNAL_ERROR: { status: 500 },
  /** CR-020 C1 (ADR-022): a tenant query ran outside `withAccountContext()`; nothing was read (a bug guard). */
  TENANT_CONTEXT_MISSING: { status: 500, rule: 'NFR-032' },
  SERVICE_UNAVAILABLE: { status: 503 },
  /** CR-017 (RULE-090, EC-110): the e-mailed one-time code could not be sent; the code is unusable. */
  EMAIL_CODE_NOT_SENT: { status: 503, rule: 'RULE-090' },
  /** CR-018 (RULE-099; replaces the DEV-170 SERVICE_UNAVAILABLE): the new password was certainly not saved. */
  PASSWORD_NOT_SAVED: { status: 503, rule: 'RULE-099' },
} as const satisfies Record<string, { status: number; rule?: string }>;

export type ErrorCode = keyof typeof ERROR_DEFINITIONS;

export const ERROR_CODES = Object.keys(ERROR_DEFINITIONS) as ErrorCode[];

export function isErrorCode(value: string): value is ErrorCode {
  return Object.hasOwn(ERROR_DEFINITIONS, value);
}
