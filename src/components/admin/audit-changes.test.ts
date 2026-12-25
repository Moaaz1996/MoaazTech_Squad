import { describe, expect, it } from 'vitest';

import { auditChanges } from './audit-changes';

const label = (kind: 'field' | 'value', name: string) => `${kind}:${name}`;

describe('RULE-117 the changes of an audit entry', () => {
  it('TC-438 shows only what differs, with both sides', () => {
    expect(
      auditChanges(
        { role: 'operations', email: 'a@example.test' },
        { role: 'account_manager', email: 'a@example.test' },
        label,
      ),
    ).toEqual([{ name: 'field:role', before: 'value:operations', after: 'value:account_manager' }]);
  });

  it('TC-438 an entry with one side shows that side; empty values are a dash', () => {
    expect(auditChanges(null, { permissions: [], agents: 3, on: true }, label)).toEqual([
      { name: 'field:permissions', before: null, after: '-' },
      { name: 'field:agents', before: null, after: '3' },
      { name: 'field:on', before: null, after: 'value:true' },
    ]);
    expect(auditChanges(null, null, label)).toEqual([]);
  });
});
