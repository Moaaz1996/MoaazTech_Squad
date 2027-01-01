import { z } from 'zod';

import { AppError } from './errors';

/**
 * Opaque cursors for `nextCursor` / `cursor` (openapi.yaml Cursor parameter): base64url JSON. The content is
 * a position, never data; a cursor that does not decode is a validation error on the `cursor` field.
 */
export function encodeCursor(position: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(position), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }] });
}

/** Decodes a cursor holding one positive integer under `key`. */
export function decodeIntCursor(cursor: string | undefined, key: string): number | null {
  if (cursor === undefined) return null;
  const value = decodeCursor(cursor)[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
    });
  }
  return value;
}

/** RULE-188: the numbered page of a list that the person asks for (`page`, from 1); not together with a cursor. */
export const pageNumberSchema = z.coerce.number().int().min(1).max(1_000_000).optional();

export { pagingOf, type Paging } from './page-numbers';

/** A list is read by page number or by cursor. */
export function refuseBoth(query: { page?: number; cursor?: string }): void {
  if (query.page !== undefined && query.cursor !== undefined)
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'page', message: 'Use page or cursor, not both.' }],
    });
}
