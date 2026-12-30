import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { ActivityEvent, ActivityMetadata, RequestMeta } from '@/modules/auth';

import {
  baselineKeysFor,
  buildSystemPrompt,
  type AnswerLanguage,
  type BaselineKey,
  type DisclaimerKind,
} from './baseline';
import { confidentialTextFor, type ConfidentialText } from './confidentiality';
import * as repo from './repo';
import type { AgentSkill } from './repo';
import type { AgentAvailabilityInput, AgentColour, UpdateAgentInput, WebSearchMode } from './schemas';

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
  /** RULE-146: it takes a place of the plan, also while it is off. */
  chosen: boolean;
  /** RULE-114: in an organization, every member or chosen ones. */
  availability: 'all' | 'chosen';
  /** The person who asks may use it. */
  availableToMe: boolean;
  model: ModelRef | null;
  currentInstructionVersion: number;
  disclaimer: DisclaimerKind | null;
  /** CR-012 (FR-103): the owner's chosen colour, or null for automatic. */
  colour: AgentColour | null;
}

/** API-211 (RULE-131): the mode that was chosen, and the search that is used now. */
export interface AgentWebSearch {
  agentId: string;
  mode: WebSearchMode;
  effective: 'provider' | 'platform' | 'off';
  providerSupported: boolean;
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
    chosen: row.chosen_at !== null,
    availability: row.availability,
    availableToMe: row.available,
    model:
      row.model_connection_id && row.model_id
        ? { connectionId: row.model_connection_id, modelId: row.model_id }
        : null,
    currentInstructionVersion: row.current_version,
    disclaimer: row.disclaimer,
    colour: row.colour ?? null,
  };
}

/**
 * The agents of one account (CR-020 C5, CR-023; RULE-114, RULE-145, RULE-146; ADR-029, ADR-044). Names, role and
 * instructions come from the platform's catalogue (`src/modules/catalogue`); the account chooses agents of its plan and
 * keeps the settings that do not change the agent: model, colour, on and off.
 */
export class AgentService {
  constructor(
    private readonly deps: {
      db: Db;
      activity: (
        tx: Db,
        accountId: string,
        event: ActivityEvent,
        meta: RequestMeta,
        metadata: ActivityMetadata,
      ) => Promise<void>;
      /** ADR-041 §1: the AI provider of this model (null: the default one) searches the web itself. */
      providerSearch: (accountId: string, model: ModelRef | null) => Promise<boolean>;
    },
  ) {}

  /** API-026: the agents of the plan and the chosen ones. `own`: only the chosen ones. */
  async list(accountId: string, filter: { enabled?: boolean; own?: boolean } = {}): Promise<Agent[]> {
    const { db } = this.deps;
    await repo.ensureAgents(db);
    return (await repo.listAgents(db, accountId, filter)).map(toApi);
  }

