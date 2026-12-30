import type { Db } from '@/lib/db/types';

import type { DisclaimerKind } from './baseline';
import type { AgentColour, WebSearchMode } from './schemas';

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
  /** RULE-146: null = not chosen. */
  chosen_at: Date | null;
  /** RULE-114: all members of the organization, or chosen ones. */
  availability: 'all' | 'chosen';
  /** The person of the request may use it. */
  available: boolean;
  aliases: string[] | null;
  /** CR-012 (FR-103): palette key, or null = automatic. */
  colour: AgentColour | null;
  /** RULE-131 */
  web_search_mode: WebSearchMode;
}

const AGENT_COLUMNS = `a.id, a.account_id, a.slug, a.name_en, a.name_ar, a.role_en, a.role_ar, a.is_builtin,
  a.is_coordinator, a.enabled, a.disclaimer, a.model_connection_id, a.model_id, a.current_version, a.chosen_at,
  a.availability, app.agent_available(a.id) as available, a.colour, a.web_search_mode,
  (select coalesce(array_agg(al.alias order by al.created_at, al.alias), '{}') from public.agent_alias al
    where al.agent_id = a.id and al.kind = 'alias') as aliases`;

/** The agents the account may see, in the order of its plan (API-026, EC-278). */
const VISIBLE = `public.agent a join app.current_account_agents() v on v.agent_id = a.id`;

/** The rows of agents that are new in the catalogue or in the plan (ADR-029 step 2). */
export async function ensureAgents(db: Db): Promise<void> {
  await db.query(`select app.ensure_account_agents()`);
}

export async function listAgents(
  db: Db,
  accountId: string,
  filter: { enabled?: boolean; own?: boolean } = {},
): Promise<AgentRow[]> {
  return db.query<AgentRow>(
    `select ${AGENT_COLUMNS} from ${VISIBLE}
     where a.account_id = $1 and ($2::boolean is null or a.enabled = $2)
       and (not $3 or a.chosen_at is not null)
     order by v.place, a.name_en`,
    [accountId, filter.enabled ?? null, filter.own ?? false],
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
    `select ${AGENT_COLUMNS} from ${VISIBLE} where a.account_id = $1 and a.id = $2`,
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

/** API-211 (RULE-131) */
export async function setWebSearchMode(
  db: Db,
  accountId: string,
  id: string,
  mode: WebSearchMode,
): Promise<void> {
  await db.query(`update public.agent set web_search_mode = $3 where account_id = $1 and id = $2`, [
    accountId,
    id,
    mode,
  ]);
}

/** RULE-148: the account chose the Coordinator, and this person may use it (RULE-114); a chosen one is always on. */
export async function hasCoordinator(db: Db, accountId: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.agent where account_id = $1 and is_coordinator and chosen_at is not null
       and app.agent_available(id)`,
    [accountId],
  );
  return rows.length > 0;
}

/** RULE-146: places of the plan and how many of them are taken, also by an agent that is off. */
export async function places(db: Db, accountId: string): Promise<{ chosen: number; limit: number }> {
  const [row] = await db.query<{ chosen: number; limit: number }>(
    `select e.enabled_agent_limit as limit,
       (select count(*)::int from public.agent where account_id = $1 and chosen_at is not null) as chosen
     from app.current_account_entitlements() e`,
    [accountId],
  );
  return row ?? { chosen: 0, limit: 0 };
}

/** API-161; the database lets only the owner and the admins of an organization read and change it. */
export async function availability(
  db: Db,
  id: string,
): Promise<{ mode: 'all' | 'chosen'; member_ids: string[] } | undefined> {
  const [row] = await db.query<{ mode: 'all' | 'chosen'; member_ids: string[] }>(
    `select * from app.agent_availability($1)`,
    [id],
  );
  return row;
}

/** API-162: the tracking tasks of members who lose the agent pause in the same step. */
export async function setAvailability(
  db: Db,
  id: string,
  mode: 'all' | 'chosen',
  memberIds: string[],
): Promise<void> {
  await db.query(`select app.set_agent_availability($1, $2, $3::uuid[])`, [id, mode, memberIds]);
}

/** The settings of an account (RULE-114); the database lets the customer role write these columns only. */
export async function updateAgent(
  db: Db,
  accountId: string,
  id: string,
  values: { enabled?: boolean; model?: { connectionId: string; modelId: string } | null },
): Promise<void> {
  if (values.model !== undefined) {
    await db.query(
      `update public.agent set model_connection_id = $3, model_id = $4 where account_id = $1 and id = $2`,
      [accountId, id, values.model?.connectionId ?? null, values.model?.modelId ?? null],
    );
  }
  if (values.enabled !== undefined) {
    await db.query(`update public.agent set enabled = $3 where account_id = $1 and id = $2`, [
      accountId,
      id,
      values.enabled,
    ]);
  }
}

/** CR-017 RULE-093: the settings of every agent as on the first day. A choice stays a choice (RULE-146). */
export async function resetSettings(db: Db, accountId: string): Promise<void> {
  await db.query(
    `update public.agent set model_connection_id = null, model_id = null, colour = null, web_search_mode = 'auto'
     where account_id = $1`,
    [accountId],
  );
  await db.query(
    `update public.agent set enabled = true
     where account_id = $1 and chosen_at is not null and not enabled and not paused_by_platform`,
    [accountId],
  );
}

// --- Scheduled tasks (RULE-068) ------------------------------------------------------------------------

/** RULE-068: the active tasks of an agent that is now off pause, for every member; their waiting runs are cancelled. */
export async function pauseTasks(db: Db, id: string): Promise<void> {
  await db.query(`select app.pause_disabled_agent($1)`, [id]);
}

/** RULE-085: only for the answer of an agent that is on; never for a page or an endpoint. */
export async function currentInstructions(db: Db, id: string): Promise<string | null> {
  const [row] = await db.query<{ text: string | null }>(`select app.current_agent_instructions($1) as text`, [
    id,
  ]);
  return row?.text ?? null;
}

/** API `AgentSkill`: what a customer sees of a skill. */
export interface AgentSkill {
  agentId: string;
  key: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  hintEn: string;
  hintAr: string;
}

export async function skills(db: Db): Promise<AgentSkill[]> {
  return db.query<AgentSkill>(
    `select agent_id as "agentId", key, name_en as "nameEn", name_ar as "nameAr", description_en as "descriptionEn",
            description_ar as "descriptionAr", hint_en as "hintEn", hint_ar as "hintAr" from app.agent_skills()`,
  );
}

export async function skillMethod(db: Db, agentId: string, key: string): Promise<string | null> {
  const [row] = await db.query<{ method: string | null }>(`select app.agent_skill_method($1, $2) as method`, [
    agentId,
    key,
  ]);
  return row?.method ?? null;
}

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
