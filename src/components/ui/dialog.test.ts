import { describe, expect, it } from 'vitest';

import { wrapTarget } from './dialog';

describe('NFR-022 dialog focus trap (CR-011)', () => {
  const items = ['cancel', 'field', 'confirm'];

  it('NFR-022 Tab on the last element wraps to the first, Shift+Tab on the first to the last', () => {
    expect(wrapTarget(items, 'confirm', false)).toBe('cancel');
    expect(wrapTarget(items, 'cancel', true)).toBe('confirm');
  });

  it('NFR-022 inside the dialog the browser order is kept', () => {
    expect(wrapTarget(items, 'cancel', false)).toBeNull();
    expect(wrapTarget(items, 'field', true)).toBeNull();
  });

  it('NFR-022 focus outside the dialog is pulled back in; an empty dialog does nothing', () => {
    expect(wrapTarget(items, 'elsewhere', false)).toBe('cancel');
    expect(wrapTarget(items, null, true)).toBe('confirm');
    expect(wrapTarget([], 'x', false)).toBeNull();
  });
});
