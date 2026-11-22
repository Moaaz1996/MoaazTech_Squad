import { describe, expect, it } from 'vitest';

import { decodeCursor, decodeIntCursor, encodeCursor } from './pagination';

describe('opaque cursors', () => {
  it('round-trip a position', () => {
    expect(decodeCursor(encodeCursor({ v: 7 }))).toEqual({ v: 7 });
    expect(decodeIntCursor(encodeCursor({ v: 7 }), 'v')).toBe(7);
    expect(decodeIntCursor(undefined, 'v')).toBeNull();
  });

  it.each([
    'not-base64-json',
    Buffer.from('[1]').toString('base64url'),
    encodeCursor({ v: 0 }),
    encodeCursor({ w: 3 }),
  ])('reject %s as VALIDATION_FAILED on the cursor field', (cursor) => {
    expect(() => decodeIntCursor(cursor, 'v')).toThrowError(
      expect.objectContaining({
        code: 'VALIDATION_FAILED',
        fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
      }),
    );
  });
});
