import postgres from 'postgres';
import { HttpError } from './http';

let client: postgres.Sql | undefined;

export function database() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new HttpError(503, 'The database is not configured.');
  const ca = process.env.DATABASE_CA_CERT?.trim();
  return client ??= postgres(url, {
    max: 5, prepare: false, connect_timeout: 10, idle_timeout: 20,
    ...(ca && { ssl: { ca, rejectUnauthorized: true } }),
  });
}

export async function withActor<T>(userId: string, operation: (tx: postgres.TransactionSql) => Promise<T>) {
  const [result] = await database().begin(async (tx) => {
    await tx`select set_config('prep.actor_id', ${userId}, true)`;
    return [await operation(tx)];
  });
  return result;
}
