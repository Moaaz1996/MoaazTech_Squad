import { z } from 'zod';

import { AppError } from '@/lib/errors';
import { decodeCursor } from '@/lib/pagination';

/** A database timestamp as text, with its microseconds. */
export const instant = z
  .string()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/)
  .refine((text) => !Number.isNaN(Date.parse(text.slice(0, 19).replace(' ', 'T'))));

/** The position in a cursor; null without a cursor. */
export function readCursor<T extends z.ZodType>(schema: T, cursor: string | undefined): z.output<T> | null {
  if (cursor === undefined) return null;
  const parsed = schema.safeParse(decodeCursor(cursor));
  if (parsed.success) return parsed.data;
  throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }] });
}
