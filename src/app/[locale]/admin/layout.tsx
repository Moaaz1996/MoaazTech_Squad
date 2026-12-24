import type { ReactNode } from 'react';

import { themeForRequest } from '@/app/_server/theme';
import { ThemeSync } from '@/components/theme-sync';

export { staffMetadata as generateMetadata } from '@/app/_server/staff-metadata';

/** CR-020 C3 (ADR-038): the admin portal. Its pages check the staff session themselves. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ThemeSync theme={await themeForRequest()} />
      {children}
    </>
  );
}
