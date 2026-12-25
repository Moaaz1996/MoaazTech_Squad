import { describe, expect, it } from 'vitest';

import { assertRole, neededRole } from './account-role';
import { needsWritableAccount } from './account-state';

describe('US-108 RULE-107 what each role may do (CR-020 C2b)', () => {
  it('US-108 TC-402 names the role a request needs', () => {
    const rows: [string, string, 'owner' | 'admin' | 'member'][] = [
      ['GET', '/api/v1/account/members', 'admin'],
      ['DELETE', '/api/v1/account/members/1', 'admin'],
      ['POST', '/api/v1/account/invitations', 'admin'],
      ['GET', '/api/v1/ai/connections', 'admin'],
      ['GET', '/api/v1/usage/summary', 'admin'],
      ['GET', '/api/v1/activity-log', 'admin'],
      ['GET', '/api/v1/agents', 'member'],
      ['PATCH', '/api/v1/agents/1', 'admin'],
      ['GET', '/api/v1/kb/items', 'member'],
      ['POST', '/api/v1/kb/items', 'member'],
      ['PUT', '/api/v1/documents/1/access', 'member'],
      ['GET', '/api/v1/documents/1/access', 'member'],
      ['POST', '/api/v1/privacy/delete-everything', 'owner'],
      ['POST', '/api/v1/account/leave', 'member'],
      ['POST', '/api/v1/tasks', 'member'],
      // A name that only starts the same way is another path.
      ['GET', '/api/v1/aims', 'member'],
    ];
    for (const [method, path, role] of rows) expect(neededRole(method, path), `${method} ${path}`).toBe(role);
  });

  it('US-108 TC-402 a higher role may do what a lower one may, never the other way round', () => {
    const refused = expect.objectContaining({ code: 'FORBIDDEN' });
    expect(() => assertRole('owner', 'admin')).not.toThrow();
    expect(() => assertRole('admin', 'member')).not.toThrow();
    expect(() => assertRole('member', 'admin')).toThrow(refused);
    expect(() => assertRole('admin', 'owner')).toThrow(refused);
  });
});

describe('US-107 RULE-132 an account that waits for activation (CR-020 C2b)', () => {
  it('US-107 US-108 takes an invitation back and lets a person leave, but invites nobody', () => {
    expect(needsWritableAccount('DELETE', '/api/v1/account/invitations/1')).toBe(false);
    expect(needsWritableAccount('POST', '/api/v1/account/leave')).toBe(false);
    expect(needsWritableAccount('POST', '/api/v1/account/invitations')).toBe(true);
    expect(needsWritableAccount('POST', '/api/v1/account/invitations/1/resend')).toBe(true);
    expect(needsWritableAccount('PATCH', '/api/v1/account/members/1')).toBe(true);
  });
});
