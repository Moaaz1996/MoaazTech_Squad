'use client';

import { LINK } from './ui/field';
import { useSignOut } from './use-sign-out';

/** CR-017 RULE-096: Sign out is the one other action of the forced-change screen (API-006 stays allowed). */
export function ForcedChangeSignOut({ label }: { label: string }) {
  const signOut = useSignOut();
  return (
    <button type="button" className={LINK} onClick={() => void signOut()} data-testid="forced-sign-out">
      {label}
    </button>
  );
}
