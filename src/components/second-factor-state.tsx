'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * CR-016 (RULE-088): whether the owner's second factor is on, for the re-authentication forms (they ask for a code
 * only while it is on). Read on the server by the signed-in layout and refreshed with `router.refresh()` after the
 * setting changes. Without a provider the forms assume "on" (the safe default). The server decides in any case:
 * this value only shapes the form.
 */
const SecondFactorContext = createContext(true);

export function SecondFactorProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <SecondFactorContext.Provider value={enabled}>{children}</SecondFactorContext.Provider>;
}

export function useSecondFactorEnabled(): boolean {
  return useContext(SecondFactorContext);
}
