export {
  AuthService,
  type AuthDeps,
  type EmailCodeSent,
  type NewSession,
  type SignInChallenge,
  type PasswordSaveResult,
  type SignInMethod,
} from './service';
export { SupabaseAuthProvider, type SupabaseAuthConfig } from './supabase-auth-provider';
export type { AuthAdmin, AuthFactor, AuthProvider, PasswordResult, PasswordUpdate } from './auth-provider';
export {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PwnedPasswordsCheck,
  meetsPasswordRules,
  passwordLength,
  passwordRuleReasons,
  type LeakedPasswordCheck,
  type PasswordReason,
} from './password-policy';
export {
  EMAIL_CODE_HOURLY_MAX,
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_TTL_MS,
  maskEmail,
  newEmailCode,
  sameCodeHash,
  type EmailCodePurpose,
  type SecurityCodeMail,
  type SecurityCodeMailer,
  type SecurityCodeMailResult,
  type ServiceMail,
  type SignUpNoticeMail,
} from './email-code';
export { SIGN_UP_ACTION, TurnstileBotCheck, type BotCheck } from './bot-check';
export { SignUpService, type FinishSignUp, type SignUpAccepted } from './sign-up';
export {
  createOwner,
  ownerPasswordProblems,
  seedAccountDefaults,
  seedPreferenceDefaults,
  NOTIFICATION_TYPES,
  type CreateOwnerInput,
} from './owner-setup';
export * from './schemas';
export type { ActivityEvent, ActivityMetadata, LoginUser, RequestMeta, SessionUser } from './types';
export {
  DISPLAY_NAME_MAX,
  displayNameProblem,
  displayNameSchema,
  normaliseDisplayName,
  updateMeSchema,
  type DisplayNameProblem,
  type UpdateMeInput,
} from './display-name';
