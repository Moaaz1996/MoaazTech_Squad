import { appOrigin } from '@/lib/request';
import { fileIdSchema, type AppProviderId, type AppService } from '@/modules/apps';

import { container } from './container';

/** The exact address that is registered at Microsoft and Google (SEC-103). */
export const appRedirectUri = (request: Request, provider: AppProviderId) =>
  `${appOrigin(request, container().env.NEXT_PUBLIC_APP_URL)}/api/v1/apps/${provider}/callback`;

type FileSources = Awaited<ReturnType<AppService['fileSources']>>;
/** CR-035 (US-148): the connected files of this person, and the files that they just chose in Google's window. */
export async function cloudFilesFor(
  accountId: string,
  query: { app?: string | string[]; files?: string | string[] },
): Promise<FileSources & { picked: { source: FileSources['sources'][number]; ids: string[] } | null }> {
  const { sources, offer } = await container().apps.fileSources(accountId);
  const source = sources.find((s) => s.id === query.app);
  const ids =
    typeof query.files === 'string'
      ? query.files.split(',').filter((id) => fileIdSchema.safeParse(id).success)
      : [];
  return { sources, offer, picked: source && query.files !== undefined ? { source, ids } : null };
}
