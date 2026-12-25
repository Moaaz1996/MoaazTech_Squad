import { describe, expect, it } from 'vitest';

import { DELETE_CATEGORIES, isDeleteCategory, orderedCategories } from '@/lib/delete-categories';
import { JOB_KINDS } from '@/lib/jobs';

import {
  ALWAYS_CLEARED,
  CATEGORY_TABLES,
  CLEARED_BY_JOB_KIND,
  JOB_CANCEL_RULES,
  KEPT_AFTER_DELETE,
  NEVER_REMOVED,
  PURGE_ORDER,
  SPLIT_TABLES,
  keyOfRemovedItem,
  sweepPlan,
} from './account-data';

/**
 * CR-017 RULE-093, EC-127 (TC-348 guard, unit half): every table the purge touches belongs to exactly one category
 * (or is split by a documented row rule), no table is both removed and kept, and every job kind has a rule. The
 * integration half (`tests/integration/delete-by-category.test.ts`) compares these lists with the real schema.
 */
const ACCOUNT = ['0f6a1b2c', '3d4e', '4f50', '8a1b', '2c3d4e5f6a7b'].join('-'); // built from parts (secret scan)

describe('TC-348 EC-127 delete categories guard (PURGE_ORDER)', () => {
  it('TC-348 RULE-093 the 13 categories in the dialog order, each with at least one table (Agents: settings only)', () => {
    expect(DELETE_CATEGORIES).toEqual([
      'chats',
      'knowledge',
      'notes_tasks',
      'reminders',
      'meetings',
      'reports_tracking',
      'notifications',
      'agents',
      'ai_connections',
      'telegram',
      'exports',
      'activity_log',
      'preferences',
    ]);
    // RULE-146: agents belong to the platform and a choice is final, so this category only resets settings.
    expect(DELETE_CATEGORIES.filter((c) => CATEGORY_TABLES[c].length === 0)).toEqual(['agents']);
    expect(Object.keys(CATEGORY_TABLES).sort()).toEqual([...DELETE_CATEGORIES].sort());
  });

  it('TC-348 EC-127 every table of PURGE_ORDER has exactly one category, or a documented split rule', () => {
    for (const table of PURGE_ORDER) {
      const owners = DELETE_CATEGORIES.filter((c) => CATEGORY_TABLES[c].includes(table));
      expect(owners.length, table).toBeGreaterThan(0);
      if (owners.length > 1) {
        expect(SPLIT_TABLES[table], `${table} is in ${owners.join(', ')} without a split rule`).toBeDefined();
        expect(Object.keys(SPLIT_TABLES[table]!).sort()).toEqual([...owners].sort());
      }
    }
    // A split rule only for tables that really are in two categories.
    for (const table of Object.keys(SPLIT_TABLES)) {
      expect(DELETE_CATEGORIES.filter((c) => CATEGORY_TABLES[c].includes(table)).length).toBe(2);
    }
    // Every table of every category is in PURGE_ORDER (nothing a category removes is left out of the order).
    for (const c of DELETE_CATEGORIES) for (const t of CATEGORY_TABLES[c]) expect(PURGE_ORDER).toContain(t);
    expect(new Set(PURGE_ORDER).size).toBe(PURGE_ORDER.length);
  });

  it('TC-348 RULE-093 the never-removed, always-cleared and per-job lists do not overlap the categories or each other', () => {
    const lists = [
      Object.keys(NEVER_REMOVED),
      [...ALWAYS_CLEARED],
      [...CLEARED_BY_JOB_KIND],
      [...PURGE_ORDER],
    ];
    const all = lists.flat();
    expect(new Set(all).size).toBe(all.length);
    // The sign-in data and the sessions are never removed (SEC-023, Q-22).
    for (const t of ['public.membership', 'ops.user_session', 'ops.auth_challenge', 'ops.auth_email_code']) {
      expect(Object.keys(NEVER_REMOVED)).toContain(t);
      expect(PURGE_ORDER).not.toContain(t);
    }
    // What stays after "Select all" is never-removed data or a default re-created for a new owner.
    for (const t of KEPT_AFTER_DELETE) expect(all).toContain(t);
  });

  it('TC-173 RULE-093 every job kind has a cancel rule, and a rule that checks an item names a table of that category', () => {
    expect(Object.keys(JOB_CANCEL_RULES).sort()).toEqual([...JOB_KINDS].sort());
    for (const [kind, rule] of Object.entries(JOB_CANCEL_RULES)) {
      if (rule === 'never' || rule === 'any') continue;
      expect(Object.keys(rule).length, kind).toBeGreaterThan(0);
      for (const [category, r] of Object.entries(rule)) {
        expect(isDeleteCategory(category), kind).toBe(true);
        if (r === true) continue;
        if ('deliveryAbout' in r) {
          // SEC-046: only deliveries name the notification sources of a category.
          expect(kind).toBe('notification.deliver');
          expect(r.deliveryAbout.length, `${kind}: ${category}`).toBeGreaterThan(0);
          continue;
        }
        // The item may belong to the category itself (Chats: an attachment) or to one whose removal cascades into it.
        expect(PURGE_ORDER, `${kind}: ${r.table}`).toContain(r.table);
      }
    }
    // Sign-in and the deletion itself are never cancelled; a pending export always is (EC-150).
    for (const kind of [
      'email.lockout',
      'auth.revoke_sessions',
      'auth.password_save_check',
      'privacy.delete_everything',
    ])
      expect(JOB_CANCEL_RULES[kind as keyof typeof JOB_CANCEL_RULES]).toBe('never');
    expect(JOB_CANCEL_RULES['privacy.export']).toBe('any');
  });

  it('TC-363 orderedCategories keeps the dialog order and drops repeats', () => {
    expect(orderedCategories(['telegram', 'chats', 'telegram', 'reminders'])).toEqual([
      'chats',
      'reminders',
      'telegram',
    ]);
    expect(isDeleteCategory('everything')).toBe(false);
    expect(isDeleteCategory('chats')).toBe(true);
  });
});

