import type { ReactNode } from 'react';

import { ThemeSync } from '@/components/theme-sync';
import { DEFAULT_UI_THEME } from '@/lib/theme';

export { staffMetadata as generateMetadata } from '@/app/_server/staff-metadata';

/** CR-020 C3 (ADR-038): the admin portal. Its pages check the staff session themselves. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ThemeSync theme={DEFAULT_UI_THEME} />
      {children}
    </>
  );
}
