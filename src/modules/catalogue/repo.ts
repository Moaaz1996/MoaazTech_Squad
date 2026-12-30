import { one, type StaffDb } from '@/lib/db/types';

import type { CatalogueSkill } from './schemas';
import { listKnowledge, type CatalogueKnowledge } from './training-repo';

/** SQL of the agent catalogue: only functions of `staff_view`; each reads the staff member and the right again (ADR-044). */
export interface CatalogueAgent {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  aliases: string[];
  disclaimer: 'legal' | 'finance' | 'hr' | null;
  /** Null: nothing published yet. */
  version: number | null;
  enabled: boolean;
  visibility: 'all' | 'restricted';
  allowedAccounts: number;
  /** The Coordinator. */
  builtin: boolean;
  draftVersion: number | null;
  pendingVersion: number | null;
  updatedAt: string;
}

export type VersionState = 'draft' | 'pending_approval' | 'published' | 'rejected';

export interface CatalogueAgentDetail {
  agent: CatalogueAgent;
  versions: {
    version: number;
    state: VersionState;
    isCurrent: boolean;
    author: string | null;
    createdAt: string;
    decidedAt: string | null;
    decisionReason: string | null;
  }[];
  selected: {
    version: number;
    revision: number;
    state: VersionState;
    nameEn: string;
    nameAr: string;
    roleEn: string;
    roleAr: string;
    aliases: string[];
    disclaimer: CatalogueAgent['disclaimer'];
    instructions: string;
    skills: CatalogueSkill[];
    /** RULE-166: the last check of this version; `current` is false when its text changed afterwards. */
    languageCheck: { checkedAt: string; ar: boolean; en: boolean; current: boolean } | null;
    /** RULE-147: its training, oldest first. */
    knowledge: CatalogueKnowledge[];
  };
  plans: { id: string; nameEn: string; nameAr: string }[];
  accountsUsing: number;
  /** Only for the platform owner: the accounts of a restricted agent. */
  accounts?: { id: string; name: string | null }[];
}

/** Who and why: every change is in the audit log (RULE-117). */
export interface CatalogueChange {
  staffId: string;
  requestId: string;
  reason: string;
}

export async function listAgents(db: StaffDb, staffId: string): Promise<CatalogueAgent[]> {
  return one(
    await db.query<{ agents: CatalogueAgent[] }>(`select staff_view.catalogue_agents($1) as agents`, [
      staffId,
    ]),
  ).agents;
}

export async function findAgent(
  db: StaffDb,
  staffId: string,
  agentId: string,
  version: number | null,
): Promise<CatalogueAgentDetail | null> {
  const { detail } = one(
    await db.query<{ detail: CatalogueAgentDetail | null }>(
      `select staff_view.catalogue_agent($1, $2, $3) as detail`,
      [staffId, agentId, version],
    ),
  );
  if (detail) detail.selected.knowledge = await listKnowledge(db, staffId, agentId, detail.selected.version);
  return detail;
}

export async function saveDraft(
  db: StaffDb,
  change: CatalogueChange,
  agentId: string | null,
  content: Record<string, unknown>,
  visibility: string | null,
  submit: boolean,
): Promise<{ catalogue_agent_id: string; version: number; owner_email: string | null }> {
  return one(
    await db.query(`select * from staff_view.save_catalogue_draft($1, $2, $3::jsonb, $4, $5, $6, $7)`, [
      change.staffId,
      agentId,
      content,
      visibility,
      submit,
      change.reason,
      change.requestId,
    ]),
  );
}

/** The address of the author, when somebody else wrote it. */
export async function publish(
  db: StaffDb,
  change: CatalogueChange,
  agentId: string,
  version: number,
  revision: number,
): Promise<string | undefined> {
  const [row] = await db.query<{ author_email: string }>(
    `select author_email from staff_view.publish_catalogue_version($1, $2, $3, $4, $5, $6)`,
    [change.staffId, agentId, version, revision, change.reason, change.requestId],
  );
  return row?.author_email;
}

export async function reject(
  db: StaffDb,
  change: CatalogueChange,
  agentId: string,
  version: number,
): Promise<string | undefined> {
  const [row] = await db.query<{ author_email: string }>(
    `select author_email from staff_view.reject_catalogue_version($1, $2, $3, $4, $5)`,
    [change.staffId, agentId, version, change.reason, change.requestId],
  );
  return row?.author_email;
}

export async function setAgent(
  db: StaffDb,
  change: CatalogueChange,
  agentId: string,
  enabled: boolean | null,
  visibility: string | null,
): Promise<void> {
  await db.query(`select staff_view.set_catalogue_agent($1, $2, $3, $4, $5, $6)`, [
    change.staffId,
    agentId,
    enabled,
    visibility,
    change.reason,
    change.requestId,
  ]);
}

export async function deleteAgent(db: StaffDb, change: CatalogueChange, agentId: string): Promise<void> {
  await db.query(`select staff_view.delete_catalogue_agent($1, $2, $3, $4)`, [
    change.staffId,
    agentId,
    change.reason,
    change.requestId,
  ]);
}

export async function setAccounts(
  db: StaffDb,
  change: CatalogueChange,
  agentId: string,
  accountIds: string[],
): Promise<void> {
  await db.query(`select staff_view.set_catalogue_agent_accounts($1, $2, $3::uuid[], $4, $5)`, [
    change.staffId,
    agentId,
    accountIds,
    change.reason,
    change.requestId,
  ]);
}
