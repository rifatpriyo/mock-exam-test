import {
  gradeAttempt, isChoice, isTopic, toQuestion, topics,
  type AnswerKey, type Answers, type Attempt, type AttemptSource, type Catalog,
  type MockSummary, type Result, type Review, type TopicId,
} from '@bangla-mock-prep/domain';
import { database } from './db';
import { HttpError, isId } from './http';

type AttemptRow = {
  id: string;
  title: string;
  kind: Attempt['kind'];
  questions: AnswerKey[];
  answers: Answers;
  deadline: Date | null;
  completed_at: Date | null;
  server_time: Date;
};

function publicAttempt(row: AttemptRow): Attempt {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    questions: row.questions.map(toQuestion),
    answers: row.answers,
    deadline: row.deadline?.getTime() ?? null,
    serverTime: row.server_time.getTime(),
    completedAt: row.completed_at?.getTime() ?? null,
  };
}

function makeReview(row: AttemptRow): Review {
  if (!row.completed_at) throw new HttpError(409, 'Finish the attempt before opening the review.');
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    completedAt: row.completed_at.getTime(),
    ...gradeAttempt(row.questions, row.answers),
  };
}

export async function catalog(userId: string): Promise<Catalog> {
  const sql = database();
  const [counts, mocks, [active]] = await Promise.all([
    sql<{ topic: TopicId; count: number }[]>`select topic, count(*)::int as count from prep.questions where status = 'published' group by topic`,
    sql<MockSummary[]>`select id, title, minutes, cardinality(question_ids) as "questionCount" from prep.mocks where status = 'published' order by published_at desc`,
    sql<{ id: string }[]>`select id from prep.attempts where user_id = ${userId} and completed_at is null`,
  ]);
  const topicCounts: Catalog['topics'] = { bangla: 0, math: 0, english: 0 };
  for (const { topic, count } of counts) topicCounts[topic] = count;
  return { topics: topicCounts, mocks, activeAttemptId: active?.id ?? null };
}

export function parseSource(body: Record<string, unknown>): AttemptSource {
  if (body.kind === 'practice' && isTopic(body.topic)) return { kind: body.kind, topic: body.topic };
  if (body.kind === 'mock' && isId(body.mockId)) return { kind: body.kind, mockId: body.mockId };
  throw new HttpError(400, 'Choose a valid practice topic or mock.');
}

export async function startAttempt(userId: string, source: AttemptSource) {
  const sql = database();
  const row = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
    const [active] = await tx<AttemptRow[]>`
      select *, clock_timestamp() as server_time from prep.attempts where user_id = ${userId} and completed_at is null
    `;
    if (active) return active;

    let title: string;
    let minutes: number | null = null;
    let questions: AnswerKey[];
    if (source.kind === 'practice') {
      const topic = topics.find(({ id }) => id === source.topic);
      if (!topic) throw new HttpError(400, 'Unknown topic.');
      title = `${topic.name} অনুশীলন`;
      questions = await tx<AnswerKey[]>`
        select id, topic, prompt, options, correct, explanation
        from prep.questions where topic = ${source.topic} and status = 'published' order by random() limit 10
      `;
    } else {
      const [mock] = await tx<{ title: string; minutes: number; question_ids: string[] }[]>`
        select title, minutes, question_ids from prep.mocks where id = ${source.mockId} and status = 'published'
      `;
      if (!mock) throw new HttpError(404, 'This mock is unavailable.');
      title = mock.title;
      minutes = mock.minutes;
      questions = await tx<AnswerKey[]>`
        select question.id, topic, prompt, options, correct, explanation
        from unnest(${tx.array(mock.question_ids)}::uuid[]) with ordinality as item(id, position)
        join prep.questions as question on question.id = item.id and question.status = 'published'
        order by item.position
      `;
      if (questions.length !== mock.question_ids.length) throw new HttpError(409, 'This mock is unavailable.');
    }
    if (!questions.length) throw new HttpError(404, 'There are no published questions for this topic.');
    const [created] = await tx<AttemptRow[]>`
      insert into prep.attempts (user_id, kind, title, questions, deadline)
      values (${userId}, ${source.kind}, ${title}, ${tx.json(questions)}, clock_timestamp() + make_interval(mins => ${minutes}::int))
      returning *, clock_timestamp() as server_time
    `;
    return created;
  });
  return publicAttempt(row);
}

async function findAttempt(userId: string, id: string) {
  const sql = database();
  const [row] = await sql<AttemptRow[]>`
    select *, clock_timestamp() as server_time from prep.attempts where id = ${id} and user_id = ${userId}
  `;
  if (!row) throw new HttpError(404, 'Attempt not found.');
  return row;
}

export async function getAttempt(userId: string, id: string) {
  return publicAttempt(await findAttempt(userId, id));
}

export async function saveAnswers(userId: string, id: string, input: Record<string, unknown>) {
  const entries = Object.entries(input);
  if (entries.length > 100 || entries.some(([key, value]) => !isId(key) || !isChoice(value))) {
    throw new HttpError(400, 'Choose valid answers.');
  }
  const sql = database();
  const row = await sql.begin(async (tx) => {
    const [current] = await tx<AttemptRow[]>`
      select *, clock_timestamp() as server_time from prep.attempts where id = ${id} and user_id = ${userId} for update
    `;
    if (!current) throw new HttpError(404, 'Attempt not found.');
    const validIds = new Set(current.questions.map((question) => question.id));
    if (entries.some(([key]) => !validIds.has(key))) throw new HttpError(400, 'Answer belongs to another attempt.');
    const [updated] = await tx<AttemptRow[]>`
      update prep.attempts set answers = answers || ${tx.json(input as Answers)}::jsonb
      where id = ${id} and completed_at is null and (deadline is null or deadline > clock_timestamp())
      returning *, clock_timestamp() as server_time
    `;
    if (!updated) throw new HttpError(409, 'This attempt is closed. Submit it to see the result.');
    return updated;
  });
  return publicAttempt(row);
}

export async function finishAttempt(userId: string, id: string) {
  const sql = database();
  const [row] = await sql<AttemptRow[]>`
    update prep.attempts set completed_at = least(clock_timestamp(), coalesce(deadline, clock_timestamp()))
    where id = ${id} and user_id = ${userId} and completed_at is null
    returning *, clock_timestamp() as server_time
  `;
  return makeReview(row ?? await findAttempt(userId, id));
}

export async function reviewAttempt(userId: string, id: string) {
  return makeReview(await findAttempt(userId, id));
}

export async function progress(userId: string): Promise<Result[]> {
  const sql = database();
  const rows = await sql<AttemptRow[]>`
    select *, clock_timestamp() as server_time from prep.attempts
    where user_id = ${userId} and completed_at is not null order by completed_at desc
  `;
  return rows.map((row) => {
    const { mistakes, ...summary } = makeReview(row);
    void mistakes;
    return summary;
  });
}
