import type { Db } from './db/types';
import { one, toNumber } from './db/types';
import { AppError } from './errors';
import type { Clock } from './time/clock';

/**
 * Postgres token bucket (architecture.md §8.8, api-documentation.md §1 "Rate limits"). Each bucket holds up
 * to `limit` tokens and refills at `limit / windowSeconds` tokens per second. Keys never contain raw IPs or
 * e-mail addresses (use salted hashes or session ids).
 */
export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Limits from openapi.yaml `x-rate-limit`. */
export const RATE_LIMITS = {
  default: { limit: 120, windowSeconds: 60 },
  health: { limit: 60, windowSeconds: 60 },
  signIn: { limit: 10, windowSeconds: 60 },
  mfaVerify: { limit: 10, windowSeconds: 60 },
  reauth: { limit: 5, windowSeconds: 60 },
  authenticatorSwitch: { limit: 5, windowSeconds: 60 }, // API-117, API-118, API-119, API-220 (per session)
  backupCodeStatus: { limit: 30, windowSeconds: 60 }, // API-219 (per session)
  signInEmailCode: { limit: 10, windowSeconds: 60 }, // API-120 (CR-017, per IP; RULE-090 limits on top)
  emailCode: { limit: 5, windowSeconds: 60 }, // API-121 (CR-017, per session; RULE-090 limits on top)
  passwordChange: { limit: 5, windowSeconds: 60 }, // API-122, API-124 (CR-017 B3, per session)
  passwordReset: { limit: 10, windowSeconds: 60 }, // API-125..API-128 (CR-017 B3, per IP, P; RULE-090 limits on top)
  signUp: { limit: 10, windowSeconds: 60 }, // API-130 (CR-020, per IP), with the hourly limit below
  signUpHourly: { limit: 5, windowSeconds: 3600 }, // API-130 (CR-020, per IP, P)
  signUpAddress: { limit: 5, windowSeconds: 3600 }, // API-130 (RULE-090, per address hash, the same for every address)
  signUpResend: { limit: 1, windowSeconds: 60 }, // API-130 (RULE-090, per address hash: a new code after 60 s)
  signUpNotice: { limit: 1, windowSeconds: 3600 }, // EC-170: "someone tried to sign up", per address hash (P)
  signUpVerify: { limit: 10, windowSeconds: 60 }, // API-131 (CR-020, per IP)
  signUpCleanUp: { limit: 1, windowSeconds: 3600 }, // CR-020 C2: the hourly clean-up step of the job tick
  deletions: { limit: 1, windowSeconds: 3600 }, // RULE-121, RULE-122: the hourly look for deletions that are due
  trialReminders: { limit: 1, windowSeconds: 3600 }, // RULE-132: the hourly look for trials that end
  createAccount: { limit: 10, windowSeconds: 3600 }, // API-136 (CR-020, per session)
  switchAccount: { limit: 60, windowSeconds: 60 }, // API-137 (CR-020, per session)
  renameAccount: { limit: 20, windowSeconds: 60 }, // API-147 (CR-020, per session)
  members: { limit: 60, windowSeconds: 60 }, // API-148, API-152 (CR-020, per session)
  changeMember: { limit: 30, windowSeconds: 60 }, // API-149, API-150, API-155 (CR-020, per session)
  knowledgeSharing: { limit: 30, windowSeconds: 60 }, // API-163, API-164 (CR-026, per session)
  invite: { limit: 30, windowSeconds: 60 }, // API-153 (CR-020, per session; the daily limit is in the database)
  resendInvitation: { limit: 10, windowSeconds: 60 }, // API-154 (CR-020, per session)
  deleteAccount: { limit: 3, windowSeconds: 3600 }, // API-144, API-165 (per session)
  restoreAccount: { limit: 3, windowSeconds: 3600 }, // API-145, API-166 (per session)
  leaveAccount: { limit: 5, windowSeconds: 60 }, // API-151 (CR-020, per session)
  invitationPreview: { limit: 30, windowSeconds: 60 }, // API-139 (CR-020, per IP)
  acceptInvitation: { limit: 10, windowSeconds: 60 }, // API-140 (CR-020, per session)
  offerOwnership: { limit: 5, windowSeconds: 3600 }, // API-156 (CR-020, per session)
  acceptOwnership: { limit: 5, windowSeconds: 60 }, // API-157 (CR-020, per session)
  cancelOwnership: { limit: 10, windowSeconds: 60 }, // API-158 (CR-020, per session)
  // CR-020 C3, admin host: API-198..API-203, API-214..API-217, API-221, API-222 and the account pages.
  staffSignIn: { limit: 10, windowSeconds: 60 }, // per IP (the staff lockout counts on top, ADR-042 §4)
  staffSetupLink: { limit: 5, windowSeconds: 900 }, // API-214, per set-up link
  staffSecurity: { limit: 5, windowSeconds: 60 }, // API-201, 216, 217, 222, per staff session
  staffRead: { limit: 60, windowSeconds: 60 }, // API-167, 169, 170, 175, 176, 178, 203, 204, 226, 233, 234, 238, per staff session
  staffChange: { limit: 30, windowSeconds: 60 }, // API-172, 173, 177, 179, per staff session
  catalogueDraft: { limit: 20, windowSeconds: 60 }, // API-188..190, 192, per staff session
  catalogueDecision: { limit: 10, windowSeconds: 60 }, // API-191, 205, 206, 212, 213, 244, 246, per staff session
  catalogueKnowledge: { limit: 30, windowSeconds: 60 }, // API-241..243, per staff session
  agentTest: { limit: 20, windowSeconds: 60 }, // API-239, per staff session
  platformAi: { limit: 10, windowSeconds: 60 }, // API-235..237, per staff session
  staffKnowledgeStart: { limit: 20, windowSeconds: 3600 }, // API-174, per staff session
  staffPasswordReset: { limit: 5, windowSeconds: 60 }, // API-224, per IP (RULE-090 per address on top)
  staffInvite: { limit: 10, windowSeconds: 60 }, // API-181, 218, per staff session
  staffTeamChange: { limit: 20, windowSeconds: 60 }, // API-182, 183, per staff session
  platformSettings: { limit: 10, windowSeconds: 60 }, // API-227, per staff session
  passwordSaveStatus: { limit: 30, windowSeconds: 60 }, // API-129 (CR-018, per IP, P; the page asks every 10 s)
  aiKeyWrite: { limit: 10, windowSeconds: 60 },
  sendMessage: { limit: 30, windowSeconds: 60 }, // API-041
  realtimeToken: { limit: 30, windowSeconds: 60 }, // API-044
  uploadUrl: { limit: 30, windowSeconds: 60 }, // API-046
  parseReminder: { limit: 30, windowSeconds: 60 }, // API-069
  bulkRestore: { limit: 30, windowSeconds: 60 }, // API-115 (CR-012)
  bulkDelete: { limit: 120, windowSeconds: 60 }, // API-276 (CR-040): a long Trash is emptied in groups of 20
  exportReports: { limit: 20, windowSeconds: 60 }, // API-282 (CR-044)
  chunkUpload: { limit: 60, windowSeconds: 60 }, // API-084
  transcribe: { limit: 20, windowSeconds: 60 }, // API-093
  sendReportNow: { limit: 5, windowSeconds: 3600 }, // API-062
  linkCode: { limit: 5, windowSeconds: 600 }, // API-098
  telegramWebhook: { limit: 60, windowSeconds: 1 }, // API-100 (global)
  teamsWebhook: { limit: 60, windowSeconds: 1 }, // API-269 (global)
  exportRequest: { limit: 3, windowSeconds: 86_400 }, // API-102 (per account)
  cancelExport: { limit: 10, windowSeconds: 60 }, // API-116 (CR-016, per session)
  deleteEverything: { limit: 3, windowSeconds: 3600 }, // API-104
} as const satisfies Record<string, RateLimitRule>;

