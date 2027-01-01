'use client';

import { useCallback, useState } from 'react';

import { ROWS_COOKIE, serializeRowsCookie, type Rows } from '@/lib/rows';

/** RULE-198: the chosen number of rows of a list; a change is remembered in this browser. */
export function useRows(list: string, initial: Rows): [Rows, (rows: Rows) => void] {
  const [rows, setRows] = useState(initial);
  const choose = useCallback(
    (next: Rows) => {
      const kept = document.cookie.split('; ').find((c) => c.startsWith(`${ROWS_COOKIE}=`));
      document.cookie = serializeRowsCookie(kept?.slice(ROWS_COOKIE.length + 1), list, next, {
        secure: window.location.protocol === 'https:',
      });
      setRows(next);
    },
    [list],
  );
  return [rows, choose];
}
