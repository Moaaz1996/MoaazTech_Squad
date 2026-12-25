type Values = Record<string, unknown> | null;
type Label = (kind: 'field' | 'value', name: string) => string;

export interface AuditChange {
  name: string;
  before: string | null;
  after: string | null;
}

function text(value: unknown, label: Label): string {
  if (value === null || value === undefined || value === '') return '-';
  if (Array.isArray(value)) return value.length === 0 ? '-' : value.map((v) => text(v, label)).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return typeof value === 'string' || typeof value === 'boolean'
    ? label('value', String(value))
    : String(value);
}

/** RULE-117: what differs between the two sides of an entry, as plain text; one side only when the entry has only one. */
export function auditChanges(before: Values, after: Values, label: Label): AuditChange[] {
  const names = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  return names
    .filter((name) => JSON.stringify(before?.[name]) !== JSON.stringify(after?.[name]))
    .map((name) => ({
      name: label('field', name),
      before: before && name in before ? text(before[name], label) : null,
      after: after && name in after ? text(after[name], label) : null,
    }));
}
