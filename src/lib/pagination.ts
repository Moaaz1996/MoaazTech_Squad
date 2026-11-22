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
