import { openDatabaseAsync } from 'expo-sqlite';
import type { Answers, Attempt, Review } from '@bangla-mock-prep/domain';

export type Draft = {
  attempt: Attempt;
  pending: Answers;
  offset: number;
  review?: Review;
};

let connection: ReturnType<typeof open> | undefined;

async function open() {
  const db = await openDatabaseAsync('mock-prep.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS attempt_cache (
      owner TEXT NOT NULL,
      id TEXT NOT NULL,
      payload TEXT NOT NULL,
      completed INTEGER,
      PRIMARY KEY (owner, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_per_owner
      ON attempt_cache(owner) WHERE completed IS NULL;
  `);
  return db;
}

function database() {
  return connection ??= open().catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
}

export async function cacheDraft(owner: string, draft: Draft) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO attempt_cache(owner, id, payload, completed) VALUES (?, ?, ?, ?)
     ON CONFLICT(owner, id) DO UPDATE SET payload = excluded.payload, completed = excluded.completed`,
    owner, draft.attempt.id, JSON.stringify(draft), draft.attempt.completedAt,
  );
}

export async function cachedDraft(owner: string, id: string): Promise<Draft | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ payload: string }>(
    'SELECT payload FROM attempt_cache WHERE owner = ? AND id = ?', owner, id,
  );
  return row ? JSON.parse(row.payload) as Draft : null;
}

export async function activeDraft(owner: string): Promise<Draft | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ payload: string }>(
    'SELECT payload FROM attempt_cache WHERE owner = ? AND completed IS NULL', owner,
  );
  return row ? JSON.parse(row.payload) as Draft : null;
}

export async function cachedReviews(owner: string) {
  const db = await database();
  const rows = await db.getAllAsync<{ payload: string }>(
    'SELECT payload FROM attempt_cache WHERE owner = ? AND completed IS NOT NULL ORDER BY completed DESC', owner,
  );
  return rows.flatMap(({ payload }) => {
    const { review } = JSON.parse(payload) as Draft;
    return review ? [review] : [];
  });
}
