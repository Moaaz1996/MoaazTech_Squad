import type { SystemDb } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import { STORAGE_PREFIX, type ObjectStore } from '@/lib/storage/object-store';
import type { AuthProvider } from '@/modules/auth';

/**
 * CR-020 C7: the platform's own steps of a deletion (ADR-032 §5..§7; RULE-109, RULE-121, RULE-122). Every hour. The database
 * checks each date again, so nothing goes before its 30 days are over. Stored files go first: when the file storage does not
 * answer, the rows stay and the next run tries again.
 */
const BATCH = 50;

export interface DueReminder {
  account_id: string;
  user_id: string;
  email: string;
  organization: string | null;
  delete_after: Date;
  days: 7 | 1;
}

/**
 * RULE-121: owners who are told 7 days and 1 day before the end; a late run sends only the last one that is due.
 * Not for the workspace of the platform owner (`app.customer_account`, RULE-161): it is closed by the portal, not on request.
 */
export async function deletionReminders(db: SystemDb, now: Date): Promise<DueReminder[]> {
  return db.query<DueReminder>(
    `select d.account_id, d.user_id, u.email, d.organization, d.delete_after, d.days
     from (
       select a.id as account_id, app.account_owner(a.id) as user_id, a.delete_after, a.delete_reminded,
              case when a.type = 'organization' then a.name end as organization,
              case when a.delete_after <= $1::timestamptz + interval '1 day' then 1 else 7 end as days
       from app.customer_account a
       where a.state = 'deleting' and a.delete_after > $1::timestamptz
         and a.delete_after <= $1::timestamptz + interval '7 days'
     ) d join public.app_user u on u.id = d.user_id
     where d.delete_reminded is null or d.delete_reminded > d.days
     order by d.delete_after`,
    [now],
  );
}

export async function deletionReminderSent(db: SystemDb, { account_id, days }: DueReminder): Promise<void> {
  await db.query(`update public.account set delete_reminded = $2 where id = $1 and state = 'deleting'`, [
    account_id,
    days,
  ]);
}

async function deleteFiles(store: ObjectStore | null, prefixes: readonly string[]): Promise<void> {
  if (!store) return;
  for (const prefix of prefixes) for (const key of await store.list(prefix)) await store.delete(key);
}

/** Runs one item after the other; one that fails is tried again by the next run and stops no other. */
async function each<T>(
  step: string,
  items: readonly T[],
  work: (item: T) => Promise<boolean>,
): Promise<number> {
  let done = 0;
  for (const item of items) {
    try {
      if (await work(item)) done += 1;
    } catch (error) {
      logger.error({ event: 'jobs.deletion_failed', step, errorType: (error as Error).name });
    }
  }
  if (done > 0) logger.info({ event: 'jobs.deletion_done', step, count: done });
  return done;
}

const isTrue = (rows: { done: boolean }[]) => rows[0]?.done === true;

/** RULE-121: accounts whose 30 days are over, with every file and every row; only a line without content stays. */
async function purgeAccounts(db: SystemDb, store: ObjectStore | null, now: Date): Promise<number> {
  const due = await db.query<{ id: string }>(
    `select id from public.account where state = 'deleting' and delete_after <= $1 order by delete_after limit $2`,
    [now, BATCH],
  );
  return each('accounts', due, async ({ id }) => {
    await deleteFiles(
      store,
      [
        STORAGE_PREFIX.documents,
        STORAGE_PREFIX.docText,
        STORAGE_PREFIX.meetingAudio,
        STORAGE_PREFIX.meetingText,
        STORAGE_PREFIX.exports,
      ].map((prefix) => `${prefix}${id}/`),
    );
    return isTrue(await db.query<{ done: boolean }>(`select app.purge_account($1, $2) as done`, [id, now]));
  });
}

/** RULE-109, EC-195: what a person who left 30 days ago kept for themselves. Shared knowledge stays. */
async function purgeFormerMembers(db: SystemDb, store: ObjectStore | null, now: Date): Promise<number> {
  const due = await db.query<{ account_id: string; user_id: string }>(
    `select account_id, user_id from public.membership
     where state <> 'active' and private_purge_at <= $1 order by private_purge_at limit $2`,
    [now, BATCH],
  );
  return each('former_members', due, async ({ account_id: account, user_id: user }) => {
    const files = await db.query<{ kind: 'document' | 'meeting' | 'export'; id: string }>(
      `select 'document' as kind, id from public.document
         where account_id = $1 and owner_user_id = $2 and (share_scope = 'private' or purpose = 'context')
       union all select 'meeting', id from public.meeting where account_id = $1 and owner_user_id = $2
       union all select 'export', id from public.export_job where account_id = $1 and owner_user_id = $2`,
      [account, user],
    );
    const prefixesOf = {
      document: [STORAGE_PREFIX.documents, STORAGE_PREFIX.docText],
      meeting: [STORAGE_PREFIX.meetingAudio, STORAGE_PREFIX.meetingText],
      export: [STORAGE_PREFIX.exports],
    };
    await deleteFiles(
      store,
      files.flatMap(({ kind, id }) => prefixesOf[kind].map((prefix) => `${prefix}${account}/${id}`)),
    );
    return isTrue(
      await db.query<{ done: boolean }>(`select app.purge_member_items($1, $2, $3) as done`, [
        account,
        user,
        now,
      ]),
    );
  });
}

/** RULE-122: last, because the personal account and the private items of the person must be gone. */
async function eraseLogins(
  db: SystemDb,
  provider: Pick<AuthProvider, 'deleteUser'>,
  now: Date,
): Promise<number> {
  const due = await db.query<{ user_id: string }>(
    `select user_id from identity.login where state = 'deleting' and delete_after <= $1 order by delete_after limit $2`,
    [now, BATCH],
  );
  return each('logins', due, async ({ user_id: user }) => {
    if (!isTrue(await db.query<{ done: boolean }>(`select app.erase_login($1, $2) as done`, [user, now])))
      return false;
    await provider.deleteUser(user); // `identity.login`, with sessions and sign-in activity, goes with it
    return true;
  });
}

export async function purgeDeleted(
  db: SystemDb,
  store: ObjectStore | null,
  provider: Pick<AuthProvider, 'deleteUser'>,
  now: Date,
): Promise<{ accounts: number; formerMembers: number; logins: number }> {
  return {
    accounts: await purgeAccounts(db, store, now),
    formerMembers: await purgeFormerMembers(db, store, now),
    logins: await eraseLogins(db, provider, now),
  };
}

/** CR-035 (RULE-154, RULE-156 g): connections 30 days after the plan stopped to include them, and the content of old cards. */
export async function cleanUpAppLinks(db: SystemDb, store: ObjectStore | null, now: Date): Promise<number> {
  const [row] = await db.query<{ n: number }>(`select app.clean_up_app_links($1) as n`, [now]);
  if (row?.n) logger.info({ event: 'jobs.deletion_done', step: 'app_links', count: row.n });
  // EC-348: files from Google whose connection ended by itself; the rows are already gone.
  if (store) {
    const due = await db.query<{ storage_key: string }>(
      `select storage_key from ops.storage_deletion limit 500`,
    );
    for (const { storage_key: key } of due) {
      await store.delete(key);
      await db.query(`delete from ops.storage_deletion where storage_key = $1`, [key]);
    }
  }
  return row?.n ?? 0;
}
