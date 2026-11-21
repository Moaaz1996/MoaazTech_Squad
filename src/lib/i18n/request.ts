import { getRequestConfig } from 'next-intl/server';

import { resolveRequestConfig } from './request-config';

/** next-intl request configuration (framework glue; logic lives in request-config.ts). */
export default getRequestConfig(({ requestLocale }) => resolveRequestConfig(requestLocale));
