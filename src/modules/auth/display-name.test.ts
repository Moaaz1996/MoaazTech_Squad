import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { updateMeSchema } from './display-name';

const cp = (...codes: number[]) => String.fromCodePoint(...codes);

describe('CR-012 API-113 UpdateMeRequest', () => {
  it('API-113 schema: the stored value, or a field error on displayName', () => {
    expect(updateMeSchema.parse({ displayName: '  Moaaz ' })).toEqual({ displayName: 'Moaaz' });
    expect(updateMeSchema.parse({ displayName: '' })).toEqual({ displayName: null });
    expect(updateMeSchema.parse({ displayName: null })).toEqual({ displayName: null });
    const tooLong = updateMeSchema.safeParse({ displayName: 'a'.repeat(61) });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]).toMatchObject({ code: 'too_big', path: ['displayName'] });
    const override = updateMeSchema.safeParse({ displayName: `a${cp(0x202e)}b` });
    expect(override.error?.issues[0]).toMatchObject({ code: 'invalid_format', path: ['displayName'] });
    expect(updateMeSchema.safeParse({ displayName: 'a'.repeat(201) }).success).toBe(false);
    expect(updateMeSchema.safeParse({}).success).toBe(false);
    expect(updateMeSchema.safeParse({ displayName: 'A', other: 1 }).success).toBe(false);
  });
});

/**
 * CR-012 D-2 (NFR-007): the display name is read only where the app shows it. Prompt builders, the daily report,
 * e-mails and Telegram cannot reach it unless they read the column or call the auth helper, which this guard
 * would then report. (Telegram's own `channel_link.display_name` is a different column.)
 */
describe('CR-012 D-2 the display name stays in the app', () => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) return files(full);
      return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [full] : [];
    });
  const sources = files(path.join(root, 'src')).map((f) => ({
    file: path.relative(root, f).split(path.sep).join('/'),
    text: readFileSync(f, 'utf8'),
  }));

  it('US-065 TC-252 only the auth module and "Delete everything" touch app_user.display_name in SQL', () => {
    const readers = sources
      .filter((s) => /app_user[\s\S]{0,200}display_name|display_name[\s\S]{0,200}app_user/.test(s.text))
      .map((s) => s.file)
      .sort();
    // CR-020 C2b: the members page shows it to the owner and the admins (API-148), one of the app's own screens.
    // CR-039 (RULE-182): "You" on the meeting screen becomes the own name in the draft of the minutes. The name is not in the prompt that
    // reads the picture; it can reach the provider later as part of the minutes, when the person asks the Coordinator for them.
    expect(readers).toEqual([
      'src/modules/auth/repo.ts',
      'src/modules/meetings/repo.ts',
      'src/modules/members/repo.ts',
      'src/modules/privacy/account-data.ts',
    ]);
  });

  it('US-065 TC-252 only the profile (API-008, API-113) and the signed-in shell ask for the name', () => {
    const callers = sources
      .filter((s) => /\.displayName\(|findDisplayName\(/.test(s.text))
      .map((s) => s.file)
      .filter((f) => !f.startsWith('src/modules/auth/'))
      .sort();
    // CR-034 (US-170): Home greets the person by name, on the person's own screen.
    expect(callers).toEqual([
      'src/app/[locale]/(app)/layout.tsx',
      'src/app/[locale]/(app)/page.tsx',
      'src/app/_server/profile.ts',
    ]);
  });
});
