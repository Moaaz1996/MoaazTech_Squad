import { sqlState, type Db } from '@/lib/db/types';
import { AppError, type FieldError } from '@/lib/errors';
import { decodeIntCursor, encodeCursor } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';

import {
  baselineKeysFor,
  buildSystemPrompt,
  type AnswerLanguage,
  type BaselineKey,
  type DisclaimerKind,
} from './baseline';
import { BUILTIN_AGENTS, BUILTIN_SLUGS, type BuiltinAgent } from './builtins';
import { confidentialTextFor, type ConfidentialText } from './confidentiality';
import * as repo from './repo';
import {
  MAX_INSTRUCTION_CHARS,
  type AgentColour,
  type CreateAgentInput,
  type DeleteAgentInput,
  type UpdateAgentInput,
} from './schemas';

/** API ModelRef. */
export interface ModelRef {
  connectionId: string;
  modelId: string;
}

/** API Agent (openapi.yaml). */
export interface Agent {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  aliases: string[];
  isBuiltin: boolean;
  isCoordinator: boolean;
  enabled: boolean;
  model: ModelRef | null;
  currentInstructionVersion: number;
  disclaimer: DisclaimerKind | null;
  /** CR-012 (FR-103): the owner's chosen colour, or null for automatic. */
  colour: AgentColour | null;
}

/** API InstructionVersion. */
export interface InstructionVersion {
  id: string;
  versionNo: number;
  text: string;
  createdAt: string;
  restoredFromVersion: number | null;
}

export interface VersionPage {
  items: InstructionVersion[];
  nextCursor: string | null;
}

export function toApi(row: repo.AgentRow): Agent {
  return {
    id: row.id,
    slug: row.slug,
    nameEn: row.name_en,
    nameAr: row.name_ar,
    roleEn: row.role_en,
    roleAr: row.role_ar,
    aliases: row.aliases ?? [],
    isBuiltin: row.is_builtin,
    isCoordinator: row.is_coordinator,
    enabled: row.enabled,
    model:
      row.model_connection_id && row.model_id
        ? { connectionId: row.model_connection_id, modelId: row.model_id }
        : null,
    currentInstructionVersion: row.current_version,
    disclaimer: row.disclaimer,
    colour: row.colour ?? null,
  };
}

export function versionToApi(row: repo.VersionRow): InstructionVersion {
  return {
    id: row.id,
    versionNo: row.version_no,
    text: row.text,
    createdAt: new Date(row.created_at).toISOString(),
    restoredFromVersion: row.restored_from,
  };
}

/** Characters as Postgres counts them (code points), so the API and the database agree on RULE-047. */
export function charCount(text: string): number {
  return Array.from(text).length;
}

/** RULE-047: 1..8,000 characters, not only spaces. */
export function assertInstructions(text: string, field: string): void {
  if (text.trim().length === 0) {
    throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field, message: 'Instructions are empty.' }] });
  }
  const length = charCount(text);
  if (length > MAX_INSTRUCTION_CHARS) {
    throw new AppError('INSTRUCTIONS_TOO_LONG', {
      detail: `At most ${MAX_INSTRUCTION_CHARS} characters (this text has ${length}).`,
    });
  }
}

