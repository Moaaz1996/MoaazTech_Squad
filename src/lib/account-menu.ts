/** One line of the account list in the profile menu (US-105), ready to show. */
export interface AccountMenuItem {
  accountId: string;
  /** Null for the individual account: the menu shows "My account". */
  name: string | null;
  role: 'owner' | 'admin' | 'member';
  state: 'read_only' | 'active' | 'deactivated' | 'deleting';
  /** Only for organizations with the same name (EC-223): when each was created. */
  created: string | null;
}

/** What the list needs of `AccountSummary` (API-135). */
export interface AccountMenuSource extends Omit<AccountMenuItem, 'created'> {
  type: 'individual' | 'organization';
  createdAt: string;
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
    state: a.state,
    created: a.name && names.some((n, j) => j !== i && n === names[i]) ? format(a.createdAt) : null,
  }));
}
