'use client';

import { usePathname } from '@/lib/i18n/navigation';
import { WORKSPACE_HOME, workspacePath } from '@/lib/workspace-path';

/** CR-028: the screens of the user app are also shown in the platform owner's workspace of the admin portal. */
export function useInWorkspace(): boolean {
  return usePathname().startsWith(`${WORKSPACE_HOME}/`);
}

/** Where a page of the user app is from here. */
export function useAppPath(): (path: string) => string {
  return useInWorkspace() ? workspacePath : (path) => path;
}
