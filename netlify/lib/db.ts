import { getDatabase } from "@netlify/database";

// Both drivers @netlify/database can hand back (pg.Pool and Neon's Pool)
// share this node-postgres shape, so the app codes against it directly.
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}
interface PoolLike extends Queryable {
  connect(): Promise<Queryable & { release(): void }>;
}

let pool: PoolLike | null = null;

function getPool(): PoolLike {
  if (!pool) pool = getDatabase().pool as unknown as PoolLike;
  return pool;
}

export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await getPool().query(text, params)).rows as T[];
}

export async function tx<T>(fn: (client: Queryable) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
