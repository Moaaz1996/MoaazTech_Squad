import { notFound } from 'next/navigation';

import { isAppError } from '@/lib/errors';
import { agentIdSchema, type Agent } from '@/modules/agents';

import { container } from './container';

/** Chat connections offered in model pickers (US-010). */
export async function chatConnections(accountId: string) {
  return (await container().ai.list(accountId))
    .filter((c) => c.purpose === 'chat')
    .map((c) => ({ id: c.id, label: c.label, provider: c.provider, role: c.role }));
}

/** Loads an agent for a page, or renders the 404 page for unknown and malformed ids. */
export async function agentOr404(accountId: string, agentId: string): Promise<Agent> {
  if (!agentIdSchema.safeParse(agentId).success) notFound();
  try {
    return await container().agents.get(accountId, agentId);
  } catch (error) {
    if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
}