  /** API-028. An agent outside the plan answers as an unknown one (EC-278). */
  async get(accountId: string, id: string): Promise<Agent> {
    const row = await repo.findAgent(this.deps.db, accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    return toApi(row);
  }

  /** How many agents the account chose, of how many its plan allows. */
  places(accountId: string): Promise<{ chosen: number; limit: number }> {
    return repo.places(this.deps.db, accountId);
  }

  /** RULE-148: without it there is no agenda, and there are no notes, tasks and reminders. */
  hasCoordinator(accountId: string): Promise<boolean> {
    return repo.hasCoordinator(this.deps.db, accountId);
  }

  /**
   * CR-012 API-114 (FR-103, D-3): sets an agent's colour or goes back to automatic (null). Two agents may share a colour.
   * A display preference only: no routing or activity-log entry.
   */
  async setColour(accountId: string, id: string, colour: AgentColour | null): Promise<Agent> {
    await this.get(accountId, id);
    if (!(await repo.setColour(this.deps.db, accountId, id, colour))) throw new AppError('NOT_FOUND');
    return this.get(accountId, id);
  }

  /** The protected baseline of an agent (shown read-only on the agent page). */
  baselineOf(agent: Pick<Agent, 'slug' | 'isBuiltin' | 'disclaimer'>): BaselineKey[] {
    return baselineKeysFor(agent);
  }

  /**
   * API-029: model, on and off. Switching an agent on for the first time is the customer's final choice; the database
   * checks the plan and its number (RULE-146, EC-276). Switching off pauses its active tasks and cancels their queued runs;
   * switching on does not resume them (RULE-068, EC-058).
   */
  async update(accountId: string, id: string, patch: UpdateAgentInput): Promise<Agent> {
    return this.deps.db.transaction(async (tx) => {
      const current = await repo.findAgent(tx, accountId, id, { forUpdate: true });
      if (!current) throw new AppError('NOT_FOUND');
      if (patch.model && !(await repo.chatConnectionExists(tx, accountId, patch.model.connectionId))) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: [{ field: 'model.connectionId', message: 'Unknown chat connection.' }],
        });
      }
      if (patch.enabled === false && current.is_coordinator && current.chosen_at) {
        throw new AppError('COORDINATOR_CANNOT_BE_DISABLED', {
          detail: 'The Coordinator delivers reminders, so it stays on.',
        });
      }
      const enabled = patch.enabled === current.enabled ? undefined : patch.enabled;
      await repo.updateAgent(tx, accountId, id, { enabled, model: patch.model });
      if (enabled === false) await repo.pauseTasks(tx, id);
      const row = await repo.findAgent(tx, accountId, id);
      if (!row) throw new AppError('NOT_FOUND');
      return toApi(row);
    });
  }

  /** API-161 (RULE-114): who may use the agent in the organization. */
  async availability(id: string): Promise<{ mode: 'all' | 'chosen'; memberIds: string[] }> {
    const row = await repo.availability(this.deps.db, id);
    if (!row) throw new AppError('NOT_FOUND');
    return { mode: row.mode, memberIds: row.member_ids };
  }

  /** API-162: the others cannot ask it from their next message on; what they already have stays readable (TC-537). */
  async setAvailability(
    accountId: string,
    id: string,
    { mode, memberIds = [] }: AgentAvailabilityInput,
    meta: RequestMeta,
  ) {
    await this.deps.db.transaction(async (tx) => {
      await repo.setAvailability(tx, id, mode, memberIds);
      await this.deps.activity(tx, accountId, 'settings_changed', meta, { fields: 'agentAvailability' });
    });
    return this.availability(id);
  }

  /** RULE-131. A mode the current model cannot follow works like `auto`. */
  async webSearch(accountId: string, id: string): Promise<AgentWebSearch> {
    const row = await repo.findAgent(this.deps.db, accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    const mode = row.web_search_mode;
    const providerSupported = await this.deps.providerSearch(accountId, toApi(row).model);
    const effective =
      mode === 'off' || mode === 'platform' ? mode : providerSupported ? 'provider' : 'platform';
    return { agentId: id, mode, effective, providerSupported };
  }

  /** API-211 (TC-464, TC-465): from the next question on. */
  async setWebSearch(
    accountId: string,
    id: string,
    mode: WebSearchMode,
    meta: RequestMeta,
  ): Promise<AgentWebSearch> {
    const current = await this.webSearch(accountId, id);
    if (mode === current.mode) return current;
    if (mode === 'provider' && !current.providerSupported) throw new AppError('WEB_SEARCH_MODE_UNSUPPORTED');
    await this.deps.db.transaction(async (tx) => {
      await repo.setWebSearchMode(tx, accountId, id, mode);
      await this.deps.activity(tx, accountId, 'settings_changed', meta, { fields: 'agentWebSearch' });
    });
    return this.webSearch(accountId, id);
  }

  /** CR-017 RULE-093 ("Delete everything", category Agents), in the caller's transaction. */
  static resetSettings(tx: Db, accountId: string): Promise<void> {
    return repo.resetSettings(tx, accountId);
  }

  // --- For the chat, report and channel slices --------------------------------------------------------------

  private async instructions(agentId: string): Promise<string> {
    const text = await repo.currentInstructions(this.deps.db, agentId);
    if (text === null) throw new AppError('NOT_FOUND');
    return text;
  }

  /** System prompt: identity + current instructions + protected baseline (RULE-047, RULE-058, RULE-069). */
  async systemPrompt(
    accountId: string,
    agentId: string,
    language: AnswerLanguage,
    skill?: string | null,
  ): Promise<string> {
    const agent = await this.get(accountId, agentId);
    return buildSystemPrompt(agent, await this.instructions(agentId), language, skill);
  }

  /** RULE-085: the agent's instructions and safety rules as compared by the answer check (confidentiality.ts). */
  async confidentialText(
    accountId: string,
    agentId: string,
    skill?: string | null,
  ): Promise<ConfidentialText> {
    const agent = await this.get(accountId, agentId);
    return confidentialTextFor(agent, await this.instructions(agentId), skill);
  }

  /** API-250 (RULE-164): the skills of the agents that this person may use now, never their method. */
  skills(): Promise<AgentSkill[]> {
    return repo.skills(this.deps.db);
  }

  /** The method of a skill, for the answer of this agent only. Null: it is gone (EC-328). */
  skillMethod(agentId: string, key: string): Promise<string | null> {
    return repo.skillMethod(this.deps.db, agentId, key);
  }

  /** The model assigned to an agent (FR-004), or null to use the primary chat connection's default. */
  async modelFor(accountId: string, agentId: string): Promise<ModelRef | null> {
    return (await this.get(accountId, agentId)).model;
  }
}
