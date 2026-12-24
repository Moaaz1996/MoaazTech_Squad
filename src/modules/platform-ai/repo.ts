import type { Sealed } from '@/lib/crypto/envelope';
import { one, toBuffer, type StaffDb } from '@/lib/db/types';
import type { AiProvider } from '@/modules/privacy';

import type { PlatformAiRole } from './schemas';

/** Only through the functions of `staff_view`: no role has a grant on `platform.ai_connection` (ADR-043 §3). */
export interface ConnectionRow {
  role: PlatformAiRole;
  provider: AiProvider;
  label: string;
  key_last4: string;
  status: 'active' | 'invalid' | 'out_of_credit';
  base_url: string | null;
  tested_at: Date;
}

export async function list(db: StaffDb, staffId: string): Promise<ConnectionRow[]> {
  return db.query<ConnectionRow>(`select * from staff_view.platform_ai_connections($1)`, [staffId]);
}

export async function save(
  db: StaffDb,
  c: {
    staffId: string;
    id: string;
    role: PlatformAiRole;
    provider: AiProvider;
    label: string;
    keyLast4: string;
    baseUrl: string | null;
    sealed: Sealed;
    requestId: string;
  },
): Promise<void> {
  const { ciphertext, iv, wrappedDek, kekVersion } = c.sealed;
  await db.query(
    `select staff_view.save_platform_ai_connection($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      c.staffId,
      c.id,
      c.role,
      c.provider,
      c.label,
      c.keyLast4,
      c.baseUrl,
      ciphertext,
      iv,
      wrappedDek,
      kekVersion,
      c.requestId,
    ],
  );
}

export async function remove(
  db: StaffDb,
  staffId: string,
  role: PlatformAiRole,
  requestId: string,
): Promise<boolean> {
  return one(
    await db.query<{ removed: boolean }>(
      `select staff_view.remove_platform_ai_connection($1, $2, $3) as removed`,
      [staffId, role, requestId],
    ),
  ).removed;
}

export async function secret(
  db: StaffDb,
  staffId: string,
  role: PlatformAiRole,
): Promise<{ id: string; provider: AiProvider; baseUrl: string | null; sealed: Sealed } | undefined> {
  const [row] = await db.query<{
    id: string;
    provider: AiProvider;
    base_url: string | null;
    ciphertext: unknown;
    iv: unknown;
    wrapped_dek: unknown;
    kek_version: number;
  }>(`select * from staff_view.platform_ai_secret($1, $2)`, [staffId, role]);
  return (
    row && {
      id: row.id,
      provider: row.provider,
      baseUrl: row.base_url,
      sealed: {
        ciphertext: toBuffer(row.ciphertext),
        iv: toBuffer(row.iv),
        wrappedDek: toBuffer(row.wrapped_dek),
        kekVersion: Number(row.kek_version),
      },
    }
  );
}

export async function setStatus(
  db: StaffDb,
  staffId: string,
  id: string,
  status: ConnectionRow['status'],
): Promise<void> {
  await db.query(`select staff_view.set_platform_ai_status($1, $2, $3)`, [staffId, id, status]);
}
