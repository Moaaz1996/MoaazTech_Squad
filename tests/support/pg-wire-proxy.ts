import net from 'node:net';

/**
 * A TCP proxy that sits between postgres.js and a Postgres server (PGlite over pglite-socket, or a real one)
 * and watches the wire protocol (DEF-017 regression tests).
 *
 * - It records pipelining: a client that sends a new query (`Parse` or `Query`) on a connection while an
 *   earlier one has not reached `ReadyForQuery`. Supavisor transaction mode (Supabase port 6543) hangs on
 *   exactly that, so the application must never do it.
 * - `stall()` stops forwarding the server's answers, like a pooler that froze mid-exchange; the client must
 *   then fail fast with its own time limits instead of waiting for the platform to kill the function.
 */
export interface WireProxy {
  url: string;
  /** Highest number of queries one connection had sent and not yet seen answered. */
  readonly maxInFlight: number;
  /** Queries sent while another one on the same connection was still unanswered. */
  readonly pipelined: number;
  readonly connections: number;
  stall(on?: boolean): void;
  close(): Promise<void>;
}

export async function startWireProxy(target: { host: string; port: number }, database = 'postgres') {
  let maxInFlight = 0;
  let pipelined = 0;
  let connections = 0;
  let stalled = false;
  const sockets = new Set<net.Socket>();

  const server = net.createServer((client) => {
    connections += 1;
    const upstream = net.connect(target.port, target.host);
    sockets.add(client).add(upstream);
    let started = false; // past the startup message
    let ready = false; // first ReadyForQuery seen (end of startup)
    let inFlight = 0; // Sync / Query sent and not yet answered by ReadyForQuery
    let open = false; // a Parse was sent and its Sync has not
    let pending = Buffer.alloc(0);
    let back = Buffer.alloc(0);

    client.on('data', (chunk: Buffer) => {
      upstream.write(chunk);
      pending = Buffer.concat([pending, chunk]);
      for (;;) {
        if (!started) {
          if (pending.length < 8) return;
          const len = pending.readInt32BE(0);
          if (pending.length < len) return;
          const code = pending.readInt32BE(4);
          pending = pending.subarray(len);
          // SSLRequest / GSSENCRequest come before the real startup message.
          if (code !== 80877103 && code !== 80877104) started = true;
          continue;
        }
        if (pending.length < 5) return;
        const type = String.fromCharCode(pending[0] as number);
        const len = pending.readInt32BE(1);
        if (pending.length < len + 1) return;
        pending = pending.subarray(len + 1);
        if (type === 'P' || type === 'Q') {
          if (!open && inFlight > 0) pipelined += 1;
          if (type === 'P') open = true;
        }
        if (type === 'S' || type === 'Q') {
          open = false;
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
        }
      }
    });

    upstream.on('data', (chunk: Buffer) => {
      if (stalled) return; // the "pooler" stops answering
      client.write(chunk);
      back = Buffer.concat([back, chunk]);
      for (;;) {
        if (back.length < 5) return;
        const type = String.fromCharCode(back[0] as number);
        const len = back.readInt32BE(1);
        if (back.length < len + 1) return;
        back = back.subarray(len + 1);
        if (type === 'Z') {
          if (!ready) ready = true;
          else inFlight = Math.max(0, inFlight - 1);
        }
      }
    });

    const end = () => {
      client.destroy();
      upstream.destroy();
      sockets.delete(client);
      sockets.delete(upstream);
    };
    client.on('close', end).on('error', end);
    upstream.on('close', end).on('error', end);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;

  const proxy: WireProxy = {
    url: `postgres://postgres:postgres@127.0.0.1:${port}/${database}`,
    get maxInFlight() {
      return maxInFlight;
    },
    get pipelined() {
      return pipelined;
    },
    get connections() {
      return connections;
    },
    stall(on = true) {
      stalled = on;
    },
    close: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
  return proxy;
}
