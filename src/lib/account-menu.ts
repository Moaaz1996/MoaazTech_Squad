/**
 * What a person sees about an account (RULE-119, RULE-132): `waiting` was never activated, `plan_ended` is active but its
 * trial or plan is over.
 */
export type AccountStatus = 'active' | 'waiting' | 'read_only' | 'plan_ended' | 'deactivated' | 'deleting';

/** One line of the account list in the profile menu (US-105), ready to show. */
export interface AccountMenuItem {
  accountId: string;
  /** Null for the individual account: the menu shows "My account". */
  name: string | null;
  role: 'owner' | 'admin' | 'member';
  status: AccountStatus;
  /** Only for organizations with the same name (EC-223): when each was created. */
  created: string | null;
}

/** What the list needs of `AccountSummary` (API-135). */
export interface AccountMenuSource extends Omit<AccountMenuItem, 'created' | 'status'> {
  state: 'read_only' | 'active' | 'deactivated' | 'deleting';
  subscription: { status: string; live: boolean };
  type: 'individual' | 'organization';
  createdAt: string;
}

export function accountStatus({
  state,
  subscription,
}: Pick<AccountMenuSource, 'state' | 'subscription'>): AccountStatus {
  if (state === 'active') return subscription.live ? 'active' : 'plan_ended';
  return state === 'read_only' && subscription.status === 'none' ? 'waiting' : state;
}

/** Everything works in it. */
export function isUsable(status: AccountStatus): status is 'active' {
  return status === 'active';
}

/** The account list of the menu; `format` prints a creation date in the person's language. */
export function accountMenuItems(
  accounts: readonly AccountMenuSource[],
  format: (iso: string) => string,
): AccountMenuItem[] {
  const names = accounts.map((a) => a.name?.toLocaleLowerCase());
  return accounts.map((a, i) => ({
    accountId: a.accountId,
    name: a.type === 'organization' ? a.name : null,
    role: a.role,
    status: accountStatus(a),
    created: a.name && names.some((n, j) => j !== i && n === names[i]) ? format(a.createdAt) : null,
  }));
}
