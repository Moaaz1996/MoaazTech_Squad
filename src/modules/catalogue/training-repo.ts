import type { CatalogueSkill } from './schemas';
import { one, type StaffDb, type SystemDb } from '@/lib/db/types';

/** SQL of the training knowledge and the agent test: only functions of `staff_view`; no role reads the tables (ADR-044 §3). */
export type KnowledgeStatus = 'uploading' | 'processing' | 'ready' | 'refused' | 'withdrawn';
export type RefusedReason =
  'no_text' | 'damaged' | 'password' | 'type_not_allowed' | 'too_large' | 'too_slow';

/** API `CatalogueKnowledge`. */
export interface CatalogueKnowledge {
  id: string;
  kind: 'file' | 'text';
  title: string;
  sizeBytes: number;
  status: KnowledgeStatus;
  refusedReason: RefusedReason | null;
  addedBy: string | null;
  addedAt: string;
}

export interface StaffCall {
  staffId: string;
  requestId: string;
}

export async function listKnowledge(
  db: StaffDb,
  staffId: string,
  agentId: string,
  version: number,
): Promise<CatalogueKnowledge[]> {
  return one(
    await db.query<{ items: CatalogueKnowledge[] }>(
      `select staff_view.catalogue_knowledge($1, $2, $3) as items`,
      [staffId, agentId, version],
    ),
  ).items;
}

export interface NewKnowledge {
  id: string;
  kind: 'file' | 'text';
  title: string;
  storageKey: string | null;
  mimeType: string | null;
  sizeBytes: number;
  sha256: string;
}

/** `upload_key`: the file of the item still has to be uploaded to this place. */
export async function addKnowledge(
  db: StaffDb,
  call: StaffCall,
  agentId: string,
  version: number,
  item: NewKnowledge,
  parts: string[],
): Promise<{ item: CatalogueKnowledge; upload_key: string | null }> {
  return one(
    await db.query(`select * from staff_view.add_catalogue_knowledge($1, $2, $3, $4::jsonb, $5::jsonb, $6)`, [
      call.staffId,
      agentId,
      version,
      item,
      { parts },
      call.requestId,
    ]),
  );
}

export interface KnowledgeFile {
  item: CatalogueKnowledge;
  storage_key: string | null;
  mime_type: string;
  size_bytes: number;
  sha256: string;
}

export async function knowledgeFile(
  db: StaffDb,
  staffId: string,
  agentId: string,
  id: string,
): Promise<KnowledgeFile | undefined> {
  const [row] = await db.query<KnowledgeFile>(
    `select * from staff_view.catalogue_knowledge_file($1, $2, $3)`,
    [staffId, agentId, id],
  );
  return row;
}

/** Null: withdrawn or removed meanwhile. */
export async function setKnowledge(
  db: StaffDb,
  staffId: string,
  agentId: string,
  id: string,
  to: { status: 'processing' | 'ready' | 'refused'; reason?: RefusedReason; parts?: string[] },
): Promise<CatalogueKnowledge | null> {
  return one(
    await db.query<{ item: CatalogueKnowledge | null }>(
      `select staff_view.set_catalogue_knowledge($1, $2, $3, $4, $5, $6::jsonb) as item`,
      [staffId, agentId, id, to.status, to.reason ?? null, { parts: to.parts ?? [] }],
    ),
  ).item;
}

export async function removeKnowledge(
  db: StaffDb,
  call: StaffCall,
  agentId: string,
  version: number,
  id: string,
): Promise<void> {
  await db.query(`select staff_view.remove_catalogue_knowledge($1, $2, $3, $4, $5)`, [
    call.staffId,
    agentId,
    version,
    id,
    call.requestId,
  ]);
}

export async function withdrawKnowledge(
  db: StaffDb,
  call: StaffCall,
  agentId: string,
  id: string,
  reason: string,
): Promise<{ item: CatalogueKnowledge; storage_key: string | null }> {
  return one(
    await db.query(`select * from staff_view.withdraw_catalogue_knowledge($1, $2, $3, $4, $5)`, [
      call.staffId,
      agentId,
      id,
      reason,
      call.requestId,
    ]),
  );
}

/** What one test message needs of the version; the place of the day is taken. */
export interface TestStart {
  slug: string;
  isBuiltin: boolean;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  disclaimer: 'legal' | 'finance' | 'hr' | null;
  instructions: string;
  skills: CatalogueSkill[];
  revision: number;
  usageId: string;
  usageIds: string[];
  left: number;
}

export async function startTest(
  db: StaffDb,
  staffId: string,
  agentId: string,
  version: number,
  limit: number,
): Promise<TestStart> {
  return one(
    await db.query<{ start: TestStart }>(`select staff_view.start_agent_test($1, $2, $3, $4) as start`, [
      staffId,
      agentId,
      version,
      limit,
    ]),
  ).start;
}

/** RULE-166: four tests of the day at once, or none. */
export async function startLanguageCheck(
  db: StaffDb,
  staffId: string,
  agentId: string,
  version: number,
  limit: number,
): Promise<TestStart> {
  return one(
    await db.query<{ start: TestStart }>(`select staff_view.start_language_check($1, $2, $3, $4) as start`, [
      staffId,
      agentId,
      version,
      limit,
    ]),
  ).start;
}

export async function saveLanguageCheck(
  db: StaffDb,
  staffId: string,
  agentId: string,
  version: number,
  result: { revision: number; ar: boolean; en: boolean },
): Promise<Date> {
  return one(
    await db.query<{ at: Date }>(`select staff_view.save_language_check($1, $2, $3, $4, $5, $6) as at`, [
      staffId,
      agentId,
      version,
      result.revision,
      result.ar,
      result.en,
    ]),
  ).at;
}

export async function finishTest(
  db: StaffDb,
  staffId: string,
  usageId: string,
  used: { modelId: string; tokensIn: number; tokensOut: number; costMicros: number },
): Promise<void> {
  await db.query(`select staff_view.finish_agent_test($1, $2, $3, $4, $5, $6)`, [
    staffId,
    usageId,
    used.modelId,
    used.tokensIn,
    used.tokensOut,
    used.costMicros,
  ]);
}

export async function searchTestExpertise(
  db: StaffDb,
  staffId: string,
  agentId: string,
  version: number,
  query: string,
  limit: number,
): Promise<string[]> {
  const rows = await db.query<{ content: string }>(
    `select content from staff_view.search_test_expertise($1, $2, $3, $4, $5)`,
    [staffId, agentId, version, query, limit],
  );
  return rows.map((r) => r.content);
}

/** Hourly step: files that no version may use any more. */
export async function expiredFiles(db: SystemDb): Promise<{ id: string; storage_key: string }[]> {
  return db.query(`select id, storage_key from platform.expired_catalogue_files()`);
}

export async function fileDeleted(db: SystemDb, id: string): Promise<void> {
  await db.query(`select platform.catalogue_file_deleted($1)`, [id]);
}
