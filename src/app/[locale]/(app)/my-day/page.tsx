import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { coordinatorUser } from '@/app/_server/session';
import { MyDay, type DayAddress } from '@/components/my-day';
import { PageHeader } from '@/components/ui/card';
import { addDays, DAY_VIEWS, EVENT_DAYS, isDate, periodOf } from '@/lib/my-day';
import { isoDate, localParts } from '@/lib/time/local';

/** CR-043 (US-183; RULE-189): My day. A link with only a date opens that day (EC-386). */
export default async function MyDayPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  setRequestLocale((await params).locale);
  const user = await coordinatorUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const query = await searchParams;
  const c = container();
  const [t, settings] = await Promise.all([getTranslations('myDay'), c.settings.get(user.accountId)]);
  const today = isoDate(localParts(c.clock.now(), settings.timeZone));
  const date = isDate(query.date) ? query.date : null;
  const address: DayAddress = {
    view: DAY_VIEWS.find((v) => v === query.view) ?? (date ? 'day' : 'list'),
    date: date ?? today,
    done: query.done === '1',
    all: query.all === '1',
  };
  const list = address.view === 'list';
  const data = await c.coordinator.day(user.accountId, {
    ...periodOf(address.view, list ? today : address.date, settings.timeZone),
    done: address.done,
    list,
    ...(list ? { eventsTo: addDays(today, EVENT_DAYS) } : {}),
    all: address.all,
  });
  const gone = /^(task|reminder):([0-9a-f-]{36})$/.exec(String(query.restore ?? ''));
  return (
    <>
      <PageHeader title={t('pageTitle')} subtitle={t('subtitle')} />
      <MyDay
        data={data}
        address={address}
        rows={(await listPage('my-day', query)).rows}
        restore={gone?.[2] ? { kind: gone[1] === 'task' ? 'task' : 'reminder', id: gone[2] } : null}
      />
    </>
  );
}
