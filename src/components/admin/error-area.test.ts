import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { JOB_KINDS } from '@/lib/jobs';

import { errorArea } from './error-area';

const folders = (...path: string[]) =>
  readdirSync(join(process.cwd(), 'src/app', ...path), { withFileTypes: true })
    .filter((e) => e.isDirectory() && !/^[[(]/.test(e.name))
    .map((e) => e.name);

describe('RULE-125 the area of an entry of the error log', () => {
  it('TC-439 knows every route, page and job', () => {
    const actions = [
      ...folders('api', 'v1').map((name) => `GET /${name}`),
      ...folders('[locale]', '(app)').map((name) => `page:/${name}`),
      ...JOB_KINDS.map((kind) => `job:${kind}`),
    ];
    expect(actions.filter((action) => errorArea(action) === 'other')).toEqual([]);
  });

  it('TC-439 names the part of the product', () => {
    expect(errorArea('POST /threads/{threadId}/messages')).toBe('chat');
    expect(errorArea('agent.reply')).toBe('chat');
    expect(errorArea('page:/')).toBe('chat');
    expect(errorArea('page:/sign-in')).toBe('sign_in');
    expect(errorArea('job:document.extract')).toBe('knowledge');
    expect(errorArea('page:/admin/plans')).toBe('portal');
    expect(errorArea('something else')).toBe('other');
  });
});
