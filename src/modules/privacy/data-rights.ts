import { z } from 'zod';

import { jsonParam, sqlState, type Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { JobQueue } from '@/lib/jobs';
import { STORAGE_PREFIX, type ObjectStore } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';
import type { Notify } from '@/modules/notifications';

import { DELETE_CATEGORIES, orderedCategories, type DeleteCategory } from '@/lib/delete-categories';

import { keyOfRemovedItem, purgeCategories, sweepPlan, type SweepPlan } from './account-data';
import {
  buildExport,
  EXPORT_MAX_BYTES,
  ExportCancelledError,
  ExportTooLargeError,
  type ExportOptions,
} from './export';
import { effectiveMaxBytes, toMb } from '@/lib/storage/limits';

/**
 * Data rights (US-055, US-056; FR-064, FR-065; RULE-062, RULE-063, EC-036; API-102..104).
 *
 * Export: one export at a time (EXPORT_IN_PROGRESS), built by the `privacy.export` job right away (well inside
 * the 24 hours of RULE-063), stored in R2 and kept until 7 days after it was ready; then it is deleted and
 * answers 410. Each download link is a presigned GET valid 15 minutes (CR-007 D-3, TD-060); asking again while the
 * export exists gives a new one. Requesting an export needs a re-authentication (CR-007 D-2, checked in the route).
 *
 * Cancel (CR-016, ENH-003; RULE-086; API-116): an export queued or building for at least 3 minutes can be cancelled,
 * with no re-authentication. Cancel and "the job finishes" are two conditional updates on the same row, so exactly
 * one wins (EC-099): the job marks the export ready only `where status = 'building'` and deletes the ZIP it just
 * stored when no row changed. A cancelled export still counts towards the 3 per day (the request was made).
 *
 * Delete everything (CR-017 RULE-093, owner decisions Q-21, Q-22): after re-authentication (API-007) and the exact
 * phrase, one transaction marks the account `deleting`, removes the rows of the ticked categories only (with their
 * dependencies, CR-017 §3.7; queued jobs of those categories cancelled, EC-036), cancels a pending export (EC-150),
 * re-creates the defaults of the removed Preferences and Agents and records the receipt with the categories. **No
 * session is signed out** and the sign-in settings are never touched (SEC-023). The `privacy.delete_everything` job
 * then deletes the stored objects of the removed items and makes the account active again. With every category
 * ticked this is the full reset of RULE-062. Backups expire within 30 days.
 */
export type ActivityWriter = (
  db: Db,
  accountId: string,
  event: 'export_requested' | 'export_downloaded' | 'export_cancelled' | 'delete_everything',
  metadata: Record<string, string | number | boolean>,
) => Promise<void>;

export interface DataRightsDeps {
  db: Db;
  clock: Clock;
  store: ObjectStore | null;
  jobs: JobQueue;
  notify: Notify;
  activity: ActivityWriter;
  /**
   * CR-017 RULE-093: re-creates, in the caller's transaction, the defaults of a new owner for the removed categories:
   * settings in the current UI language and the in-app notification choices (Preferences), the 8 built-in agents in
   * their original setup (Agents).
   */
  resetDefaults: (
    tx: Db,
    accountId: string,
    uiLanguage: 'ar' | 'en',
    parts: { preferences: boolean; agents: boolean },
  ) => Promise<void>;
  /** Content cap of one export (TD-046); `EXPORT_MAX_BYTES` unless a test lowers it. */
  exportMaxBytes?: number;
  /** Readable-copy options of the export (CR-016, RULE-087); tests replace the PDF writer. */
  exportOptions?: ExportOptions;
  /** CR-008: the object store's per-file limit (null: none). The export ZIP is one stored file. */
  storageMaxFileBytes?: number | null;
}

/** openapi.yaml Export. */
export interface ExportApi {
  id: string;
  status: 'queued' | 'building' | 'ready' | 'expired' | 'failed' | 'cancelled';
  requestedAt: string;
  readyAt: string | null;
  downloadUrl: string | null;
  expiresAt: string | null;
}

/** openapi.yaml DeletionReceipt (CR-017: with the removed categories, in the dialog's order). */
export interface DeletionReceipt {
  deletionId: string;
  requestedAt: string;
  backupsPurgeBy: string;
  categories: DeleteCategory[];
}

/** RULE-062 confirmation phrases (DeleteEverythingRequest). */
export const DELETE_PHRASES = ['DELETE EVERYTHING', 'احذف كل شيء'] as const;

/**
 * Any string is accepted as the phrase; one that does not match is 422 DELETE_CONFIRMATION_MISMATCH. CR-017 RULE-093
 * (EC-146): `categories` is required, at least one of the 13 keys, none repeated; anything else is 400.
 */
export const deleteEverythingSchema = z.strictObject({
  confirmationPhrase: z.string().max(200),
  categories: z
    .array(z.enum(DELETE_CATEGORIES))
    .min(1)
    .max(DELETE_CATEGORIES.length)
    .refine((list) => new Set(list).size === list.length, { message: 'Each category may appear only once.' }),
});
export const exportIdSchema = z.uuid();

/** RULE-086: Cancel is offered, and accepted, once the export has been queued or building for 3 minutes. */
export const EXPORT_CANCEL_AFTER_MS = 3 * 60_000;

/** RULE-063 (CR-007 D-3, TD-060, SEC-011): a download link is valid 15 minutes, never beyond the export's expiry. */
export const EXPORT_LINK_SECONDS = 15 * 60;

interface ExportRow {
  id: string;
  status: ExportApi['status'];
  storage_key: string | null;
  ready_at: Date | null;
  expires_at: Date | null;
  downloaded_at: Date | null;
  created_at: Date;
}

const EXPORT_COLUMNS = `id, status, storage_key, ready_at, expires_at, downloaded_at, created_at`;

function iso(value: Date | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

function exportToApi(row: ExportRow, downloadUrl: string | null = null): ExportApi {
  return {
    id: row.id,
    status: row.status,
    requestedAt: new Date(row.created_at).toISOString(),
    readyAt: iso(row.ready_at),
    downloadUrl,
    expiresAt: iso(row.expires_at),
  };
}

/**
 * TD-050 / DEF-007: when the latest lock of the account's running jobs ends. Such a job may still write a file
 * or a row after the purge; a run never outlives its lock (lock 6 minutes, functions stop at 300 s), so the
 * deletion job waits for that time before sweeping storage, and the account stays `deleting` until then (the
 * database refuses the account-only rows such a job could still create, migration 20261201000000). Every job
 * row of the account is locked first, so a claim racing with this transaction is seen after it commits.
 */
async function runningJobsEnd(tx: Db, accountId: string): Promise<Date | null> {
  const rows = await tx.query<{ status: string; kind: string; locked_until: Date | null }>(
    `select status, kind, locked_until from ops.job where account_id = $1 for update`,
    [accountId],
  );
  let latest: Date | null = null;
  for (const row of rows) {
    if (row.status !== 'running' || row.kind === 'privacy.delete_everything' || !row.locked_until) continue;
    const until = new Date(row.locked_until);
    if (!latest || until > latest) latest = until;
  }
  return latest;
}

function normalisePhrase(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ');
}

export class DataRightsService {
  constructor(private readonly deps: DataRightsDeps) {}

  // --- Export (API-102, API-103) ------------------------------------------------------------------------

  async requestExport(accountId: string): Promise<ExportApi> {
    const { db, clock, jobs } = this.deps;
    const now = clock.now();
    let row: ExportRow;
    let jobId: string | null = null;
    try {
      row = await db.transaction(async (tx) => {
        const [created] = await tx.query<ExportRow>(
          `insert into public.export_job (account_id, status, created_at, updated_at) values ($1, 'queued', $2, $2)
           returning ${EXPORT_COLUMNS}`,
          [accountId, now],
        );
        const inserted = created as ExportRow;
        await this.deps.activity(tx, accountId, 'export_requested', {});
        jobId = await jobs.enqueue(tx, {
          accountId,
          kind: 'privacy.export',
          payload: { exportId: inserted.id },
          dedupeKey: `export:${inserted.id}`,
        });
        return inserted;
      });
    } catch (error) {
      if (sqlState(error) === '23505') throw new AppError('EXPORT_IN_PROGRESS');
      throw error;
    }
    if (jobId) jobs.start(jobId);
    return exportToApi(row);
  }

  private async findExport(accountId: string, id: string): Promise<ExportRow | undefined> {
    const [row] = await this.deps.db.query<ExportRow>(
      `select ${EXPORT_COLUMNS} from public.export_job where account_id = $1 and id = $2`,
      [accountId, id],
    );
    return row;
  }

  /** API-103: status, and a fresh link while the export is ready (410 after its 7 days). */
  async getExport(accountId: string, id: string): Promise<ExportApi> {
    const { db, clock, store } = this.deps;
    const row = await this.findExport(accountId, id);
    if (!row) throw new AppError('NOT_FOUND');
    const now = clock.now();
    if (row.status === 'expired') throw new AppError('GONE');
    if (row.status === 'ready' && row.expires_at && new Date(row.expires_at) <= now) {
      await this.expireOne(accountId, row);
      throw new AppError('GONE');
    }
    if (row.status !== 'ready' || !row.storage_key || !store || !row.expires_at) return exportToApi(row);
    const seconds = Math.min(
      EXPORT_LINK_SECONDS,
      Math.floor((new Date(row.expires_at).getTime() - now.getTime()) / 1000),
    );
    const url = await store.presignGet(row.storage_key, {
      expiresInSeconds: Math.max(1, seconds),
      now,
      filename: `moaaztech-squad-export-${new Date(row.created_at).toISOString().slice(0, 10)}.zip`,
    });
    if (!row.downloaded_at) {
      // FR-067: the first download link of an export is logged once.
      await db.transaction(async (tx) => {
        const marked = await tx.query(
          `update public.export_job set downloaded_at = $3 where account_id = $1 and id = $2 and downloaded_at is null
           returning id`,
          [accountId, id, now],
        );
        if (marked.length > 0) await this.deps.activity(tx, accountId, 'export_downloaded', {});
      });
    }
    return exportToApi(row, url);
  }

  /** Object key of an export's ZIP (also used to find a stray ZIP of a cancelled export). */
  private exportKey(accountId: string, exportId: string): string {
    return `${STORAGE_PREFIX.exports}${accountId}/${exportId}.zip`;
  }

  /**
   * `privacy.export` job: builds, stores and announces the export. Idempotent: a ready export is left alone, and
   * so is a cancelled one (RULE-086): a late or retried run of the job changes nothing.
   */
  async buildExport(accountId: string, exportId: string, lastAttempt: boolean): Promise<void> {
    const { db, clock, store, notify } = this.deps;
    const row = await this.findExport(accountId, exportId);
    if (
      !row ||
      row.status === 'ready' ||
      row.status === 'expired' ||
      row.status === 'failed' ||
      row.status === 'cancelled'
    ) {
      return;
    }
    if (!store) {
      await this.failExport(accountId, exportId, 'STORAGE_NOT_CONFIGURED');
      return;
    }
    // Conditional, so a cancel that happened since the read above is not undone (EC-099).
    const started = await db.query(
      `update public.export_job set status = 'building', updated_at = $3
       where account_id = $1 and id = $2 and status in ('queued', 'building') returning id`,
      [accountId, exportId, clock.now()],
    );
    if (started.length === 0) return;
    try {
      const [settings] = await db.query<{ time_zone: string; ui_language: 'ar' | 'en' }>(
        `select time_zone, ui_language from public.owner_settings where account_id = $1`,
        [accountId],
      );
      const built = await buildExport(
        db,
        store,
        accountId,
        {
          createdAt: clock.now(),
          timeZone: settings?.time_zone ?? DEFAULT_TIME_ZONE,
          language: settings?.ui_language ?? 'en',
        },
        this.exportLimit(),
        { ...this.deps.exportOptions, isCancelled: () => this.isCancelled(accountId, exportId) },
      );
      // CR-008: the ZIP is stored as one file; above the store's per-file limit it fails clearly instead of
      // leaving a partial or broken file.
      const storageLimit = this.deps.storageMaxFileBytes;
      if (typeof storageLimit === 'number' && built.zip.byteLength > storageLimit) {
        throw new ExportTooLargeError();
      }
      // The building can take minutes: do not store a file for an export that was cancelled meanwhile.
      if (await this.isCancelled(accountId, exportId)) return;
      const key = this.exportKey(accountId, exportId);
      await store.put(key, built.zip, 'application/zip');
      const now = clock.now();
      const won = await db.transaction(async (tx) => {
        const ready = await tx.query(
          `update public.export_job set status = 'ready', storage_key = $3, ready_at = $4, size_bytes = $5,
             updated_at = $4 where account_id = $1 and id = $2 and status = 'building' returning id`,
          [accountId, exportId, key, now, built.zip.byteLength],
        );
        if (ready.length === 0) return false;
        await notify(
          {
            accountId,
            type: 'system_alert',
            template: 'exportReady',
            link: '/settings/privacy',
            dedupeKey: `export_ready:${exportId}`,
          },
          tx,
        );
        return true;
      });
      // EC-099: the cancel was recorded first. The ZIP just stored belongs to nobody: delete it.
      if (!won) await store.delete(key);
    } catch (error) {
      // TD-046: too large is final (the same data would be too large again), so it is not retried.
      if (error instanceof ExportTooLargeError) {
        await this.failExport(accountId, exportId, 'EXPORT_TOO_LARGE');
        return;
      }
      if (error instanceof ExportCancelledError) return; // RULE-086: cancelled while building, nothing was stored
      if (lastAttempt) {
        await this.failExport(accountId, exportId, 'EXPORT_FAILED');
        return;
      }
      throw error;
    }
  }

  private async isCancelled(accountId: string, exportId: string): Promise<boolean> {
    return (await this.findExport(accountId, exportId))?.status === 'cancelled';
  }

  /**
   * API-116 (US-094; RULE-086; EC-099, EC-100): cancels an export that is queued or building and at least 3 minutes
   * old. Anything else is `409 CONFLICT` and nothing changes. One conditional update decides against the job's
   * "ready" update. Also cancels the job's queued retry (dedupe key `export:{id}`), deletes a ZIP that was already
   * stored, sends no failed alert and writes the activity log. No re-authentication (owner decision Q-7).
   */
  async cancelExport(accountId: string, id: string): Promise<ExportApi> {
    const { db, clock, store } = this.deps;
    const existing = await this.findExport(accountId, id);
    if (!existing) throw new AppError('NOT_FOUND');
    const now = clock.now();
    const olderThan = new Date(now.getTime() - EXPORT_CANCEL_AFTER_MS);
    const cancelled = await db.transaction(async (tx) => {
      const [row] = await tx.query<ExportRow>(
        `update public.export_job set status = 'cancelled', updated_at = $3
         where account_id = $1 and id = $2 and status in ('queued', 'building') and created_at <= $4
         returning ${EXPORT_COLUMNS}`,
        [accountId, id, now, olderThan],
      );
      if (!row) return null;
      // A retry waiting in the queue must not run again; a run in progress finds `cancelled` and stops.
      await tx.query(
        `update ops.job set status = 'cancelled', last_error_code = 'EXPORT_CANCELLED', updated_at = $3
         where account_id = $1 and dedupe_key = $2 and status = 'queued'`,
        [accountId, `export:${id}`, now],
      );
      await this.deps.activity(tx, accountId, 'export_cancelled', {});
      return row;
    });
    if (!cancelled) throw new AppError('CONFLICT');
    // The job may have stored the ZIP just before the cancel; it deletes it itself when it notices (EC-099), and
    // the nightly clean-up removes any stray one. Deleting here too is harmless and makes it prompt.
    if (store) await store.delete(this.exportKey(accountId, id)).catch(() => undefined);
    return exportToApi(cancelled);
  }

  /** TD-046 content cap, lowered to the store's per-file limit (CR-008). */
  private exportLimit(): number {
    return effectiveMaxBytes(this.deps.exportMaxBytes ?? EXPORT_MAX_BYTES, this.deps.storageMaxFileBytes);
  }

  private async failExport(
    accountId: string,
    exportId: string,
    code: 'STORAGE_NOT_CONFIGURED' | 'EXPORT_FAILED' | 'EXPORT_TOO_LARGE',
  ): Promise<void> {
    const { db, clock, notify } = this.deps;
    // Only a pending export fails: a cancelled one stays cancelled and raises no "failed" alert (RULE-086).
    const failed = await db.query(
      `update public.export_job set status = 'failed', error_code = $3, updated_at = $4
       where account_id = $1 and id = $2 and status in ('queued', 'building') returning id`,
      [accountId, exportId, code, clock.now()],
    );
    if (failed.length === 0) return;
    await notify({
      accountId,
      type: 'system_alert',
      template: code === 'EXPORT_TOO_LARGE' ? 'exportTooLarge' : 'exportFailed',
      // The configured limit (512 MB, or the store's per-file limit when lower), named in the alert.
      params: { maxMb: toMb(effectiveMaxBytes(EXPORT_MAX_BYTES, this.deps.storageMaxFileBytes)) },
      link: '/settings/privacy',
      dedupeKey: `export_failed:${exportId}`,
    });
  }

  private async expireOne(accountId: string, row: ExportRow): Promise<void> {
    if (row.storage_key && this.deps.store) await this.deps.store.delete(row.storage_key);
    await this.deps.db.query(
      `update public.export_job set status = 'expired', storage_key = null, updated_at = $3
       where account_id = $1 and id = $2`,
      [accountId, row.id, this.deps.clock.now()],
    );
  }

  /** Nightly (RULE-063): exports past their 7 days are deleted from storage and marked expired. */
  async expireExports(accountId: string): Promise<number> {
    const rows = await this.deps.db.query<ExportRow>(
      `select ${EXPORT_COLUMNS} from public.export_job
       where account_id = $1 and status = 'ready' and expires_at <= $2`,
      [accountId, this.deps.clock.now()],
    );
    for (const row of rows) await this.expireOne(accountId, row);
    await this.removeCancelledStrays(accountId);
    return rows.length;
  }

  /**
   * RULE-086, EC-099: a ZIP can belong to a cancelled export only when the job stopped between storing the file and
   * noticing the cancel. Cancelled exports of the last 7 days are checked and any ZIP under their key is deleted.
   */
  private async removeCancelledStrays(accountId: string): Promise<void> {
    const { db, clock, store } = this.deps;
    if (!store) return;
    const since = new Date(clock.now().getTime() - 7 * 86_400_000);
    const rows = await db.query<{ id: string }>(
      `select id from public.export_job where account_id = $1 and status = 'cancelled' and updated_at >= $2`,
      [accountId, since],
    );
    for (const row of rows) await store.delete(this.exportKey(accountId, row.id));
  }

  async listExports(accountId: string, limit = 5): Promise<ExportApi[]> {
    const rows = await this.deps.db.query<ExportRow>(
      `select ${EXPORT_COLUMNS} from public.export_job where account_id = $1 order by created_at desc limit $2`,
      [accountId, limit],
    );
    return rows.map((r) => exportToApi(r));
  }

  // --- Delete everything (API-104) ----------------------------------------------------------------------

  async deleteEverything(
    accountId: string,
    request: { phrase: string; categories: readonly DeleteCategory[] },
    meta: { ipHash: string | null; userAgent: string | null },
  ): Promise<DeletionReceipt> {
    const { db, clock, jobs } = this.deps;
    if (!(DELETE_PHRASES as readonly string[]).includes(normalisePhrase(request.phrase))) {
      throw new AppError('DELETE_CONFIRMATION_MISMATCH');
    }
    const categories = orderedCategories(request.categories);
    if (categories.length === 0) throw new AppError('VALIDATION_FAILED'); // the schema refuses it first (EC-146)
    const has = (c: DeleteCategory) => categories.includes(c);
    const now = clock.now();
    const { receipt, jobId } = await db.transaction(async (tx) => {
      await tx.query(`update public.account set status = 'deleting', updated_at = $2 where id = $1`, [
        accountId,
        now,
      ]);
      const [settings] = await tx.query<{ ui_language: 'ar' | 'en' }>(
        `select ui_language from public.owner_settings where account_id = $1`,
        [accountId],
      );
      // SEC-002 (TD-050): read before the purge cancels the running jobs of removed categories.
      const sweepAfter = await runningJobsEnd(tx, accountId);
      const purged = await purgeCategories(tx, accountId, categories, now);
      await this.deps.resetDefaults(tx, accountId, settings?.ui_language ?? 'ar', {
        preferences: has('preferences'),
        agents: has('agents'),
      });
      const [request] = await tx.query<{ id: string; requested_at: Date; backups_purge_by: Date }>(
        `insert into public.deletion_request (account_id, requested_at, created_at, categories, sweep_prefixes)
         values ($1, $2, $2, $3, $4)
         returning id, requested_at, backups_purge_by`,
        [accountId, now, categories, purged.itemPrefixes],
      );
      const deletion = request as { id: string; requested_at: Date; backups_purge_by: Date };
      // FR-067, EC-151: one entry naming the removed categories (keys only, no content), written after the purge
      // so it is there even when the Activity log was removed.
      await tx.query(
        `insert into public.activity_log (account_id, event, ip_hash, user_agent, metadata, created_at)
         values ($1, 'delete_everything', $2, $3, $4::jsonb, $5)`,
        [
          accountId,
          meta.ipHash,
          meta.userAgent,
          jsonParam({
            categories: categories.join(','),
            count: categories.length,
            ...(purged.exportCancelled ? { exportCancelled: true } : {}),
          }),
          now,
        ],
      );
      const id = await jobs.enqueue(tx, {
        accountId,
        kind: 'privacy.delete_everything',
        payload: { deletionId: deletion.id },
        dedupeKey: `delete_everything:${deletion.id}`,
        maxAttempts: 10,
        // TD-050: storage is swept only once every job that was running has stopped (its lock expired).
        ...(sweepAfter && sweepAfter > now ? { runAt: sweepAfter } : {}),
      });
      return {
        jobId: id,
        receipt: {
          deletionId: deletion.id,
          requestedAt: new Date(deletion.requested_at).toISOString(),
          backupsPurgeBy: new Date(deletion.backups_purge_by).toISOString(),
          categories,
        },
      };
    });
    if (jobId) jobs.start(jobId);
    logger.info({ event: 'privacy.delete_everything', categories: categories.length });
    return receipt;
  }

  /** The storage plan of one deletion (CR-017: whole prefixes only where every owning category was removed). */
  private async deletionPlan(
    accountId: string,
    deletionId: string,
  ): Promise<{ completed: boolean; requestedAt: Date; plan: SweepPlan } | null> {
    const [row] = await this.deps.db.query<{
      completed_at: Date | null;
      requested_at: Date;
      categories: string[];
      sweep_prefixes: string[];
    }>(
      `select completed_at, requested_at, categories, sweep_prefixes from public.deletion_request
       where account_id = $1 and id = $2`,
      [accountId, deletionId],
    );
    if (!row) return null;
    const categories = orderedCategories(
      row.categories.filter((c): c is DeleteCategory => (DELETE_CATEGORIES as readonly string[]).includes(c)),
    );
    return {
      completed: Boolean(row.completed_at),
      requestedAt: new Date(row.requested_at),
      plan: sweepPlan(accountId, categories, row.sweep_prefixes),
    };
  }

  /**
   * Deletes the stored objects of a deletion: every object under a prefix owned only by removed categories, and the
   * objects of removed items under a shared prefix (one listing of the account's prefix, never another account's).
   * With `modifiedBefore` (TD-047 late sweep), whole prefixes keep files stored after the deletion.
   */
  private async sweepStorage(accountId: string, plan: SweepPlan, modifiedBefore?: Date): Promise<void> {
    const { store } = this.deps;
    if (!store) return;
    for (const prefix of plan.whole) {
      for (const key of await store.list(prefix, modifiedBefore ? { modifiedBefore } : undefined)) {
        await store.delete(key);
      }
    }
    if (plan.itemPrefixes.length === 0) return;
    const items = new Set(plan.itemPrefixes);
    const shared = [
      ...new Set(plan.itemPrefixes.map((p) => p.slice(0, p.indexOf('/', p.indexOf('/') + 1) + 1))),
    ];
    for (const prefix of shared) {
      if (!prefix.endsWith(`/${accountId}/`)) continue; // only the account's own prefixes (also checked in the DB)
      for (const key of await store.list(prefix)) {
        if (keyOfRemovedItem(key, items)) await store.delete(key);
      }
    }
  }

  /**
   * `privacy.delete_everything` job: the stored objects of the removed categories are deleted (documents and their
   * extracted text, meeting audio and transcripts, exports), then the account is active again. Retried while storage
   * fails; claimed even though the account is `deleting`.
   */
  async finishDeletion(accountId: string, deletionId: string, lastAttempt = false): Promise<void> {
    const { db, clock } = this.deps;
    const deletion = await this.deletionPlan(accountId, deletionId);
    if (!deletion || deletion.completed) return;
    try {
      await this.sweepStorage(accountId, deletion.plan);
    } catch (error) {
      if (!lastAttempt) throw error;
      // Storage kept failing: the rows are gone already, so the account becomes usable again; the receipt stays
      // incomplete and the runner alerts the owner (the job is dead). The nightly sweep (TD-047) deletes the files
      // written before the deletion once storage works again.
      await db.query(`update public.account set status = 'active', updated_at = $2 where id = $1`, [
        accountId,
        clock.now(),
      ]);
      throw error;
    }
    const now = clock.now();
    await db.transaction(async (tx) => {
      await tx.query(
        `update public.deletion_request set completed_at = $3 where account_id = $1 and id = $2`,
        [accountId, deletionId, now],
      );
      // Active again once no other deletion of the account is still open (two deletions can overlap).
      await tx.query(
        `update public.account set status = 'active', updated_at = $2 where id = $1
           and not exists (select 1 from public.deletion_request d where d.account_id = $1 and d.completed_at is null
                           and exists (select 1 from ops.job j where j.account_id = $1
                                       and j.kind = 'privacy.delete_everything' and j.status in ('queued', 'running')
                                       and j.payload ->> 'deletionId' = d.id::text and d.id <> $3))`,
        [accountId, now, deletionId],
      );
    });
  }

  /**
   * Nightly step (TD-047): a deletion whose job gave up because storage kept failing (the account is active again,
   * the receipt incomplete) is swept again: under a prefix owned only by removed categories every object written
   * before the deletion was requested is deleted, never a file the owner stored afterwards; under a shared prefix
   * only the objects of the removed items (CR-017); then the receipt is completed.
   */
  async sweepIncompleteDeletions(accountId: string): Promise<number> {
    const { db, clock, store } = this.deps;
    if (!store) return 0;
    const open = await db.query<{ id: string; requested_at: Date }>(
      `select d.id, d.requested_at from public.deletion_request d
       join public.account a on a.id = d.account_id and a.status = 'active'
       where d.account_id = $1 and d.completed_at is null
         and not exists (select 1 from ops.job j where j.account_id = d.account_id
                         and j.kind = 'privacy.delete_everything' and j.status in ('queued', 'running'))
       order by d.requested_at`,
      [accountId],
    );
    for (const request of open) {
      const deletion = await this.deletionPlan(accountId, request.id);
      if (deletion) await this.sweepStorage(accountId, deletion.plan, new Date(request.requested_at));
      await db.query(
        `update public.deletion_request set completed_at = $3 where account_id = $1 and id = $2 and completed_at is null`,
        [accountId, request.id, clock.now()],
      );
      logger.info({ event: 'privacy.deletion_swept_late', deletionId: request.id });
    }
    return open.length;
  }

  /** The latest deletion receipt (shown on the privacy page). */
  async latestDeletion(
    accountId: string,
  ): Promise<(DeletionReceipt & { completedAt: string | null }) | null> {
    const [row] = await this.deps.db.query<{
      id: string;
      requested_at: Date;
      backups_purge_by: Date;
      completed_at: Date | null;
      categories: string[];
    }>(
      `select id, requested_at, backups_purge_by, completed_at, categories from public.deletion_request
       where account_id = $1 order by requested_at desc limit 1`,
      [accountId],
    );
    if (!row) return null;
    return {
      deletionId: row.id,
      requestedAt: new Date(row.requested_at).toISOString(),
      backupsPurgeBy: new Date(row.backups_purge_by).toISOString(),
      categories: orderedCategories(
        row.categories.filter((c): c is DeleteCategory =>
          (DELETE_CATEGORIES as readonly string[]).includes(c),
        ),
      ),
      completedAt: iso(row.completed_at),
    };
  }
}
