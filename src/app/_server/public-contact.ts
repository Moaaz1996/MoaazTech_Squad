import type { GlobalDb } from '@/lib/db/types';
import { logger } from '@/lib/logger';

/** CR-031 (RULE-162): the contact address of the landing page. The page never fails because of it. */
export async function publicContactEmail(db: GlobalDb): Promise<string | null> {
  try {
    const [row] = await db.query<{ email: string | null }>(`select app.public_contact_email() as email`);
    return row?.email ?? null;
  } catch (error) {
    logger.error({ event: 'landing.contact_failed', errorType: (error as Error).name });
    return null;
  }
}
