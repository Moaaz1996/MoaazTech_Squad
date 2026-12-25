import { recordError } from '@/lib/error-log';
import { digestReference } from '@/lib/error-reference';
import { isAppError } from '@/lib/errors';

import { container } from './container';

/** `/[locale]/(app)/knowledge/page` is the page `/knowledge`. The address itself, with its ids, is not kept. */
export function pageAction(routePath: string): string {
  const path = routePath
    .replace(/^\/app(?=\/)/, '')
    .replace(/\/(page|layout)$/, '')
    .split('/')
    .filter((part) => part && part !== '[locale]' && !/^\(.*\)$/.test(part))
    .join('/')
    .replaceAll('[', '{')
    .replaceAll(']', '}');
  return `page:/${path}`;
}

export async function recordPageError(error: unknown, routePath: string): Promise<void> {
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : '';
  const reference = digestReference(digest); // null: a redirect or "not found", which Next.js also throws
  if (!reference) return;
  try {
    container(); // the first error of a new server must find the log ready
  } catch {
    return;
  }
  await recordError({
    action: pageAction(routePath),
    code: isAppError(error) ? error.code : 'INTERNAL_ERROR',
    httpStatus: isAppError(error) ? error.status : 500,
    reference,
  });
}
