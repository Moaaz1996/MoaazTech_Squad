import type { Db } from '@/lib/db/types';
import { one } from '@/lib/db/types';

import type { DisclaimerKind } from './baseline';
import type { AgentColour } from './schemas';

export interface AgentRow {
  id: string;
  account_id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  role_en: string;
  role_ar: string;
  is_builtin: boolean;
  is_coordinator: boolean;
  enabled: boolean;
  disclaimer: DisclaimerKind | null;
  model_connection_id: string | null;
  model_id: string | null;
  current_version: number;
  created_at: Date;
  aliases: string[] | null;
  /** CR-012 (FR-103): palette key, or null = automatic. */
  colour: AgentColour | null;
}

export interface VersionRow {
  id: string;
  version_no: number;
  text: string;
  restored_from: number | null;
  created_at: Date;
}

export type AliasKind = 'name_en' | 'name_ar' | 'alias';

/** KB items that only agent $2 of account $1 can see (live items only). */
const ONLY_THIS_AGENT = `k.account_id = $1 and k.scope = 'agents' and k.trashed_at is null
       and exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id and ka.agent_id = $2)
       and not exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id and ka.agent_id <> $2)`;

const AGENT_COLUMNS = `a.id, a.account_id, a.slug, a.name_en, a.name_ar, a.role_en, a.role_ar, a.is_builtin,
  a.is_coordinator, a.enabled, a.disclaimer, a.model_connection_id, a.model_id, a.current_version, a.created_at, a.colour,
  (select coalesce(array_agg(al.alias order by al.created_at, al.alias), '{}') from public.agent_alias al
    where al.agent_id = a.id and al.kind = 'alias') as aliases`;

export async function listAgents(db: Db, accountId: string, enabled?: boolean): Promise<AgentRow[]> {
  return db.query<AgentRow>(
    `select ${AGENT_COLUMNS} from public.agent a
     where a.account_id = $1 and ($2::boolean is null or a.enabled = $2)
     order by a.created_at, a.name_en`,
    [accountId, enabled ?? null],
  );
}

export async function findAgent(
  db: Db,
  accountId: string,
  id: string,
  options: { forUpdate?: boolean } = {},
): Promise<AgentRow | undefined> {
  if (options.forUpdate) {
    await db.query(`select 1 from public.agent where account_id = $1 and id = $2 for update`, [
      accountId,
      id,
    ]);
  }
  const [row] = await db.query<AgentRow>(
    `select ${AGENT_COLUMNS} from public.agent a where a.account_id = $1 and a.id = $2`,
    [accountId, id],
  );
  return row;
}

/** CR-012 API-114: the agent's colour (null = automatic); false when the agent is not in the account. */
export async function setColour(
  db: Db,
  accountId: string,
  id: string,
  colour: AgentColour | null,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `update public.agent set colour = $3 where account_id = $1 and id = $2 returning id`,
    [accountId, id, colour],
  );
  return rows.length > 0;
}

export async function builtinSlugs(db: Db, accountId: string): Promise<string[]> {
  const rows = await db.query<{ slug: string }>(
    `select slug from public.agent where account_id = $1 and is_builtin`,
    [accountId],
  );
  return rows.map((r) => r.slug);
}

export async function slugExists(db: Db, accountId: string, slug: string): Promise<boolean> {
  const rows = await db.query(`select 1 from public.agent where account_id = $1 and slug = $2`, [
    accountId,
    slug,
  ]);
  return rows.length > 0;
}

export async function countEnabled(db: Db, accountId: string): Promise<number> {
  const [row] = await db.query<{ n: number | string }>(
    `select count(*)::int as n from public.agent where account_id = $1 and enabled`,
    [accountId],
  );
  return Number(row?.n ?? 0);
}

/** RULE-067: the plan of the open account, or its own override (ADR-040 §5). */
export async function enabledLimit(db: Db): Promise<number> {
  const [row] = await db.query<{ n: number }>(
    `select enabled_agent_limit as n from app.current_account_entitlements()`,
  );
  return row?.n ?? 0;
}

