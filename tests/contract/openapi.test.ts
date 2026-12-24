import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

import { AppError, ERROR_DEFINITIONS, isErrorCode, toProblem } from '@/lib/errors';
import { healthResponseSchema } from '@/lib/health';
import { listModelsQuerySchema } from '@/modules/ai';
import { updateMeSchema } from '@/modules/auth';
import { updateThreadSchema } from '@/modules/chat';
import {
  ACTIVITY_EVENTS,
  MAX_BULK_RESTORE,
  TRASH_TYPES,
  activityQuerySchema,
  bulkRestoreSchema,
} from '@/modules/privacy';
import { usageQuerySchema } from '@/modules/usage';
import { AGENT_COLOURS, agentColourSchema, updateAgentSchema } from '@/modules/agents';
import {
  catalogueAccountsSchema,
  catalogueAgentCreateSchema,
  catalogueAgentPatchSchema,
  catalogueDecisionSchema,
  cataloguePublishSchema,
  catalogueVersionCreateSchema,
} from '@/modules/catalogue';
import { accountAgentSwapSchema, planCreateSchema, planPatchSchema } from '@/modules/staff';

/**
 * Contract tests (project-structure.md §5): routes in src/app/api/v1 exist in openapi.yaml with the same
 * method, and Zod schemas / problem objects match the OpenAPI schemas. The contract is never edited to
 * fit the code; a mismatch needs a change request.
 */

const root = path.resolve(import.meta.dirname, '../..');
const API_DIR = path.join(root, 'src/app/api/v1');
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

interface OpenApiOperation {
  'x-id'?: string;
  responses?: Record<string, { description?: string }>;
}
interface OpenApiDoc {
  paths: Record<string, Record<string, OpenApiOperation>>;
  components: { schemas: Record<string, { required?: string[]; properties?: Record<string, unknown> }> };
}

const spec = parse(readFileSync(path.join(root, 'docs/04-design/openapi.yaml'), 'utf8')) as OpenApiDoc;

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return entry === 'route.ts' ? [full] : [];
  });
}

function implementedOperations(): { method: string; path: string; file: string }[] {
  return routeFiles(API_DIR).flatMap((file) => {
    const apiPath =
      '/' +
      path
        .relative(API_DIR, path.dirname(file))
        .split(path.sep)
        .filter(Boolean)
        .map((segment) => segment.replace(/^\[(.+)\]$/, '{$1}'))
        .join('/');
    const source = readFileSync(file, 'utf8');
    return HTTP_METHODS.filter((m) =>
      new RegExp(`export\\s+(const|async\\s+function|function)\\s+${m}\\b`).test(source),
    ).map((method) => ({ method, path: apiPath, file: path.relative(root, file) }));
  });
}

describe('routes ↔ openapi.yaml', () => {
  const operations = implementedOperations();

  // CR-019 (owner decision Q-12) and CR-020 C2: the free sign-up is the only way in; no other registration route.
  it('US-103 TC-002 RULE-097 only the two sign-up steps of ADR-039 create a login', () => {
    expect(
      operations
        .filter((op) => /sign-?up|register/i.test(op.path))
        .map((op) => `${op.method} ${op.path}`)
        .sort(),
    ).toEqual(['POST /auth/sign-up', 'POST /auth/sign-up/verify']);
  });

  it('at least the health route is implemented', () => {
    expect(operations).toContainEqual(expect.objectContaining({ method: 'GET', path: '/health' }));
  });

  it.each(operations.map((op) => [`${op.method} ${op.path}`, op] as const))(
    '%s is defined in the contract',
    (_name, op) => {
      const operation = spec.paths[op.path]?.[op.method.toLowerCase()];
      expect(operation, `${op.file} has no matching operation in openapi.yaml`).toBeDefined();
      expect(operation?.['x-id']).toMatch(/^API-\d{3}$/);
    },
  );
});

describe('change request CR-005 members are in openapi.yaml', () => {
  // Phase 05 additions that responses carry (DEV-88, DEV-91, DEV-95); they were checked through a pending list
  // in tests/support/openapi.ts until CR-005 added them to the contract.
  const schemas = spec.components.schemas as Record<string, Record<string, unknown>>;
  const at = (schema: string, ...steps: string[]) =>
    steps.reduce<Record<string, unknown>>(
      (node, step) => node[step] as Record<string, unknown>,
      schemas[schema]!,
    );

  it.each([
    ['Task', [], 'assignee'],
    ['CreateTaskRequest', [], 'assignee'],
    ['UpdateTaskRequest', [], 'assignee'],
    ['Agenda', ['properties', 'items', 'items'], 'assignee'],
    ['ModelPriceTable', ['properties', 'items', 'items'], 'microsUsdPerAudioMinute'],
  ] as const)('%s has %s.%s', (schema, path, member) => {
    expect(Object.keys((at(schema, ...path).properties as Record<string, unknown>) ?? {})).toContain(member);
  });

  it('ActivityLogEntry.event lists agent_deleted', () => {
    expect((at('ActivityLogEntry', 'properties', 'event') as { enum?: string[] }).enum).toContain(
      'agent_deleted',
    );
  });
});

