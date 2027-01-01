import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';

/** One request of API-276: small, so that it stays short also with many files. */
const GROUP = 20;

interface TrashKey {
  type: string;
  id: string;
}

const keyOf = (item: TrashKey) => `${item.type}:${item.id}`;

/** RULE-183: everything that is in the Trash now, or only the items of one kind (RULE-186). */
export async function readTrash<T extends TrashKey>(
  locale: Locale,
  type?: string,
): Promise<{ items: T[]; error: string | null }> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '100' });
    if (type) query.set('type', type);
    if (cursor) query.set('cursor', cursor);
    const res = await api<{ items: T[]; nextCursor: string | null }>(locale, `/trash?${query.toString()}`);
    if (!res.ok) return { items, error: res.problem.title };
    items.push(...res.data.items);
    cursor = res.data.nextCursor;
  } while (cursor !== null);
  return { items, error: null };
}

/** API-276, group by group. `failed`: still in the Trash, can be tried again (EC-371); `error`: the rest was not tried. */
export async function deleteFromTrash<T extends TrashKey>(
  locale: Locale,
  items: T[],
  onProgress?: (done: number) => void,
): Promise<{ deleted: number; failed: T[]; error: string | null }> {
  const failed: T[] = [];
  let deleted = 0;
  for (let i = 0; i < items.length; i += GROUP) {
    onProgress?.(i);
    const group = items.slice(i, i + GROUP);
    const res = await api<{ deleted: number; results: (TrashKey & { status: string })[] }>(
      locale,
      '/trash/delete',
      { method: 'POST', body: { items: group.map(({ type, id }) => ({ type, id })) } },
    );
    if (!res.ok) return { deleted, failed, error: res.problem.title };
    deleted += res.data.deleted;
    const kept = new Set(res.data.results.filter((r) => r.status === 'failed').map(keyOf));
    failed.push(...group.filter((item) => kept.has(keyOf(item))));
  }
  return { deleted, failed, error: null };
}
