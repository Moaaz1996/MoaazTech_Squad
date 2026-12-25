import { useFormatter, useTranslations } from 'next-intl';

import { SectionTitle } from '../ui/card';
import { HINT } from '../ui/field';
import { Table } from '../ui/table';

/** API `Place`, with the address for staff who may see members. */
export interface StaffPlace {
  id: string;
  state: 'free' | 'invited' | 'member';
  email: string | null;
  tokenLimit: number | null;
  parts: { platformSearches: number; activeTasks: number };
  addOns: { platformSearches: number; activeTasks: number };
  used: { tokens: number; platformSearches: number; activeTasks: number };
}

/** US-137 (RULE-157): the places of a team with their parts and use. Read only: the owner of the team divides the totals. */
export function AccountPlaces({ places }: { places: StaffPlace[] }) {
  const t = useTranslations('admin.places');
  const format = useFormatter();
  const extra = (left: number) => (left ? ` + ${format.number(left)}` : '');
  const who = (place: StaffPlace) =>
    place.email ? (
      <bdi dir="ltr" className="break-all">
        {place.email}
      </bdi>
    ) : (
      t(`state_${place.state}`)
    );

  return (
    <section className="mt-8" aria-labelledby="places-title">
      <SectionTitle id="places-title">{t('title')}</SectionTitle>
      <p className={HINT}>{t('help')}</p>
      <div className="mt-3">
        <Table
          caption={t('title')}
          captionHidden
          testId="account-places"
          rows={places}
          rowKey={(p) => p.id}
          rowHeader
          empty={t('empty')}
          columns={[
            { key: 'who', header: t('person'), cell: who },
            {
              key: 'searches',
              header: t('searches'),
              cell: (p) =>
                t('of', { used: p.used.platformSearches, limit: p.parts.platformSearches }) +
                extra(p.addOns.platformSearches),
            },
            {
              key: 'tasks',
              header: t('tasks'),
              cell: (p) =>
                t('of', { used: p.used.activeTasks, limit: p.parts.activeTasks }) +
                extra(p.addOns.activeTasks),
            },
            {
              key: 'tokens',
              header: t('tokens'),
              cell: (p) =>
                p.tokenLimit === null
                  ? format.number(p.used.tokens)
                  : t('of', { used: p.used.tokens, limit: p.tokenLimit }),
            },
          ]}
        />
      </div>
    </section>
  );
}
