import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { hashEmailCode, maskEmail, newEmailCode, sameCodeHash } from './email-code';

const KEY = Buffer.alloc(32, 3);

describe('CR-017 e-mailed codes (RULE-090, RULE-094)', () => {
  it('US-098 RULE-090 codes are six digits with leading zeros kept', () => {
    for (let i = 0; i < 200; i += 1) expect(newEmailCode()).toMatch(/^[0-9]{6}$/);
  });

  it('US-098 TC-330 the keyed hash is bound to the purpose and the key; comparison is exact', () => {
    const a = hashEmailCode(KEY, 'sign_in', '012345');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain('012345');
    expect(sameCodeHash(a, hashEmailCode(KEY, 'sign_in', '012345'))).toBe(true);
    expect(sameCodeHash(a, hashEmailCode(KEY, 'reauthenticate', '012345'))).toBe(false);
    expect(sameCodeHash(a, hashEmailCode(Buffer.alloc(32, 4), 'sign_in', '012345'))).toBe(false);
    expect(sameCodeHash(a, 'abcd')).toBe(false);
  });

  it('RULE-094 responses only carry a masked address', () => {
    expect(maskEmail('moaaz@example.com')).toBe('m***@e***.com');
    expect(maskEmail('a@b')).toBe('a***@b***');
  });

  it('TC-351 RULE-094 guard: the code is made in one place and only hashed and handed to the mail adapter', () => {
    const service = readFileSync(path.join(import.meta.dirname, 'service.ts'), 'utf8');
    expect(service.match(/newEmailCode\(/g)).toHaveLength(1);
    const body = service.slice(
      service.indexOf('private async issueEmailCode('),
      service.lastIndexOf('/**', service.indexOf('private async matchEmailCode(')),
    );
    // `const code = newEmailCode()`, `hashEmailCode(this.codeKey, purpose, code)` and the mail call (`code,`).
    expect(body.match(/\bcode\b/g)).toHaveLength(3);
    expect(body).not.toMatch(/logger|console/);
    // No switch in the build echoes or logs codes.
    const env = readFileSync(path.join(import.meta.dirname, '../../lib/env.ts'), 'utf8');
    expect(env).not.toMatch(/(DEBUG|ECHO|EXPOSE|SHOW)[A-Z_]*CODE/);
  });
});