describe('schemas ↔ openapi.yaml', () => {
  it('API-001 Health: the Zod schema matches the OpenAPI schema', () => {
    const contract = spec.components.schemas.Health!;
    const json = z.toJSONSchema(healthResponseSchema) as {
      required?: string[];
      properties?: Record<string, unknown>;
    };
    expect([...(json.required ?? [])].sort()).toEqual([...(contract.required ?? [])].sort());
    expect(Object.keys(json.properties ?? {}).sort()).toEqual(Object.keys(contract.properties ?? {}).sort());
    expect(
      healthResponseSchema.safeParse({ status: 'ok', db: 'ok', time: '2026-11-21T00:00:00Z' }).success,
    ).toBe(true);
    expect(
      healthResponseSchema.safeParse({ status: 'down', db: 'ok', time: '2026-11-21T00:00:00Z' }).success,
    ).toBe(false);
  });

  it('problem objects carry every required member of the OpenAPI Problem schema', () => {
    const contract = spec.components.schemas.Problem!;
    const problem = toProblem(
      new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'a', message: 'b' }] }),
      {
        locale: 'en',
        requestId: 'r',
      },
    );
    for (const member of contract.required ?? []) expect(problem).toHaveProperty(member);
    for (const member of Object.keys(problem))
      expect(Object.keys(contract.properties ?? {})).toContain(member);
  });

  it('every error code named in the contract responses is known, with the same HTTP status', () => {
    const mismatches: string[] = [];
    for (const [p, operations] of Object.entries(spec.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        for (const [status, response] of Object.entries(operation.responses ?? {})) {
          const match = /Codes:\s*([A-Z0-9_,\s]+)/.exec(response.description ?? '');
          if (!match) continue;
          for (const code of match[1]!
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean)) {
            if (!isErrorCode(code))
              mismatches.push(`${method.toUpperCase()} ${p} ${status}: unknown ${code}`);
            else if (String(ERROR_DEFINITIONS[code].status) !== status) {
              mismatches.push(
                `${method.toUpperCase()} ${p}: ${code} is ${ERROR_DEFINITIONS[code].status}, contract ${status}`,
              );
            }
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('slice 2 request schemas ↔ openapi.yaml', () => {
  function members(schema: z.ZodType): string[] {
    const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as {
      properties?: Record<string, unknown>;
    };
    return Object.keys(json.properties ?? {}).sort();
  }

  it.each([
    ['UpdateAgentRequest', updateAgentSchema],
    ['CatalogueAgentCreate', catalogueAgentCreateSchema],
    ['CatalogueAgentPatch', catalogueAgentPatchSchema],
    ['CatalogueVersionCreate', catalogueVersionCreateSchema],
    ['CataloguePublish', cataloguePublishSchema],
    ['CatalogueDecision', catalogueDecisionSchema],
    ['CatalogueAgentAccounts', catalogueAccountsSchema],
    ['PlanCreate', planCreateSchema],
    ['PlanPatch', planPatchSchema],
    ['AccountAgentSwap', accountAgentSwapSchema],
  ] as const)('API-029, API-188..192, 205, 206, 212, 213, 246 %s has the same members', (name, schema) => {
    expect(members(schema)).toEqual(Object.keys(spec.components.schemas[name]!.properties ?? {}).sort());
  });

  it('API-021 query parameters match the contract', () => {
    const params = (p: string) =>
      (
        (spec.paths[p]!.get as unknown as { parameters: { name?: string; $ref?: string }[] }).parameters ?? []
      ).map((x) => x.name ?? x.$ref!.split('/').pop()!.toLowerCase());
    expect(members(listModelsQuerySchema)).toEqual(params('/ai/models'));
  });
});

describe('CR-012 build PR 1 request schemas ↔ openapi.yaml', () => {
  const schemas = spec.components.schemas as Record<string, Record<string, unknown>>;
  const members = (schema: z.ZodType) =>
    Object.keys(
      (z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as { properties?: object })
        .properties ?? {},
    ).sort();

  it('US-065 API-113 UpdateMeRequest and US-066 API-114 AgentColourRequest have the same members', () => {
    expect(members(updateMeSchema)).toEqual(
      Object.keys(schemas.UpdateMeRequest!.properties as object).sort(),
    );
    expect(members(agentColourSchema)).toEqual(
      Object.keys(schemas.AgentColourRequest!.properties as object).sort(),
    );
  });

  it('US-066 the colour keys are the AgentColour enum, in order', () => {
    expect([...AGENT_COLOURS]).toEqual((schemas.AgentColour as { enum: string[] }).enum);
  });

  it('US-065 US-066 Me.displayName and Agent.colour are in the contract', () => {
    expect(Object.keys(schemas.Me!.properties as object)).toContain('displayName');
    expect(Object.keys(schemas.Agent!.properties as object)).toContain('colour');
  });
});

describe('CR-012 build PR 3 query parameters ↔ openapi.yaml', () => {
  type Param = { name?: string; $ref?: string; schema?: Record<string, unknown> };
  const params = (p: string): Param[] =>
    (spec.paths[p]!.get as unknown as { parameters: Param[] }).parameters ?? [];
  const names = (p: string) => params(p).map((x) => x.name ?? x.$ref!.split('/').pop()!.toLowerCase());
  const members = (schema: z.ZodType) =>
    Object.keys(
      (z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as { properties?: object })
        .properties ?? {},
    ).sort();

  it('US-070 FR-105 API-024 usageQuerySchema has the parameters month, agentId and modelId', () => {
    expect(members(usageQuerySchema)).toEqual(names('/usage/summary').sort());
    const modelId = params('/usage/summary').find((x) => x.name === 'modelId')!.schema!;
    expect(usageQuerySchema.shape.modelId.safeParse('m'.repeat(modelId.maxLength as number)).success).toBe(
      true,
    );
    expect(
      usageQuerySchema.shape.modelId.safeParse('m'.repeat((modelId.maxLength as number) + 1)).success,
    ).toBe(false);
  });

  it('US-071 FR-105 API-105 activityQuerySchema has cursor, limit, event, from, to and order', () => {
    expect(members(activityQuerySchema)).toEqual(names('/activity-log').sort());
    const event = params('/activity-log').find((x) => x.name === 'event')!.schema!;
    const ok = Array.from({ length: event.maxItems as number }, () => 'sign_in');
    expect(activityQuerySchema.safeParse({ event: ok }).success).toBe(true);
    expect(activityQuerySchema.safeParse({ event: [...ok, 'sign_in'] }).success).toBe(false);
    const order = params('/activity-log').find((x) => x.name === 'order')!.schema!;
    expect(activityQuerySchema.shape.order.unwrap().options).toEqual(order.enum);
  });

  it('US-071 the event kinds are the ActivityEvent enum and the ActivityLogEntry events, in order', () => {
    const schemas = spec.components.schemas as Record<string, Record<string, unknown>>;
    expect([...ACTIVITY_EVENTS]).toEqual((schemas.ActivityEvent as { enum: string[] }).enum);
    expect([...ACTIVITY_EVENTS].sort()).toEqual(
      [
        ...((schemas.ActivityLogEntry!.properties as Record<string, { enum?: string[] }>).event!.enum ?? []),
      ].sort(),
    );
  });
});

describe('CR-012 build PR 2 ↔ openapi.yaml', () => {
  const schemas = spec.components.schemas as Record<string, Record<string, unknown>>;
  const prop = (schema: string, name: string) =>
    (schemas[schema]!.properties as Record<string, Record<string, unknown>>)[name]!;

  it('US-068 API-115 BulkRestoreRequest: the same members, 1–50 items, the Trash types', () => {
    const json = z.toJSONSchema(bulkRestoreSchema, { io: 'input' }) as unknown as {
      properties: { items: { minItems: number; maxItems: number; items: { properties: object } } };
    };
    expect(Object.keys(json.properties)).toEqual(
      Object.keys(schemas.BulkRestoreRequest!.properties as object),
    );
    expect(json.properties.items.minItems).toBe(prop('BulkRestoreRequest', 'items').minItems);
    expect(json.properties.items.maxItems).toBe(prop('BulkRestoreRequest', 'items').maxItems);
    expect(MAX_BULK_RESTORE).toBe(50);
    expect(Object.keys(json.properties.items.items.properties).sort()).toEqual(
      Object.keys(schemas.TrashItemRef!.properties as object).sort(),
    );
    expect([...TRASH_TYPES]).toEqual(prop('TrashItemRef', 'type').enum);
    expect([...TRASH_TYPES]).toEqual((prop('TrashItem', 'type') as { enum: string[] }).enum);
  });

  it('US-069 API-037 UpdateThreadRequest has the same members; Thread.pinnedAt is in the contract', () => {
    const json = z.toJSONSchema(updateThreadSchema, { io: 'input', unrepresentable: 'any' }) as {
      properties: object;
    };
    expect(Object.keys(json.properties).sort()).toEqual(
      Object.keys(schemas.UpdateThreadRequest!.properties as object).sort(),
    );
    expect(Object.keys(schemas.Thread!.properties as object)).toContain('pinnedAt');
  });

  it('US-069 EC-084 PIN_LIMIT_REACHED is in the error catalogue as the 422 that API-037 names', () => {
    expect(isErrorCode('PIN_LIMIT_REACHED')).toBe(true);
    expect(ERROR_DEFINITIONS.PIN_LIMIT_REACHED).toEqual({ status: 422, rule: 'RULE-080' });
    const response = spec.paths['/threads/{threadId}']!.patch!.responses!['422']!;
    expect(response.description).toContain('PIN_LIMIT_REACHED');
  });
});
