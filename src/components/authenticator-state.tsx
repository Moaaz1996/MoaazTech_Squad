'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * CR-017 (RULE-089, RULE-091): whether the owner's authenticator app is on, for the re-authentication forms. With it
 * on they offer "E-mail me a code" and "Use my app"; with it off only the e-mailed code. A code is always needed.
 * Read on the server by the signed-in layout and refreshed with `router.refresh()` after the switch changes.
 * Without a provider the forms offer the e-mailed code only (always available). The server decides in any case:
 * this value only shapes the form.
 */
const AuthenticatorContext = createContext(false);

export function AuthenticatorProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <AuthenticatorContext.Provider value={enabled}>{children}</AuthenticatorContext.Provider>;
}

export function useAuthenticatorEnabled(): boolean {
  return useContext(AuthenticatorContext);
}