export async function insertAgent(
  db: Db,
  args: {
    accountId: string;
    slug: string;
    nameEn: string;
    nameAr: string;
    roleEn: string;
    roleAr: string;
    isBuiltin: boolean;
    isCoordinator: boolean;
    enabled: boolean;
    disclaimer: DisclaimerKind | null;
    modelConnectionId: string | null;
    modelId: string | null;
  },
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar, is_builtin, is_coordinator,
       enabled, disclaimer, model_connection_id, model_id, current_version)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1) returning id`,
    [
      args.accountId,
      args.slug,
      args.nameEn,
      args.nameAr,
      args.roleEn,
      args.roleAr,
      args.isBuiltin,
      args.isCoordinator,
      args.enabled,
      args.disclaimer,
      args.modelConnectionId,
      args.modelId,
    ],
  );
  return one(rows).id;
}

/** Allowed agent columns for updates; values are always bound parameters. */
export type AgentColumn =
  | 'name_en'
  | 'name_ar'
  | 'role_en'
  | 'role_ar'
  | 'enabled'
  | 'model_connection_id'
  | 'model_id'
  | 'current_version';

const ALLOWED = new Set<AgentColumn>([
  'name_en',
  'name_ar',
  'role_en',
  'role_ar',
  'enabled',
  'model_connection_id',
  'model_id',
  'current_version',
]);

export async function updateAgent(
  db: Db,
  accountId: string,
  id: string,
  values: Partial<Record<AgentColumn, unknown>>,
): Promise<void> {
  const entries = Object.entries(values).filter(([column]) => ALLOWED.has(column as AgentColumn));
  if (entries.length === 0) return;
  const assignments = entries.map(([column], i) => `${column} = $${i + 3}`).join(', ');
  await db.query(`update public.agent set ${assignments} where account_id = $1 and id = $2`, [
    accountId,
    id,
    ...entries.map(([, value]) => value),
  ]);
}

export async function deleteAgent(db: Db, accountId: string, id: string): Promise<void> {
  await db.query(`delete from public.agent where account_id = $1 and id = $2`, [accountId, id]);
}

// --- Names and aliases (RULE-006) ----------------------------------------------------------------------

/** Normalised forms of the given values, computed by the same SQL function as the unique index. */
export async function normalize(db: Db, values: string[]): Promise<string[]> {
  if (values.length === 0) return [];
  const rows = await db.query<{ n: string }>(
    `select app.normalize_alias(v) as n from unnest($1::text[]) with ordinality as t(v, i) order by i`,
    [values],
  );
  return rows.map((r) => r.n);
}

export interface AliasConflict {
  agentId: string;
  nameEn: string;
  nameAr: string;
  aliasNorm: string;
}

/** Names/aliases already used by another agent (case-insensitive after normalisation). */
export async function findConflicts(
  db: Db,
  accountId: string,
  norms: string[],
  excludeAgentId: string | null,
): Promise<AliasConflict[]> {
  if (norms.length === 0) return [];
  const rows = await db.query<{ agent_id: string; name_en: string; name_ar: string; alias_norm: string }>(
    `select al.agent_id, a.name_en, a.name_ar, al.alias_norm
     from public.agent_alias al join public.agent a on a.id = al.agent_id
     where al.account_id = $1 and al.alias_norm = any($2::text[]) and ($3::uuid is null or al.agent_id <> $3)
     order by a.created_at`,
    [accountId, norms, excludeAgentId],
  );
  return rows.map((r) => ({
    agentId: r.agent_id,
    nameEn: r.name_en,
    nameAr: r.name_ar,
    aliasNorm: r.alias_norm,
  }));
}

export async function replaceAliases(
  db: Db,
  accountId: string,
  agentId: string,
  entries: { alias: string; kind: AliasKind }[],
  options: { skipConflicts?: boolean } = {},
): Promise<void> {
  await db.query(`delete from public.agent_alias where account_id = $1 and agent_id = $2`, [
    accountId,
    agentId,
  ]);
  if (entries.length === 0) return;
  await db.query(
    `insert into public.agent_alias (account_id, agent_id, alias, kind)
     select $1, $2, e.alias, e.kind from unnest($3::text[], $4::text[]) with ordinality as e(alias, kind, i)
     order by e.i
     ${options.skipConflicts ? 'on conflict on constraint agent_alias_norm_uk do nothing' : ''}`,
    [accountId, agentId, entries.map((e) => e.alias), entries.map((e) => e.kind)],
  );
}

// --- Scheduled tasks (RULE-068) ------------------------------------------------------------------------

export async function pauseTasksForDisabledAgent(
  db: Db,
  accountId: string,
  agentId: string,
): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update public.scheduled_task set status = 'paused', paused_reason = 'agent_disabled'
     where account_id = $1 and agent_id = $2 and status = 'active' returning id`,
    [accountId, agentId],
  );
  return rows.length;
}

/** Pending scheduled-run jobs of paused tasks are cancelled (API-029 side effect). */
export async function cancelTaskJobs(db: Db, accountId: string, agentId: string): Promise<void> {
  await db.query(
    `update ops.job set status = 'cancelled'
     where account_id = $1 and status = 'queued' and kind = 'scheduled_task.run'
       and (payload->>'taskId')::uuid in (select id from public.scheduled_task where account_id = $1 and agent_id = $2)`,
    [accountId, agentId],
  );
}

