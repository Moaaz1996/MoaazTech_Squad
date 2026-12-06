import { z } from 'zod';

import {
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_RAW_MAX,
  displayNameProblem,
  normaliseDisplayName,
} from '@/lib/display-name';

export {
  DISPLAY_NAME_MAX,
  displayNameProblem,
  normaliseDisplayName,
  type DisplayNameProblem,
} from '@/lib/display-name';

/** API-113 field: string or null in, the stored value (normalised name or null) out. */
export const displayNameSchema = z
  .string()
  .max(DISPLAY_NAME_RAW_MAX)
  .nullable()
  .transform((raw, ctx) => {
    const name = normaliseDisplayName(raw);
    if (name === null) return null;
    const problem = displayNameProblem(name);
    if (problem === 'tooLong') {
      ctx.addIssue({
        code: 'too_big',
        maximum: DISPLAY_NAME_MAX,
        origin: 'string',
        inclusive: true,
        input: raw,
      });
      return z.NEVER;
    }
    if (problem === 'invalidCharacters') {
      ctx.addIssue({ code: 'invalid_format', format: 'regex', input: raw ?? undefined });
      return z.NEVER;
    }
    return name;
  });

/** API-113 UpdateMeRequest. */
export const updateMeSchema = z.strictObject({ displayName: displayNameSchema });
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