export async function consumeToken(
  db: Db,
  key: string,
  rule: RateLimitRule,
  clock: Clock,
): Promise<RateLimitResult> {
  const now = clock.now();
  const ratePerSecond = rule.limit / rule.windowSeconds;
  return db.transaction(async (tx) => {
    // Create the bucket full if missing, then lock it for this transaction.
    await tx.query(
      `insert into ops.rate_limit_bucket (key, tokens, refilled_at) values ($1, $2, $3) on conflict (key) do nothing`,
      [key, rule.limit, now],
    );
    const row = one(
      await tx.query<{ tokens: unknown; refilled_at: Date }>(
        `select tokens, refilled_at from ops.rate_limit_bucket where key = $1 for update`,
        [key],
      ),
    );
    const elapsed = Math.max(0, (now.getTime() - new Date(row.refilled_at).getTime()) / 1000);
    const available = Math.min(rule.limit, toNumber(row.tokens) + elapsed * ratePerSecond);
    const allowed = available >= 1;
    const remaining = allowed ? available - 1 : available;
    await tx.query(`update ops.rate_limit_bucket set tokens = $2, refilled_at = $3 where key = $1`, [
      key,
      remaining,
      now,
    ]);
    return {
      allowed,
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((1 - available) / ratePerSecond)),
    };
  });
}

/** Consumes one token or throws 429 RATE_LIMITED with Retry-After. */
export async function enforceRateLimit(
  db: Db,
  key: string,
  rule: RateLimitRule,
  clock: Clock,
): Promise<void> {
  const result = await consumeToken(db, key, rule, clock);
  if (!result.allowed) throw new AppError('RATE_LIMITED', { retryAfterSeconds: result.retryAfterSeconds });
}
