'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { MemberRole } from '@/lib/account-role';

const Ctx = createContext<{ role: MemberRole; hasCoordinator: boolean }>({
  role: 'owner',
  hasCoordinator: true,
});

/**
 * What a screen offers in the open account; the server decides. CR-020 C2b (RULE-107): the person's role. CR-024
 * (RULE-148): whether the account chose the Coordinator.
 */
export function AccountRoleProvider({
  role,
  hasCoordinator = true,
  children,
}: {
  role: MemberRole;
  hasCoordinator?: boolean;
  children: ReactNode;
}) {
  return <Ctx.Provider value={{ role, hasCoordinator }}>{children}</Ctx.Provider>;
}

export function useAccountRole(): MemberRole {
  return useContext(Ctx).role;
}

/** The owner and the admins manage agents, knowledge, AI connections and people; a member uses them. */
export function useIsAdmin(): boolean {
  return useContext(Ctx).role !== 'member';
}

/** Without it there is no agenda, and there are no notes, tasks and reminders. */
export function useHasCoordinator(): boolean {
  return useContext(Ctx).hasCoordinator;
}
