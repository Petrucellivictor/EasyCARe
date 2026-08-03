import { Pool } from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';
import { env } from './env.js';

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
});

export type Queryable = Pick<Pool | PoolClient, 'query'>;

export async function query<T extends QueryResultRow>(
  executor: Queryable,
  text: string,
  params: ReadonlyArray<unknown> = [],
): Promise<T[]> {
  const result = await executor.query<T>(text, params as unknown[]);
  return result.rows;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
