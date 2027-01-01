import { describe, expect, it, vi } from 'vitest';

import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { fixedClock } from '@/lib/time/clock';

import { bulkRestoreSchema } from './schemas';
import { TrashService, type TrashDeps } from './trash';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function service(overrides: Partial<TrashDeps> = {}) {
  const calls: string[] = [];
  const deps: TrashDeps = {
    db: {} as Db,
    clock: fixedClock('2026-12-06T10:00:00Z'),
    purge: [],
    restore: {
      note: async (_a, id) => {
        calls.push(`note:${id}`);
      },
      document: async (_a, id) => {
        calls.push(`document:${id}`);
        throw new AppError('DOCUMENT_NAME_EXISTS', {
          extensions: { existingDocument: { id: ID(99), filename: 'BA_SKILL.md' } },
        });
      },
      task: async () => {
        throw new AppError('GONE');
      },
      meeting: async () => {
        throw new AppError('CONFLICT');
      },
    },
    deleteNow: {} as TrashDeps['deleteNow'],
    restoreThread: async (_a, id) => {
      calls.push(`thread:${id}`);
    },
    ...overrides,
  };
  return { trash: new TrashService(deps), calls };
}

describe('US-068 RULE-082 TrashService.restoreMany (API-115)', () => {
  it('US-068 TC-265 maps each restore error to its status and keeps request order', async () => {
    const { trash, calls } = service();
    const result = await trash.restoreMany('acc', [
      { type: 'thread', id: ID(1) },
      { type: 'document', id: ID(2) },
      { type: 'task', id: ID(3) },
      { type: 'meeting', id: ID(4) },
      { type: 'kb_item', id: ID(5) }, // no restore function → not_found
      { type: 'note', id: ID(6) },
    ]);
    expect(result).toEqual({
      restored: 2,
      results: [
        { type: 'thread', id: ID(1), status: 'restored' },
        {
          type: 'document',
          id: ID(2),
          status: 'name_exists',
          existingDocument: { id: ID(99), name: 'BA_SKILL.md' },
        },
        { type: 'task', id: ID(3), status: 'gone' },
        { type: 'meeting', id: ID(4), status: 'conflict' },
        { type: 'kb_item', id: ID(5), status: 'not_found' },
        { type: 'note', id: ID(6), status: 'restored' },
      ],
    });
    expect(calls).toEqual([`thread:${ID(1)}`, `document:${ID(2)}`, `note:${ID(6)}`]);
  });

  it('US-068 TC-266 a repeated item (any letter case) is restored once; never with Replace', async () => {
    const note = vi.fn(async () => undefined);
    const { trash } = service({ restore: { note } });
    const result = await trash.restoreMany('acc', [
      { type: 'note', id: ID(7) },
      { type: 'note', id: ID(7).toUpperCase() },
    ]);
    expect(result.restored).toBe(1);
    expect(result.results).toHaveLength(1);
    expect(note).toHaveBeenCalledWith('acc', ID(7), { replace: false });
  });

  it('an unexpected error is not hidden as a per-item status', async () => {
    const { trash } = service({
      restore: {
        note: async () => {
          throw new Error('connection lost');
        },
      },
    });
    await expect(trash.restoreMany('acc', [{ type: 'note', id: ID(8) }])).rejects.toThrow('connection lost');
  });

  it('a conversation without the thread restore wired is not_found', async () => {
    const { trash } = service({ restoreThread: undefined });
    const result = await trash.restoreMany('acc', [{ type: 'thread', id: ID(9) }]);
    expect(result.results[0]!.status).toBe('not_found');
  });

  it('US-068 TC-266 the request schema takes 1–50 items of the Trash types only', () => {
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ type: 'note', id: ID(i) }));
    expect(bulkRestoreSchema.safeParse({ items: items(50) }).success).toBe(true);
    expect(bulkRestoreSchema.safeParse({ items: items(51) }).success).toBe(false);
    expect(bulkRestoreSchema.safeParse({ items: [] }).success).toBe(false);
    expect(bulkRestoreSchema.safeParse({ items: [{ type: 'agent', id: ID(1) }] }).success).toBe(false);
    expect(bulkRestoreSchema.safeParse({ items: [{ type: 'note', id: ID(1), x: 1 }] }).success).toBe(false);
    expect(bulkRestoreSchema.safeParse({ items: items(1), replace: true }).success).toBe(false);
  });
});
