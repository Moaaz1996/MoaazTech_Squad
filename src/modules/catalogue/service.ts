import type { StaffDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Locale } from '@/lib/i18n/config';

import * as repo from './repo';
import {
  MAX_INSTRUCTION_CHARS,
  type CatalogueAgentCreate,
  type CatalogueAgentPatch,
  type CataloguePublish,
  type CatalogueVersionCreate,
} from './schemas';

export type { CatalogueAgent, CatalogueAgentDetail } from './repo';

/** An e-mail to a staff member: which agent and what happened, never its instructions. Sent after the answer. */
export interface CatalogueNotice {
  kind: 'submitted' | 'published' | 'rejected';
  to: string;
  locale: Locale;
  agentId: string;
  agent: { en: string; ar: string };
}

export interface CatalogueDeps {
  /** Undefined while the staff connection is not configured: the pages answer 503. */
  db: StaffDb | undefined;
  notify: (notice: CatalogueNotice) => void;
}

export interface CatalogueCall {
  staffId: string;
  requestId: string;
  locale: Locale;
}

/**
 * CR-020 C3, CR-023 (US-113, US-128; FR-127; RULE-114, RULE-117; ADR-029, ADR-044 §1): the agents of the platform. A change
 * is a draft first; only the platform owner publishes it, and then it counts from the next answer in every account. The
 * routes check the permission; the database checks it again and writes the audit entry in the same transaction.
 */
export class CatalogueService {
  constructor(private readonly deps: CatalogueDeps) {}

  private get db(): StaffDb {
    const { db } = this.deps;
    if (!db) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'STAFF_DATABASE_URL is not configured.' });
    return db;
  }

  /** API-187. */
  list(staffId: string): Promise<repo.CatalogueAgent[]> {
    return repo.listAgents(this.db, staffId);
  }

  /** API-240: the text of `version`, else of the open draft, else of the published one. */
  async detail(staffId: string, agentId: string, version?: number): Promise<repo.CatalogueAgentDetail> {
    const found = await repo.findAgent(this.db, staffId, agentId, version ?? null);
    if (!found) throw new AppError('NOT_FOUND');
    return found;
  }

  /** API-188: disabled until it is published and switched on. */
  create(call: CatalogueCall, { visibility, ...input }: CatalogueAgentCreate): Promise<repo.CatalogueAgent> {
    return this.saveDraft(call, null, visibility, input);
  }

  /** API-190: the open draft gets this text, or a new draft starts. */
  saveVersion(
    call: CatalogueCall,
    agentId: string,
    input: CatalogueVersionCreate,
  ): Promise<repo.CatalogueAgent> {
    return this.saveDraft(call, agentId, null, input);
  }

  private async saveDraft(
    { staffId, requestId, locale }: CatalogueCall,
    agentId: string | null,
    visibility: string | null,
    { submit, reason, ...content }: CatalogueVersionCreate,
  ): Promise<repo.CatalogueAgent> {
    if ([...content.instructions].length > MAX_INSTRUCTION_CHARS) throw new AppError('INSTRUCTIONS_TOO_LONG');
    const change = { staffId, requestId, reason };
    const saved = await repo.saveDraft(this.db, change, agentId, content, visibility, submit);
    const id = saved.catalogue_agent_id;
    if (saved.owner_email) {
      const agent = { en: content.nameEn, ar: content.nameAr };
      this.deps.notify({ kind: 'submitted', to: saved.owner_email, locale, agentId: id, agent });
    }
    return (await this.detail(staffId, id)).agent;
  }

  /** API-212 (platform owner, after password and app code). Also publishes an older published version again. */
  async publish(
    call: CatalogueCall,
    agentId: string,
    version: number,
    { revision, reason }: CataloguePublish,
  ): Promise<repo.CatalogueAgent> {
    const author = await repo.publish(this.db, { ...call, reason }, agentId, version, revision);
    return this.decided(call, agentId, 'published', author);
  }

  /** API-213 (platform owner): the published version stays. */
  async reject(
    call: CatalogueCall,
    agentId: string,
    version: number,
    reason: string,
  ): Promise<repo.CatalogueAgent> {
    const author = await repo.reject(this.db, { ...call, reason }, agentId, version);
    return this.decided(call, agentId, 'rejected', author);
  }

  private async decided(
    { staffId, locale }: CatalogueCall,
    agentId: string,
    kind: 'published' | 'rejected',
    author: string | undefined,
  ): Promise<repo.CatalogueAgent> {
    const { agent } = await this.detail(staffId, agentId);
    if (author)
      this.deps.notify({
        kind,
        to: author,
        locale,
        agentId,
        agent: { en: agent.nameEn, ar: agent.nameAr },
      });
    return agent;
  }

  /** API-189 (platform owner): on or off for every customer; open to all or for chosen accounts. */
  async change(
    call: CatalogueCall,
    agentId: string,
    { enabled, visibility, reason }: CatalogueAgentPatch,
  ): Promise<repo.CatalogueAgent> {
    await repo.setAgent(this.db, { ...call, reason }, agentId, enabled ?? null, visibility ?? null);
    return (await this.detail(call.staffId, agentId)).agent;
  }

  /** API-191 (platform owner). */
  remove(call: CatalogueCall, agentId: string, reason: string): Promise<void> {
    return repo.deleteAgent(this.db, { ...call, reason }, agentId);
  }

  /** API-192 (platform owner): the accounts of a restricted agent. */
  async setAccounts(
    call: CatalogueCall,
    agentId: string,
    accountIds: string[],
    reason: string,
  ): Promise<{ accountIds: string[] }> {
    await repo.setAccounts(this.db, { ...call, reason }, agentId, accountIds);
    return { accountIds };
  }
}
