'use client';

import { useSyncExternalStore } from 'react';

/**
 * CR-020 C2b (US-107, SEC-077 b): the invitation a person came with, for the sign-in and sign-up pages of this tab. The
 * token of the link is a secret, so it is never part of another address: it stays in the tab until it was used.
 */
export interface RememberedInvitation {
  token: string;
  organization: string;
}

const KEY = 'msq_invitation';

/** The same text gives the same object, as `useSyncExternalStore` needs it. */
let memory: { text: string; value: RememberedInvitation } | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The invitation of this tab, or null (always null while the server renders). */
export function useRememberedInvitation(): RememberedInvitation | null {
  return useSyncExternalStore(subscribe, rememberedInvitation, () => null);
}

export function rememberInvitation(value: RememberedInvitation): void {
  const text = JSON.stringify(value);
  memory = { text, value };
  try {
    window.sessionStorage.setItem(KEY, text);
  } catch {
    // storage blocked: remembered until this tab is loaded again
  }
}

function rememberedInvitation(): RememberedInvitation | null {
  let text: string | null = null;
  try {
    text = window.sessionStorage.getItem(KEY);
  } catch {
    // storage blocked
  }
  if (!text || text === memory?.text) return memory?.value ?? null;
  try {
    const value = JSON.parse(text) as Partial<RememberedInvitation>;
    if (typeof value.token !== 'string' || typeof value.organization !== 'string') return null;
    memory = { text, value: { token: value.token, organization: value.organization } };
    return memory.value;
  } catch {
    return null;
  }
}

export function forgetInvitation(): void {
  memory = null;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked
  }
  for (const listener of listeners) listener();
}
