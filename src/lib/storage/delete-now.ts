import { AppError } from '@/lib/errors';

import type { ObjectStore } from './object-store';

/**
 * RULE-181, EC-366: the files of an item that is deleted for good at once. All of them have to be gone before its rows are deleted, so an
 * error leaves the item in the Trash, where the person can try again (deleting a file twice is no error).
 */
export async function deleteNow(store: ObjectStore | null, keys: readonly string[]): Promise<void> {
  if (keys.length === 0) return;
  if (!store) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'File storage is not configured.' });
  for (let i = 0; i < keys.length; i += 10) {
    const done = await Promise.allSettled(keys.slice(i, i + 10).map((key) => store.delete(key)));
    if (done.some((d) => d.status === 'rejected'))
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'The file storage did not answer. Try again.' });
  }
}
