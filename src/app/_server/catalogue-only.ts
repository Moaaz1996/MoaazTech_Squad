import { AppError } from '@/lib/errors';
import { withApi } from '@/lib/http';

import { requireOwner } from './guards';

/** RULE-114 (EC-202): agents, their names and their instructions change only in the platform's catalogue. */
export const catalogueOnlyError = () => new AppError('FORBIDDEN', { rule: 'RULE-114' });

/** An endpoint that no customer may use since the catalogue: signed out 401, otherwise 403 for everybody. */
export const catalogueOnly = (route: string) =>
  withApi(route, async (request) => {
    await requireOwner(request);
    throw catalogueOnlyError();
  });