describe('TC-362 storage sweep plan (RULE-093)', () => {
  const doc = (id: string) => `documents/${ACCOUNT}/${id}`;

  it('TC-172 every category ticked: every prefix of the account is swept whole', () => {
    const plan = sweepPlan(ACCOUNT, DELETE_CATEGORIES, [doc('d1')], false);
    expect(plan.whole).toEqual([
      `documents/${ACCOUNT}/`,
      `doc-text/${ACCOUNT}/`,
      `meeting-audio/${ACCOUNT}/`,
      `meeting-text/${ACCOUNT}/`,
      `exports/${ACCOUNT}/`,
    ]);
    expect(plan.itemPrefixes).toEqual([]); // covered by the whole prefixes
  });

  it('DEF-041 in an organization every prefix is shared with the other members: only the removed items are swept', () => {
    const plan = sweepPlan(ACCOUNT, DELETE_CATEGORIES, [doc('d1')], true);
    expect(plan).toEqual({ whole: [], itemPrefixes: [doc('d1')] });
  });

  it('TC-362 only Chats: the shared documents prefix is swept per removed item, meetings and exports untouched', () => {
    const plan = sweepPlan(ACCOUNT, ['chats'], [doc('d1'), `doc-text/${ACCOUNT}/d1`], false);
    expect(plan.whole).toEqual([]);
    expect(plan.itemPrefixes).toEqual([doc('d1'), `doc-text/${ACCOUNT}/d1`]);
    expect(sweepPlan(ACCOUNT, ['meetings'], [], false).whole).toEqual([
      `meeting-audio/${ACCOUNT}/`,
      `meeting-text/${ACCOUNT}/`,
    ]);
  });

  it('TC-362 keyOfRemovedItem matches the item and its variants, never a longer id or another account', () => {
    const items = new Set([doc('d1'), `doc-text/${ACCOUNT}/d1`, `exports/${ACCOUNT}/e1`]);
    expect(keyOfRemovedItem(doc('d1'), items)).toBe(true);
    expect(keyOfRemovedItem(`doc-text/${ACCOUNT}/d1.txt`, items)).toBe(true);
    expect(keyOfRemovedItem(`exports/${ACCOUNT}/e1.zip`, items)).toBe(true);
    expect(keyOfRemovedItem(doc('d10'), items)).toBe(false);
    expect(keyOfRemovedItem(doc('d2'), items)).toBe(false);
    expect(keyOfRemovedItem(`documents/${ACCOUNT.replace('0f', '1f')}/d1`, items)).toBe(false);
    expect(keyOfRemovedItem('documents/d1', items)).toBe(false);
  });
});
