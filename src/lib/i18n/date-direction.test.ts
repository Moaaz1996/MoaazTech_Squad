import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DEF-028: an Arabic date from Intl.DateTimeFormat carries right-to-left marks and the Arabic comma; forcing it
 * into `<bdi dir="ltr">` scrambles it ("0408:45 ،2026/12/"). Localized dates use `<bdi>` (automatic direction);
 * `dir="ltr"` stays for ISO dates, clocks and codes only.
 */
const COMPONENTS = join(process.cwd(), 'src/components');
const FORCED_LTR_LOCALIZED = /<bdi dir="ltr"[^>]*>\s*\{\s*(format\.format|formatted\[|time\(|date\.format)/;

describe('DEF-028 localized dates keep their own direction', () => {
  it('DEF-028 no component forces a formatted date into left-to-right', () => {
    const offenders = readdirSync(COMPONENTS)
      .filter((f) => f.endsWith('.tsx'))
      .filter((f) => FORCED_LTR_LOCALIZED.test(readFileSync(join(COMPONENTS, f), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('DEF-028 the Arabic date format carries right-to-left marks (why dir="ltr" breaks it)', () => {
    const ar = new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(new Date('2026-12-04T05:45:00Z'));
    expect(ar).toContain('‏');
  });
});
