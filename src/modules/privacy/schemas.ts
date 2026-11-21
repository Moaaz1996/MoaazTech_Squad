import { z } from 'zod';

import { AI_PROVIDERS } from './providers';

export const transferAckRequestSchema = z.strictObject({
  provider: z.enum(AI_PROVIDERS),
  noticeVersion: z.number().int().min(1),
});
