'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { MemberRole } from '@/lib/account-role';

const Ctx = createContext<MemberRole>('owner');

/** CR-020 C2b (RULE-107): the person's role in the open account, for what a screen offers. The server decides. */
export function AccountRoleProvider({ role, children }: { role: MemberRole; children: ReactNode }) {
  return <Ctx.Provider value={role}>{children}</Ctx.Provider>;
}

export function useAccountRole(): MemberRole {
  return useContext(Ctx);
}

/** The owner and the admins manage agents, knowledge, AI connections and people; a member uses them. */
export function useIsAdmin(): boolean {
  return useContext(Ctx) !== 'member';
}