/**
 * Before a custom agent is deleted (API-030), KB items that only this agent could see go to the Trash
 * (owner decision OQ-5; RULE-064: purged after 30 days, restorable). Items also assigned to other agents stay
 * live for them. Returns how many were moved.
 */
export async function trashKbItemsOnlyForAgent(
  db: Db,
  accountId: string,
  agentId: string,
  now: Date,
): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update public.kb_item k set trashed_at = $3
     where ${ONLY_THIS_AGENT}
     returning k.id`,
    [accountId, agentId, now],
  );
  return rows.length;
}

/** Live KB items only this agent can see (RULE-017). */
export async function countPrivateKbItems(db: Db, accountId: string, agentId: string): Promise<number> {
  const [row] = await db.query<{ n: number | string }>(
    `select count(*)::int as n from public.kb_item k where ${ONLY_THIS_AGENT}`,
    [accountId, agentId],
  );
  return Number(row?.n ?? 0);
}

/** Makes the live KB items only `agentId` can see private to `targetId` instead. Returns how many. */
export async function transferPrivateKbItems(
  db: Db,
  accountId: string,
  agentId: string,
  targetId: string,
): Promise<number> {
  const [counted] = await db.query<{ n: number | string }>(
    `select count(*)::int as n from public.kb_item k where ${ONLY_THIS_AGENT}`,
    [accountId, agentId],
  );
  // CR-009 (EC-075, D-9): a knowledge file whose only agent this is now belongs to the receiving agent; its items
  // (live or in the Trash) and pending suggestions follow the file in the same transaction (RULE-076).
  await db.query(
    `insert into public.document_agent (account_id, document_id, agent_id)
     select $1, d.id, $3 from public.document d
     where d.account_id = $1 and d.purpose = 'knowledge' and d.access_scope = 'agents'
       and exists (select 1 from public.document_agent da where da.document_id = d.id and da.agent_id = $2)
       and not exists (select 1 from public.document_agent da where da.document_id = d.id and da.agent_id <> $2)
     on conflict do nothing`,
    [accountId, agentId, targetId],
  );
  // Items not taken from a file keep their own access (D-5).
  await db.query(
    `insert into public.kb_item_agent (account_id, kb_item_id, agent_id)
     select $1, k.id, $3 from public.kb_item k where ${ONLY_THIS_AGENT} and k.source_document_id is null`,
    [accountId, agentId, targetId],
  );
  return Number(counted?.n ?? 0);
}

// --- Instruction versions (RULE-047) -------------------------------------------------------------------

const VERSION_COLUMNS = `id, version_no, text, restored_from, created_at`;

export async function insertVersion(
  db: Db,
  args: { accountId: string; agentId: string; versionNo: number; text: string; restoredFrom: number | null },
): Promise<VersionRow> {
  const rows = await db.query<VersionRow>(
    `insert into public.agent_instruction_version (account_id, agent_id, version_no, text, restored_from)
     values ($1, $2, $3, $4, $5) returning ${VERSION_COLUMNS}`,
    [args.accountId, args.agentId, args.versionNo, args.text, args.restoredFrom],
  );
  return one(rows);
}

/** Newest first; `beforeVersion` continues a page. */
export async function listVersions(
  db: Db,
  accountId: string,
  agentId: string,
  limit: number,
  beforeVersion: number | null,
): Promise<VersionRow[]> {
  return db.query<VersionRow>(
    `select ${VERSION_COLUMNS} from public.agent_instruction_version
     where account_id = $1 and agent_id = $2 and ($3::int is null or version_no < $3)
     order by version_no desc limit $4`,
    [accountId, agentId, beforeVersion, limit],
  );
}

export async function findVersion(
  db: Db,
  accountId: string,
  agentId: string,
  versionId: string,
): Promise<VersionRow | undefined> {
  const [row] = await db.query<VersionRow>(
    `select ${VERSION_COLUMNS} from public.agent_instruction_version
     where account_id = $1 and agent_id = $2 and id = $3`,
    [accountId, agentId, versionId],
  );
  return row;
}

export async function currentVersion(
  db: Db,
  accountId: string,
  agentId: string,
): Promise<VersionRow | undefined> {
  const [row] = await db.query<VersionRow>(
    `select ${VERSION_COLUMNS} from public.agent_instruction_version v
     where v.account_id = $1 and v.agent_id = $2
       and v.version_no = (select current_version from public.agent where id = $2 and account_id = $1)`,
    [accountId, agentId],
  );
  return row;
}

// --- Model references (FR-004) -------------------------------------------------------------------------

export async function chatConnectionExists(
  db: Db,
  accountId: string,
  connectionId: string,
): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.ai_connection where id = $1 and account_id = $2 and purpose = 'chat'`,
    [connectionId, accountId],
  );
  return rows.length > 0;
}
