import { z } from 'zod';

/** Organization names (RULE-101, EC-222): 2..80 characters after trimming, any script; shared by forms and server. */
export const ORGANIZATION_NAME_MIN = 2;
export const ORGANIZATION_NAME_MAX = 80;

/** Characters nobody can see or that would reorder the text around the name (EC-222). */
const INVISIBLE = /[\p{Cc}\p{Zl}\p{Zp}\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/gu;

/** NFC, invisible characters removed, runs of white space collapsed, trimmed. */
export function normaliseOrganizationName(value: string): string {
  return value.normalize('NFC').replace(/\s+/gu, ' ').replace(INVISIBLE, '').trim();
}

export function organizationNameProblem(value: string): 'required' | 'too_short' | 'too_long' | null {
  const length = [...normaliseOrganizationName(value)].length;
  if (length === 0) return 'required';
  if (length < ORGANIZATION_NAME_MIN) return 'too_short';
  return length > ORGANIZATION_NAME_MAX ? 'too_long' : null;
}

export const organizationNameSchema = z
  .string()
  .max(400)
  .transform(normaliseOrganizationName)
  .pipe(
    z
      .string()
      .refine((v) => organizationNameProblem(v) === null)
      .refine((v) => /[\p{L}\p{N}]/u.test(v)),
  );
