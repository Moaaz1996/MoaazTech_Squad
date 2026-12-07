import type { z } from 'zod';

import { AppError, type FieldError } from './errors';
import type { Locale } from './i18n/config';
import { messagesFor } from './i18n/messages';
import { readTextCapped } from './request';

/** Default JSON body cap for API requests. Large files never pass through the API (api-documentation.md §1). */
export const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

type ValidationMessageKey = keyof ReturnType<typeof messagesFor>['validation'];

function messageKeyFor(issue: z.core.$ZodIssue): ValidationMessageKey {
  switch (issue.code) {
    case 'invalid_type':
      return issue.input === undefined ? 'required' : 'invalidType';
    case 'too_small':
      return 'tooSmall';
    case 'too_big':
      return 'tooBig';
    case 'invalid_format':
      return 'invalidFormat';
    case 'invalid_value':
      return 'invalidValue';
    case 'unrecognized_keys':
      return 'unrecognizedKeys';
    default:
      return 'invalid';
  }
}

function fieldPath(path: readonly PropertyKey[]): string {
  return path.length === 0 ? '(root)' : path.map((part) => String(part)).join('.');
}

/** Converts Zod issues into localised field errors. Messages never echo the submitted value. */
export function toFieldErrors(error: z.ZodError, locale: Locale): FieldError[] {
  const texts = messagesFor(locale).validation;
  return error.issues.flatMap((issue) => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        field: fieldPath([...issue.path, key]),
        message: texts.unrecognizedKeys,
      }));
    }
    return [{ field: fieldPath(issue.path), message: texts[messageKeyFor(issue)] }];
  });
}

/** Parses `input` with `schema` or throws AppError VALIDATION_FAILED with field errors. */
export function parseWith<S extends z.ZodType>(schema: S, input: unknown, locale: Locale): z.output<S> {
  // reportInput lets us tell "missing" from "wrong type"; the input itself is never copied into messages.
  const result = schema.safeParse(input, { reportInput: true });
  if (!result.success) {
    throw new AppError('VALIDATION_FAILED', { fieldErrors: toFieldErrors(result.error, locale) });
  }
  return result.data;
}

export interface JsonBodyOptions {
  locale: Locale;
  maxBytes?: number;
}

/**
 * Reads and validates a JSON request body at the HTTP boundary.
 * Too large → PAYLOAD_TOO_LARGE; not JSON → VALIDATION_FAILED; schema mismatch → VALIDATION_FAILED.
 */
export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  options: JsonBodyOptions,
): Promise<z.output<S>> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BODY_BYTES;
  const raw = await readTextCapped(request, maxBytes);
  if (raw === null) throw new AppError('PAYLOAD_TOO_LARGE');

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: '(body)', message: messagesFor(options.locale).validation.invalidJson }],
    });
  }
  return parseWith(schema, json, options.locale);
}

/**
 * The search parameters as an object for a schema: every name in `arrays` becomes an array of all its values
 * (`?event=a&event=b`, openapi `style: form, explode: true`); other names keep their last value.
 */
export function searchParamsObject(url: URL, arrays: readonly string[]): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = Object.fromEntries(url.searchParams.entries());
  for (const name of arrays) if (url.searchParams.has(name)) out[name] = url.searchParams.getAll(name);
  return out;
}

/** Validates URL query parameters (single values; repeated keys keep the last value). */
export function parseSearchParams<S extends z.ZodType>(url: URL, schema: S, locale: Locale): z.output<S> {
  return parseWith(schema, Object.fromEntries(url.searchParams.entries()), locale);
}
