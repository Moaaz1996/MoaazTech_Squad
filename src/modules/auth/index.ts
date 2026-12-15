export {
  AuthService,
  type AuthDeps,
  type NewSession,
  type SignInChallenge,
  type SignInResult,
  type SignedInWithPassword,
} from './service';
export { SupabaseAuthProvider, type SupabaseAuthConfig } from './supabase-auth-provider';
export type { AuthAdmin, AuthFactor, AuthProvider, PasswordResult } from './auth-provider';
export { createOwner, seedAccountDefaults, NOTIFICATION_TYPES, type CreateOwnerInput } from './owner-setup';
export * from './schemas';
export type { ActivityEvent, ActivityMetadata, RequestMeta, SessionUser } from './types';
export {
  DISPLAY_NAME_MAX,
  displayNameProblem,
  displayNameSchema,
  normaliseDisplayName,
  updateMeSchema,
  type DisplayNameProblem,
  type UpdateMeInput,
} from './display-name';
