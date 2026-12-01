import postgres from 'postgres';
import { HttpError } from './http';

let client: postgres.Sql | undefined;

export function database() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new HttpError(503, 'The database is not configured.');
  return client ??= postgres(url, { max: 5, prepare: false, connect_timeout: 10, idle_timeout: 20 });
}