/** Display order: the 8 built-ins in their fixed order, then custom agents by creation. */
function sortAgents(rows: repo.AgentRow[]): repo.AgentRow[] {
  const rank = (row: repo.AgentRow) => {
    const i = row.is_builtin ? BUILTIN_SLUGS.indexOf(row.slug) : -1;
    return i === -1 ? BUILTIN_SLUGS.length : i;
  };
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

/** Slug from the English name: lower-case ASCII words joined by "-" (custom agents only). */
export function slugBase(nameEn: string): string {
  const base = nameEn
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return base.length >= 2 ? base : 'agent';
}

type NameEntry = { alias: string; kind: repo.AliasKind; field: string };

function nameEntries(input: { nameEn: string; nameAr: string; aliases: string[] }): NameEntry[] {
  return [
    { alias: input.nameEn, kind: 'name_en', field: 'nameEn' },
    { alias: input.nameAr, kind: 'name_ar', field: 'nameAr' },
    ...input.aliases.map((alias, i) => ({ alias, kind: 'alias' as const, field: `aliases.${i}` })),
  ];
}

function mapConstraintError(error: unknown): never {
  if (error instanceof AppError) throw error;
  const message = error instanceof Error ? error.message : '';
  if (sqlState(error) === '23505') throw new AppError('AGENT_NAME_TAKEN'); // lost a race on RULE-006
  if (message.includes('AGENT_LIMIT_REACHED')) throw new AppError('AGENT_LIMIT_REACHED');
  throw error;
}

async function assertBelowLimit(tx: Db, accountId: string): Promise<void> {
  const limit = await repo.enabledLimit(tx);
  if ((await repo.countEnabled(tx, accountId)) >= limit)
    throw new AppError('AGENT_LIMIT_REACHED', { detail: `At most ${limit} agents can be enabled at once.` });
}

/** Hashed IP and user agent of the request, as the auth module records them. */
export type ActivityMeta = { ipHash: string; userAgent: string | null };

export interface AgentDeps {
  db: Db;
  clock: Clock;
  /** Activity-log writer (the auth module's), called inside the same transaction. */
  activity?: (
    db: Db,
    accountId: string,
    event: 'agent_deleted',
    meta: ActivityMeta | null,
    metadata: Record<string, string | number | boolean>,
  ) => Promise<void>;
}

export class AgentService {
  constructor(private readonly deps: AgentDeps) {}

  // --- Built-ins (FR-001, US-007) -------------------------------------------------------------------------

  /**
   * Seeds the built-in agents that are missing for the account (all 8 for a new owner), each with its names,
   * aliases and instruction version 1. Idempotent; aliases already taken by a custom agent are skipped.
   */
  static async seedBuiltins(db: Db, accountId: string): Promise<number> {
    const existing = new Set(await repo.builtinSlugs(db, accountId));
    const missing = BUILTIN_AGENTS.filter((b) => !existing.has(b.slug));
    for (const builtin of missing) await AgentService.insertBuiltin(db, accountId, builtin);
    return missing.length;
  }

  /**
   * CR-017 RULE-093 ("Delete everything", category Agents): every built-in agent goes back to its original setup in
   * place (names, roles, enabled, no chosen model, no colour, the original aliases and instruction version 1), so its
   * id stays and the data that points at it (past answers, kept tracking tasks and knowledge links) is untouched. The
   * caller has removed the custom agents and every alias and instruction version in the same transaction. A missing
   * built-in agent is added.
   */
  static async resetBuiltins(db: Db, accountId: string): Promise<void> {
    for (const b of BUILTIN_AGENTS) {
      const [row] = await db.query<{ id: string }>(
        `update public.agent set name_en = $3, name_ar = $4, role_en = $5, role_ar = $6, is_coordinator = $7,
           enabled = true, disclaimer = $8, model_connection_id = null, model_id = null, current_version = 1,
           colour = null
         where account_id = $1 and slug = $2 and is_builtin returning id`,
        [accountId, b.slug, b.nameEn, b.nameAr, b.roleEn, b.roleAr, b.isCoordinator, b.disclaimer],
      );
      if (!row) {
        await AgentService.insertBuiltin(db, accountId, b);
        continue;
      }
      const entries = nameEntries(b);
      const norms = await repo.normalize(
        db,
        entries.map((e) => e.alias),
      );
      await repo.replaceAliases(db, accountId, row.id, dedupe(entries, norms), { skipConflicts: true });
      await db.query(`delete from public.agent_instruction_version where account_id = $1 and agent_id = $2`, [
        accountId,
        row.id,
      ]);
      await repo.insertVersion(db, {
        accountId,
        agentId: row.id,
        versionNo: 1,
        text: b.instructions,
        restoredFrom: null,
      });
    }
  }

  private static async insertBuiltin(db: Db, accountId: string, b: BuiltinAgent): Promise<void> {
    const id = await repo.insertAgent(db, {
      accountId,
      slug: b.slug,
      nameEn: b.nameEn,
      nameAr: b.nameAr,
      roleEn: b.roleEn,
      roleAr: b.roleAr,
      isBuiltin: true,
      isCoordinator: b.isCoordinator,
      enabled: true,
      disclaimer: b.disclaimer,
      modelConnectionId: null,
      modelId: null,
    });
    const entries = nameEntries(b);
    const norms = await repo.normalize(
      db,
      entries.map((e) => e.alias),
    );
    await repo.replaceAliases(db, accountId, id, dedupe(entries, norms), { skipConflicts: true });
    await repo.insertVersion(db, {
      accountId,
      agentId: id,
      versionNo: 1,
      text: b.instructions,
      restoredFrom: null,
    });
  }

  private async ensureBuiltins(accountId: string): Promise<void> {
    const { db } = this.deps;
    if ((await repo.builtinSlugs(db, accountId)).length >= BUILTIN_AGENTS.length) return;
    await db.transaction(async (tx) => {
      await AgentService.seedBuiltins(tx, accountId);
    });
  }

  // --- API-026 / API-028 ----------------------------------------------------------------------------------

  async list(accountId: string, filter: { enabled?: boolean } = {}): Promise<Agent[]> {
    await this.ensureBuiltins(accountId); // accounts created before agents existed (slice 1)
    return sortAgents(await repo.listAgents(this.deps.db, accountId, filter.enabled)).map(toApi);
  }

  async get(accountId: string, id: string): Promise<Agent> {
    const row = await repo.findAgent(this.deps.db, accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    return toApi(row);
  }

  // --- CR-012 API-114 (FR-103, D-3) -----------------------------------------------------------------------

  /**
   * Sets an agent's colour or goes back to automatic (null). Built-in and custom, enabled or disabled; two agents
   * may share a colour. A display preference only: no instruction version, routing or activity-log entry.
   */
  async setColour(accountId: string, id: string, colour: AgentColour | null): Promise<Agent> {
    if (!(await repo.setColour(this.deps.db, accountId, id, colour))) throw new AppError('NOT_FOUND');
    return this.get(accountId, id);
  }

  /** The protected baseline of an agent (shown read-only on the agent page). */
  baselineOf(agent: Pick<Agent, 'slug' | 'isBuiltin' | 'disclaimer'>): BaselineKey[] {
    return baselineKeysFor(agent);
  }

  // --- Names and aliases (RULE-006, EC-050) ---------------------------------------------------------------

  private async checkedNames(
    db: Db,
    accountId: string,
    input: { nameEn: string; nameAr: string; aliases: string[] },
    excludeAgentId: string | null,
  ): Promise<{ alias: string; kind: repo.AliasKind }[]> {
    const entries = nameEntries(input);
    const norms = await repo.normalize(
      db,
      entries.map((e) => e.alias),
    );
    const conflicts = await repo.findConflicts(db, accountId, [...new Set(norms)], excludeAgentId);
    if (conflicts.length > 0) {
      const fieldErrors: FieldError[] = entries.flatMap((e, i) =>
        conflicts.some((c) => c.aliasNorm === norms[i])
          ? [{ field: e.field, message: 'Already used by another agent.' }]
          : [],
      );
      const agents = [...new Map(conflicts.map((c) => [c.agentId, c])).values()];
      throw new AppError('AGENT_NAME_TAKEN', {
        detail: `Already used by: ${agents.map((a) => a.nameEn).join(', ')}.`,
        fieldErrors,
        extensions: { agents: agents.map((a) => ({ agentId: a.agentId, name: a.nameEn })) },
      });
    }
    return dedupe(entries, norms);
  }

  private async assertModel(db: Db, accountId: string, model: ModelRef | null | undefined): Promise<void> {
    if (!model) return;
    if (!(await repo.chatConnectionExists(db, accountId, model.connectionId))) {
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'model.connectionId', message: 'Unknown chat connection.' }],
      });
    }
  }

  private async uniqueSlug(db: Db, accountId: string, nameEn: string): Promise<string> {
    const base = slugBase(nameEn);
    for (let n = 1; n < 1000; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (BUILTIN_SLUGS.includes(slug)) continue; // reserved for built-ins
      if (!(await repo.slugExists(db, accountId, slug))) return slug;
    }
    throw new AppError('CONFLICT');
  }

  // --- API-027 --------------------------------------------------------------------------------------------

  async create(accountId: string, input: CreateAgentInput): Promise<Agent> {
    assertInstructions(input.instructions, 'instructions');
    const { db } = this.deps;
    try {
      return await db.transaction(async (tx) => {
        const names = await this.checkedNames(tx, accountId, input, null);
        await this.assertModel(tx, accountId, input.model);
        if (input.enabled) await assertBelowLimit(tx, accountId);
        const id = await repo.insertAgent(tx, {
          accountId,
          slug: await this.uniqueSlug(tx, accountId, input.nameEn),
          nameEn: input.nameEn,
          nameAr: input.nameAr,
          roleEn: input.roleEn,
          roleAr: input.roleAr,
          isBuiltin: false,
          isCoordinator: false,
          enabled: input.enabled,
          disclaimer: null,
          modelConnectionId: input.model?.connectionId ?? null,
          modelId: input.model?.modelId ?? null,
        });
        await repo.replaceAliases(tx, accountId, id, names);
        await repo.insertVersion(tx, {
          accountId,
          agentId: id,
          versionNo: 1,
          text: input.instructions,
          restoredFrom: null,
        });
        const row = await repo.findAgent(tx, accountId, id);
        if (!row) throw new AppError('NOT_FOUND');
        return toApi(row);
      });
    } catch (error) {
      return mapConstraintError(error);
    }
  }

  // --- API-029 --------------------------------------------------------------------------------------------

  /**
   * Edits names, aliases, roles, model or enabled state. Disabling pauses the agent's active scheduled tasks
   * and cancels their queued runs; re-enabling does not resume them (RULE-068, EC-058).
   */
  async update(accountId: string, id: string, patch: UpdateAgentInput): Promise<Agent> {
    const { db } = this.deps;
    try {
      return await db.transaction(async (tx) => {
        const current = await repo.findAgent(tx, accountId, id, { forUpdate: true });
        if (!current) throw new AppError('NOT_FOUND');

        if (patch.nameEn !== undefined || patch.nameAr !== undefined || patch.aliases !== undefined) {
          const names = await this.checkedNames(
            tx,
            accountId,
            {
              nameEn: patch.nameEn ?? current.name_en,
              nameAr: patch.nameAr ?? current.name_ar,
              aliases: patch.aliases ?? current.aliases ?? [],
            },
            id,
          );
          await repo.replaceAliases(tx, accountId, id, names);
        }
        await this.assertModel(tx, accountId, patch.model);

        if (patch.enabled === false && current.is_coordinator) {
          throw new AppError('COORDINATOR_CANNOT_BE_DISABLED', {
            detail: 'The Coordinator delivers reminders and reports, so it is always enabled.',
          });
        }
        if (patch.enabled === true && !current.enabled) {
          await assertBelowLimit(tx, accountId);
        }

        const values: Partial<Record<repo.AgentColumn, unknown>> = {};
        if (patch.nameEn !== undefined) values.name_en = patch.nameEn;
        if (patch.nameAr !== undefined) values.name_ar = patch.nameAr;
        if (patch.roleEn !== undefined) values.role_en = patch.roleEn;
        if (patch.roleAr !== undefined) values.role_ar = patch.roleAr;
        if (patch.enabled !== undefined) values.enabled = patch.enabled;
        if (patch.model !== undefined) {
          values.model_connection_id = patch.model?.connectionId ?? null;
          values.model_id = patch.model?.modelId ?? null;
        }
        await repo.updateAgent(tx, accountId, id, values);

        if (patch.enabled === false && current.enabled) {
          await repo.pauseTasksForDisabledAgent(tx, accountId, id);
          await repo.cancelTaskJobs(tx, accountId, id);
        }
        const row = await repo.findAgent(tx, accountId, id);
        if (!row) throw new AppError('NOT_FOUND');
        return toApi(row);
      });
    } catch (error) {
      return mapConstraintError(error);
    }
  }

  // --- API-030 --------------------------------------------------------------------------------------------

  /** Live KB items only this agent can see (asked about before deleting it, OQ-5). */
  async privateKbItemCount(accountId: string, agentId: string): Promise<number> {
    return repo.countPrivateKbItems(this.deps.db, accountId, agentId);
  }

  /**
   * Deletes a custom agent in one transaction (owner decision OQ-5). Its scheduled tasks go with it and its
   * messages are kept. KB items only it can see go to the Trash (default; RULE-064, restorable for 30 days)
   * or become private to another existing agent of the account. The outcome is written to the activity log.
   */
  async remove(
    accountId: string,
    id: string,
    options: { kbItems: DeleteAgentInput['kbItems'] } = { kbItems: 'trash' },
    meta: ActivityMeta | null = null,
  ): Promise<{ kbItems: number; choice: 'trash' | 'transfer' }> {
    const { db, clock } = this.deps;
    return db.transaction(async (tx) => {
      const current = await repo.findAgent(tx, accountId, id, { forUpdate: true });
      if (!current) throw new AppError('NOT_FOUND');
      if (current.is_builtin) {
        throw new AppError('BUILTIN_AGENT_NOT_DELETABLE', {
          detail: 'Built-in agents can be disabled but not deleted.',
        });
      }
      const choice = options.kbItems === 'trash' ? 'trash' : 'transfer';
      let moved: number;
      if (options.kbItems === 'trash') {
        moved = await repo.trashKbItemsOnlyForAgent(tx, accountId, id, clock.now());
      } else {
        const targetId = options.kbItems.transferTo;
        const target = targetId === id ? undefined : await repo.findAgent(tx, accountId, targetId);
        if (!target) {
          throw new AppError('KB_TRANSFER_TARGET_INVALID', {
            detail: 'Choose another existing agent to receive the knowledge items.',
            fieldErrors: [{ field: 'kbItems.transferTo', message: 'Not another agent of this account.' }],
          });
        }
        moved = await repo.transferPrivateKbItems(tx, accountId, id, target.id);
      }
      await repo.cancelTaskJobs(tx, accountId, id);
      await repo.deleteAgent(tx, accountId, id); // scheduled tasks and the old KB links cascade
      await this.deps.activity?.(tx, accountId, 'agent_deleted', meta, { kbItems: moved, choice });
      return { kbItems: moved, choice };
    });
  }

  // --- API-031 --------------------------------------------------------------------------------------------

  async listVersions(
    accountId: string,
    agentId: string,
    page: { cursor?: string; limit: number },
  ): Promise<VersionPage> {
    const { db } = this.deps;
    const before = decodeIntCursor(page.cursor, 'v');
    if (!(await repo.findAgent(db, accountId, agentId))) throw new AppError('NOT_FOUND');
    const rows = await repo.listVersions(db, accountId, agentId, page.limit + 1, before);
    const items = rows.slice(0, page.limit).map(versionToApi);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > page.limit && last ? encodeCursor({ v: last.versionNo }) : null,
    };
  }

  // --- API-032 / API-033 ----------------------------------------------------------------------------------

  private async appendVersion(
    accountId: string,
    agentId: string,
    source: (tx: Db) => Promise<{ text: string; restoredFrom: number | null }>,
    outer?: Db,
  ): Promise<InstructionVersion> {
    return (outer ?? this.deps.db).transaction(async (tx) => {
      const agent = await repo.findAgent(tx, accountId, agentId, { forUpdate: true });
      if (!agent) throw new AppError('NOT_FOUND');
      const { text, restoredFrom } = await source(tx);
      const latest = await repo.listVersions(tx, accountId, agentId, 1, null);
      const versionNo = (latest[0]?.version_no ?? 0) + 1;
      const row = await repo.insertVersion(tx, { accountId, agentId, versionNo, text, restoredFrom });
      await repo.updateAgent(tx, accountId, agentId, { current_version: versionNo });
      return versionToApi(row);
    });
  }

  /** Every save is a new version (RULE-047). The safety baseline is not part of the text. */
  async saveInstructions(accountId: string, agentId: string, text: string): Promise<InstructionVersion> {
    assertInstructions(text, 'text');
    return this.appendVersion(accountId, agentId, async () => ({ text, restoredFrom: null }));
  }

  /**
   * RULE-048 instruction correction: a new version made from the current text (read under the agent's row lock)
   * and `correct`, inside the caller's transaction when one is given (TD-056: the proposal is accepted in the same
   * transaction, so a process stopped half-way keeps neither).
   */
  async appendCorrection(
    accountId: string,
    agentId: string,
    correct: (current: string) => string,
    tx?: Db,
  ): Promise<InstructionVersion> {
    return this.appendVersion(
      accountId,
      agentId,
      async (inner) => {
        const current = await repo.currentVersion(inner, accountId, agentId);
        if (!current) throw new AppError('NOT_FOUND');
        const text = correct(current.text);
        assertInstructions(text, 'text');
        return { text, restoredFrom: null };
      },
      tx,
    );
  }

  /** Restoring copies an earlier version into a new current version (TC-149). */
  async restoreVersion(accountId: string, agentId: string, versionId: string): Promise<InstructionVersion> {
    return this.appendVersion(accountId, agentId, async (tx) => {
      const source = await repo.findVersion(tx, accountId, agentId, versionId);
      if (!source) throw new AppError('NOT_FOUND');
      return { text: source.text, restoredFrom: source.version_no };
    });
  }

  // --- For the chat, report and channel slices --------------------------------------------------------------

  /** The current instruction text of an agent. */
  async currentInstructions(accountId: string, agentId: string): Promise<string> {
    const row = await repo.currentVersion(this.deps.db, accountId, agentId);
    if (!row) throw new AppError('NOT_FOUND');
    return row.text;
  }

  /** System prompt: identity + current instructions + protected baseline (RULE-047, RULE-058, RULE-069). */
  async systemPrompt(accountId: string, agentId: string, language: AnswerLanguage): Promise<string> {
    const agent = await this.get(accountId, agentId);
    const instructions = await this.currentInstructions(accountId, agentId);
    return buildSystemPrompt(agent, instructions, language);
  }

  /** RULE-085: the agent's instructions and safety rules as compared by the answer check (confidentiality.ts). */
  async confidentialText(accountId: string, agentId: string): Promise<ConfidentialText> {
    const agent = await this.get(accountId, agentId);
    return confidentialTextFor(agent, await this.currentInstructions(accountId, agentId));
  }

  /** The model assigned to an agent (FR-004), or null to use the primary chat connection's default. */
  async modelFor(accountId: string, agentId: string): Promise<ModelRef | null> {
    return (await this.get(accountId, agentId)).model;
  }
}

/** Keeps the first entry of each normalised form: an alias equal to the agent's own name is not stored twice. */
function dedupe(entries: NameEntry[], norms: string[]): { alias: string; kind: repo.AliasKind }[] {
  const seen = new Set<string>();
  return entries.flatMap((e, i) => {
    const norm = norms[i] ?? '';
    if (seen.has(norm)) return [];
    seen.add(norm);
    return [{ alias: e.alias, kind: e.kind }];
  });
}
