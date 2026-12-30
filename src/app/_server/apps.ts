import { appOrigin } from '@/lib/request';
import type { AppProviderId } from '@/modules/apps';

import { container } from './container';

/** The exact address that is registered at Microsoft and Google (SEC-103). */
export const appRedirectUri = (request: Request, provider: AppProviderId) =>
  `${appOrigin(request, container().env.NEXT_PUBLIC_APP_URL)}/api/v1/apps/${provider}/callback`;
