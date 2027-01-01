import { z } from 'zod';

import type { Db } from './db/types';

/** CR-026 (RULE-158): who gets a knowledge item or file besides the person who added it. */
export type ShareScope = 'private' | 'members' | 'account';
/** A table with knowledge: `kb_item` or `document`. */
export type KnowledgeKind = 'kb_item' | 'document';

/** API `SharingScope` (API-163, API-164). */
export const sharingScopeSchema = z
  .strictObject({
    scope: z.enum(['private', 'members', 'account']),
    memberIds: z.array(z.uuid()).max(500).optional(),
  })
  .refine((v) => (v.scope === 'members') === (v.memberIds?.length ?? 0) > 0, {
    message: 'Choose at least one member, only for chosen members.',
    path: ['memberIds'],
  });
export type SharingInput = z.infer<typeof sharingScopeSchema>;

/** API `KnowledgeRights`: what the person of the request may do with an item or a file. */
export interface KnowledgeRights {
  createdByMe: boolean;
  /** The name of somebody else who shares it; null for the own knowledge and for a person who left. */
  createdBy: string | null;
  canEdit: boolean;
  canDelete: boolean;
  /** Null in a personal account, where there is nobody to share with. */
  sharing: { scope: ShareScope; memberIds: string[] } | null;
}

export interface RightsRow {
  owner_user_id: string;
  created_by_me: boolean;
  can_edit: boolean;
  can_delete: boolean;
  /** Null in a personal account. */
  share_scope: ShareScope | null;
  shared_with: string[];
}

/** The {@link RightsRow} columns of a query on `kb_item` or `document` with this alias. */
export const rightsColumns = (kind: KnowledgeKind, t: string) => `${t}.owner_user_id,
  ${t}.owner_user_id = (select app.current_user_id()) as created_by_me,
  app.may_change_knowledge(${t}.owner_user_id, ${t}.share_scope) as can_edit,
  (${t}.owner_user_id = (select app.current_user_id())
    or (${t}.share_scope <> 'private' and (select app.current_member_role()) in ('owner', 'admin'))) as can_delete,
  case when (select a.type from public.account a where a.id = (select app.current_account())) = 'organization'
    then ${t}.share_scope end as share_scope,
  array(select s.user_id from public.${kind}_member s where s.${kind}_id = ${t}.id order by s.user_id) as shared_with`;

/** Only the own knowledge: what a question, a check or a replacement may compare with. */
export const isMine = (t: string) => `${t}.owner_user_id = (select app.current_user_id())`;

export function rightsOf(row: RightsRow, names: ReadonlyMap<string, string>): KnowledgeRights {
  return {
    createdByMe: row.created_by_me,
    createdBy: row.created_by_me ? null : (names.get(row.owner_user_id) ?? null),
    canEdit: row.can_edit,
    canDelete: row.can_delete,
    // A member sees that something is shared, not with whom.
    sharing: row.share_scope && {
      scope: row.share_scope,
      memberIds: row.can_delete && row.share_scope === 'members' ? row.shared_with : [],
    },
  };
}

/** The active people of the organization with the name to show; empty in a personal account. */
export async function teamPeople(db: Db): Promise<{ id: string; name: string }[]> {
  return db.query<{ id: string; name: string }>(`select user_id as id, name from app.team_people()`);
}

/** The names for {@link rightsOf}; asks the database only when somebody else's knowledge is among the rows. */
export async function namesFor(db: Db, rows: readonly RightsRow[]): Promise<Map<string, string>> {
  if (rows.every((r) => r.created_by_me)) return new Map();
  return new Map((await teamPeople(db)).map((p) => [p.id, p.name]));
}

/** Refused by the database with the API's error code when the person may not do it (RULE-158). */
export async function setSharing(
  db: Db,
  kind: KnowledgeKind,
  id: string,
  input: SharingInput,
): Promise<void> {
  await db.query(`select app.set_knowledge_sharing($1, $2, $3, $4::uuid[])`, [
    kind,
    id,
    input.scope,
    input.memberIds ?? [],
  ]);
}

