'use client';

import { useLocale } from 'next-intl';

import { fullLoad } from '../full-load';
import { StaffAppSetup } from './staff-app-setup';

/** The first set-up of the app: a full page load afterwards, because the session is a new one. */
export function EnrolAppScreen() {
  const locale = useLocale();
  return <StaffAppSetup onDone={() => fullLoad(`/${locale}/admin`)} />;
}
