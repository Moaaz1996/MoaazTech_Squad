import { describe, expect, it } from 'vitest';

import {
  allowedWhileAccountDeleting,
  allowedWhileLoginDeleting,
  needsWritableAccount,
} from './account-state';

const api = (path: string) => `/api/v1${path}`;

describe('US-115 what works while something is being deleted', () => {
  it.each([
    ['GET', '/me'],
    ['POST', '/me/delete-login'],
    ['POST', '/auth/sign-out'],
    ['GET', '/account'],
    ['POST', '/account/restore'],
    ['GET', '/privacy/exports/1'],
  ])('RULE-121 the owner of a deleted account may call %s %s', (method, path) => {
    expect(allowedWhileAccountDeleting(method, api(path))).toBe(true);
  });

  it.each([
    ['GET', '/meetings'],
    ['GET', '/messages'],
    ['GET', '/threads'],
    ['PATCH', '/account'],
    ['POST', '/account/delete'],
    ['GET', '/account/members'],
    ['GET', '/privacy/exports'],
    ['POST', '/privacy/exports'],
    ['DELETE', '/privacy/exports/1'],
  ])('RULE-121 but not %s %s', (method, path) => {
    expect(allowedWhileAccountDeleting(method, api(path))).toBe(false);
  });

  it('RULE-122 with a deleted login only the profile, restoring and signing out', () => {
    expect(allowedWhileLoginDeleting('GET', api('/me'))).toBe(true);
    expect(allowedWhileLoginDeleting('POST', api('/me/restore-login'))).toBe(true);
    expect(allowedWhileLoginDeleting('POST', api('/auth/sign-out'))).toBe(true);
    for (const [method, path] of [
      ['PATCH', '/me'],
      ['GET', '/me/accounts'],
      ['POST', '/me/delete-login'],
      ['POST', '/auth/reauthenticate'],
      ['POST', '/account/restore'],
    ] as const)
      expect([path, allowedWhileLoginDeleting(method, api(path))]).toEqual([path, false]);
  });

  it('RULE-119 deleting and restoring do not need a running plan', () => {
    expect(needsWritableAccount('POST', api('/account/delete'))).toBe(false);
    expect(needsWritableAccount('POST', api('/account/restore'))).toBe(false);
    expect(needsWritableAccount('POST', api('/account/members'))).toBe(true);
  });
});