/** What replaces something is shared with the same people. */
export async function copySharing(db: Db, kind: KnowledgeKind, fromId: string, toId: string): Promise<void> {
  await db.query(`select app.copy_knowledge_sharing($1, $2, $3)`, [kind, fromId, toId]);
}

// --- Knowledge of agents that are gone (EC-312) ---------------------------------------------------------------

/** The own live rows that are only for agents this person cannot use any more. */
const lost = (kind: KnowledgeKind) => {
  const scope = kind === 'kb_item' ? 'scope' : 'access_scope';
  const agents = `from public.${kind}_agent x where x.${kind}_id = t.id`;
  return `${isMine('t')} and t.account_id = (select app.current_account()) and t.trashed_at is null and t.${scope} = 'agents'
    ${kind === 'kb_item' ? '' : `and t.purpose = 'knowledge'`}
    and exists (select 1 ${agents}) and not exists (select 1 ${agents} and x.agent_id in (select app.my_agents()))`;
};

export interface KnowledgeAgent {
  id: string;
  nameEn: string;
  nameAr: string;
  /** False: this person cannot use it (any more), but knowledge names it. */
  available: boolean;
  /** For the colour of its label (RULE-187): the built-in slug and the chosen colour. */
  slug: string | null;
  colour: string | null;
}

/** The agents to choose for knowledge, and the others that the visible knowledge names. */
export async function knowledgeAgents(db: Db): Promise<KnowledgeAgent[]> {
  return db.query<KnowledgeAgent>(
    `select * from (
       select a.id, a.name_en as "nameEn", a.name_ar as "nameAr", a.id in (select app.my_agents()) as available,
              case when a.is_builtin then a.slug end as slug, a.colour
       from public.agent a where a.account_id = (select app.current_account())) x
     where x.available or x.id in (select agent_id from public.kb_item_agent union select agent_id from public.document_agent)
     order by x.available desc, x."nameEn"`,
  );
}

export interface LostKnowledge {
  agentIds: string[];
  /** Without the parts of files that are counted in `files`. */
  items: number;
  files: number;
}

/**
 * What the person is asked about: nothing after "Keep", and nothing while no agent at all works (before the agents of a
 * new plan are chosen).
 */
export async function lostKnowledge(db: Db): Promise<LostKnowledge | null> {
  const [row] = await db.query<{
    agent_ids: string[] | null;
    items: string | number;
    files: string | number;
  }>(
    `with i as (select t.id, t.source_document_id from public.kb_item t where not t.agent_lost_kept and ${lost('kb_item')}),
          f as (select t.id from public.document t where not t.agent_lost_kept and ${lost('document')})
     select (select array_agg(distinct a.agent_id) from (
               select agent_id from public.kb_item_agent where kb_item_id in (select id from i)
               union select agent_id from public.document_agent where document_id in (select id from f)) a) as agent_ids,
            (select count(*) from i where source_document_id is null or source_document_id not in (select id from f)) as items, (select count(*) from f) as files
     where exists (select 1 from app.my_agents())`,
  );
  if (!row?.agent_ids) return null;
  return { agentIds: row.agent_ids, items: Number(row.items), files: Number(row.files) };
}

export const lostKnowledgeSchema = z.strictObject({
  action: z.enum(['keep', 'delete']),
  /** The agents the person was asked about; knowledge that was lost since then is asked about later. */
  agentIds: z.array(z.uuid()).min(1).max(200),
});

/** Keeps it without asking again, or moves it to the Trash (RULE-064). */
export async function answerLostKnowledge(
  db: Db,
  input: z.infer<typeof lostKnowledgeSchema>,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const kind of ['kb_item', 'document'] as const) {
      await tx.query(
        `update public.${kind} t set ${input.action === 'keep' ? 'agent_lost_kept = true' : 'trashed_at = $2'}
         where not t.agent_lost_kept and ${lost(kind)} and $2::timestamptz is not null
           and not exists (select 1 from public.${kind}_agent x where x.${kind}_id = t.id and not (x.agent_id = any($1::uuid[])))`,
        [input.agentIds, now],
      );
    }
  });
}
