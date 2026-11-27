import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parse } from 'yaml';

/**
 * Small structural validator for responses against openapi.yaml component schemas: types (incl. nullable
 * type arrays), required members, unknown members, enums, $ref, oneOf, arrays. Enough to catch contract
 * drift in tests without adding a JSON-schema dependency.
 */
type Schema = {
  $ref?: string;
  type?: string | string[];
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
  items?: Schema;
  enum?: unknown[];
  oneOf?: Schema[];
  minItems?: number;
  maxItems?: number;
};

const spec = parse(
  readFileSync(path.resolve(import.meta.dirname, '../../docs/04-design/openapi.yaml'), 'utf8'),
) as {
  components: { schemas: Record<string, Schema> };
};

/**
 * Members added by phase 05 that the end-of-phase change request CR-005 adds to openapi.yaml (owner decision
 * 2026-11-22: design deviations are collected into one CR). Listed here so responses are still checked against
 * the contract plus exactly these additions; the contract test fails once openapi.yaml has them, so this list is
 * removed when CR-005 is merged. openapi.yaml itself is not edited by phase 05.
 */
export const PENDING_CR_005: { schema: string; path: string[]; member: string; definition: Schema }[] = [
  // DEV-88 (owner decision DEV-59 option b): who owns a task.
  { schema: 'Task', path: [], member: 'assignee', definition: { type: ['string', 'null'] } },
  {
    schema: 'Agenda',
    path: ['properties', 'items', 'items'],
    member: 'assignee',
    definition: { type: ['string', 'null'] },
  },
  // DEV-91 (TD-033): speech models are priced per audio minute.
  {
    schema: 'ModelPriceTable',
    path: ['properties', 'items', 'items'],
    member: 'microsUsdPerAudioMinute',
    definition: { type: 'integer' },
  },
];
/** DEV-23 / DEV-93: `agent_deleted` is an activity log event (owner decision OQ-5). */
export const PENDING_CR_005_ACTIVITY_EVENTS = ['agent_deleted'];

function applyPendingChanges(): void {
  for (const change of PENDING_CR_005) {
    let target = spec.components.schemas[change.schema]!;
    for (const step of change.path) target = (target as Record<string, Schema>)[step]!;
    target.properties = { ...target.properties, [change.member]: change.definition };
  }
  const event = spec.components.schemas.ActivityLogEntry!.properties!.event!;
  event.enum = [...(event.enum ?? []), ...PENDING_CR_005_ACTIVITY_EVENTS];
}
applyPendingChanges();

function resolve(schema: Schema): Schema {
  return schema.$ref ? spec.components.schemas[schema.$ref.split('/').pop()!]! : schema;
}

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function check(schema: Schema, value: unknown, at: string, errors: string[]): void {
  const s = resolve(schema);
  if (s.oneOf) {
    const ok = s.oneOf.some((option) => {
      const e: string[] = [];
      check(option, value, at, e);
      return e.length === 0;
    });
    if (!ok) errors.push(`${at}: matches no oneOf option`);
    return;
  }
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const actual = typeOf(value);
    if (!types.includes(actual) && !(actual === 'integer' && types.includes('number'))) {
      errors.push(`${at}: expected ${types.join('|')}, got ${actual}`);
      return;
    }
  }
  if (s.enum && !s.enum.includes(value)) errors.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if (Array.isArray(value)) {
    if (s.minItems !== undefined && value.length < s.minItems)
      errors.push(`${at}: fewer than ${s.minItems} items`);
    if (s.maxItems !== undefined && value.length > s.maxItems)
      errors.push(`${at}: more than ${s.maxItems} items`);
    if (s.items) value.forEach((item, i) => check(s.items!, item, `${at}[${i}]`, errors));
    return;
  }
  if (typeOf(value) === 'object' && (s.properties || s.required)) {
    const obj = value as Record<string, unknown>;
    for (const name of s.required ?? []) if (!(name in obj)) errors.push(`${at}.${name}: required`);
    for (const [name, v] of Object.entries(obj)) {
      const prop = s.properties?.[name];
      if (prop) check(prop, v, `${at}.${name}`, errors);
      else if (s.additionalProperties !== true) errors.push(`${at}.${name}: not in contract`);
    }
  }
}

export function contractErrors(schemaName: string, value: unknown): string[] {
  const errors: string[] = [];
  const schema = spec.components.schemas[schemaName];
  if (!schema) return [`unknown schema ${schemaName}`];
  check(schema, value, schemaName, errors);
  return errors;
}

export function contractErrorsForArray(schemaName: string, value: unknown): string[] {
  if (!Array.isArray(value)) return ['not an array'];
  return value.flatMap((item, i) => contractErrors(schemaName, item).map((e) => `[${i}] ${e}`));
}
