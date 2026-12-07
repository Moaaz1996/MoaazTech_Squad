'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useTransition } from 'react';

import { usePathname, useRouter } from '@/lib/i18n/navigation';

/**
 * CR-012 (FR-105, design-system.md §8.2): sort and filters are kept in the page address. Returns a function that
 * sets or removes search parameters and replaces the address (no new history entry, no scroll), so the server page
 * renders the new view; `pending` is true while it loads (the old view stays, slightly faded).
 */
export function useQueryUpdate(): {
  update: (changes: Record<string, string | readonly string[] | null>) => void;
  pending: boolean;
  params: URLSearchParams;
} {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [pending, startTransition] = useTransition();
  const update = useCallback(
    (changes: Record<string, string | readonly string[] | null>) => {
      const next = new URLSearchParams(current.toString());
      for (const [key, value] of Object.entries(changes)) {
        next.delete(key);
        if (value === null) continue;
        for (const v of typeof value === 'string' ? [value] : value) if (v !== '') next.append(key, v);
      }
      const query = next.toString();
      startTransition(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    },
    [current, pathname, router],
  );
  return { update, pending, params: new URLSearchParams(current.toString()) };
}
