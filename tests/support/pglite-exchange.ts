import type { PGlite } from '@electric-sql/pglite';

/**
 * `pglite-socket` serves every connection on one PGlite session and queues single protocol messages. Two queries of
 * different connections can therefore mix: the `Bind` of one meets the unnamed statement that the other has just
 * parsed ("bind message supplies 1 parameters, but prepared statement "" requires 0"). The socket server already
 * keeps the session for one connection while a transaction is open. This makes it do the same from the first message
 * of an extended query until its `Sync`.
 */
const EXCHANGE = new Set(['P', 'B', 'D', 'E', 'C', 'H'].map((type) => type.charCodeAt(0)));
const SYNC = 'S'.charCodeAt(0);

export function keepExchangesTogether(db: PGlite): PGlite {
  let open = false;
  const isInTransaction = db.isInTransaction.bind(db);
  const execProtocolRawStream = db.execProtocolRawStream.bind(db);
  const exec = db.exec.bind(db);

  db.isInTransaction = () => open || isInTransaction();
  db.execProtocolRawStream = async (message, options) => {
    try {
      return await execProtocolRawStream(message, options);
    } finally {
      const type = message[0] as number;
      if (EXCHANGE.has(type)) open = true;
      else if (type === SYNC) open = false;
    }
  };
  // The socket server rolls back when a connection ends in the middle: its exchange is over too.
  db.exec = async (query, options) => {
    if (query === 'ROLLBACK') open = false;
    return exec(query, options);
  };
  return db;
}
