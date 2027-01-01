'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/**
 * CR-042 (RULE-188): tab, search and page of a list that the browser loads itself live in the address. Changing them does not ask
 * the server for the page again (Next.js keeps `useSearchParams` in step with `history.replaceState`).
 */
export function useAddress(): [URLSearchParams, (changes: Record<string, string | null>) => void] {
  const params = useSearchParams();
  const change = useCallback((changes: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, []);
  return [params, change];
}
