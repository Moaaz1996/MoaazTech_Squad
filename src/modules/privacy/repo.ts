import { one, type Db } from '@/lib/db/types';

export interface TransferAckRow {
  provider: string;
  notice_version: number;
  acknowledged_at: Date;
}

export async function listAcks(db: Db, accountId: string): Promise<TransferAckRow[]> {
  return db.query<TransferAckRow>(
    `select provider, notice_version, acknowledged_at from public.data_transfer_ack
     where account_id = $1 order by acknowledged_at desc`,
    [accountId],
  );
}

export async function insertAck(
  db: Db,
  args: { accountId: string; provider: string; noticeVersion: number; at: Date },
): Promise<TransferAckRow> {
  await db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version, acknowledged_at)
     values ($1, $2, $3, $4) on conflict (account_id, provider, notice_version) do nothing`,
    [args.accountId, args.provider, args.noticeVersion, args.at],
  );
  const rows = await db.query<TransferAckRow>(
    `select provider, notice_version, acknowledged_at from public.data_transfer_ack
     where account_id = $1 and provider = $2 and notice_version = $3`,
    [args.accountId, args.provider, args.noticeVersion],
  );
  return one(rows);
}

export async function hasAck(
  db: Db,
  accountId: string,
  provider: string,
  noticeVersion: number,
): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.data_transfer_ack where account_id = $1 and provider = $2 and notice_version = $3`,
    [accountId, provider, noticeVersion],
  );
  return rows.length > 0;
}
