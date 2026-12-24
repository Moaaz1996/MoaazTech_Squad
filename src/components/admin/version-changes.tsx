import { getTranslations } from 'next-intl/server';

import { CARD, SectionTitle } from '@/components/ui/card';
import { HINT } from '@/components/ui/field';
import { lineDiff } from '@/lib/text-diff';

export interface ChangedField {
  key: string;
  label: string;
  before: string;
  after: string;
}

/** An empty text has no line, so it is not shown as one that was added or removed. */
const linesOf = ({ before, after }: ChangedField) =>
  lineDiff(before, after).filter((line) => line.text !== '' || (before !== '' && after !== ''));

/** SEC-065, W-C5: everything that changes for customers against the version in use, before the owner publishes. */
export async function VersionChanges({ live, fields }: { live: number; fields: ChangedField[] }) {
  const t = await getTranslations('admin.agents');
  const changed = fields.filter((f) => f.before !== f.after);
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="version-changes">
      <SectionTitle>{t('changesTitle', { version: live })}</SectionTitle>
      {changed.length === 0 ? <p className={HINT}>{t('noChanges')}</p> : null}
      {changed.map((field) => (
        <div key={field.key} className="mt-3">
          <h3 className="text-sm text-mute">{field.label}</h3>
          <ul className="mt-1 rounded-control border border-line p-3 text-sm break-words whitespace-pre-wrap">
            {linesOf(field).map((line, i) => (
              <li
                key={i}
                dir="auto"
                className={
                  line.kind === 'added'
                    ? 'bg-ok-bg text-ok'
                    : line.kind === 'removed'
                      ? 'bg-err-bg text-err line-through'
                      : 'text-mute'
                }
              >
                {line.kind === 'same' ? null : <span className="sr-only">{t(line.kind)}: </span>}
                {line.text || ' '}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
