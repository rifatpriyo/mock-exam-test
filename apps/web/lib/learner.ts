import {
  gradeAttempt, isChoice, isTopic, toQuestion,
  type AnswerKey, type Answers, type AnswerOperation, type AnswerOutcome, type AnswerReceipt,
  type AnswerVersions, type Attempt, type AttemptSource, type Catalog,
  type MockSummary, type Question, type Result, type Review, type TopicId,
} from '@bangla-mock-prep/domain';
import type postgres from 'postgres';
import { database, withActor } from './db';
import { HttpError, isId } from './http';

type AttemptRow = {
  id: string;
  title: string;
  kind: Attempt['kind'];
  questions: Question[];
  answers: Answers;
  deadline: Date | null;
  completed_at: Date | null;
  server_time: Date;
  mock_revision_id: string | null;
  answer_versions: AnswerVersions;
  final_result: Review | null;
};

type GradingRow = AttemptRow & { grading: AnswerKey[] | null };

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
    mockRevisionId: row.mock_revision_id,
    answerVersions: row.answer_versions,
  };
}

function makeReview(row: GradingRow): Review {
  if (row.final_result) return row.final_result;
  if (!row.completed_at) throw new HttpError(409, 'Finish the attempt before opening the review.');
  if (!row.grading) throw new Error('The completed attempt is missing its grading snapshot.');
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    completedAt: row.completed_at.getTime(),
    ...gradeAttempt(row.grading, row.answers),
  };
}

export async function catalog(userId: string): Promise<Catalog> {
  return withActor(userId, async (tx) => {
    const counts = await tx<{ topic: TopicId; count: number }[]>`
      select topic, count(*)::int as count from prep.published_questions group by topic
    `;
    const mocks = await tx<MockSummary[]>`
      select id, title, minutes, question_count as "questionCount"
      from (select distinct on (mock_id) * from prep.published_mock_revisions order by mock_id, revision desc) latest
      order by published_at desc, id
    `;
    const [active] = await tx<Pick<Attempt, 'id' | 'kind'>[]>`select id, kind from prep.attempts where completed_at is null`;
    const topicCounts: Catalog['topics'] = { bangla: 0, math: 0, english: 0, reasoning: 0 };
    for (const { topic, count } of counts) topicCounts[topic] = count;
    return { topics: topicCounts, mocks, activeAttemptId: active?.id ?? null, activeAttemptKind: active?.kind ?? null };
  });
}

export async function publishedQuestions(topic: TopicId) {
  const rows = await database()<Question[]>`
    select id, topic, prompt, options from prep.published_questions
    where topic = ${topic} order by id limit 50
  `;
  return rows.map(toQuestion);
}

export function parseSource(body: Record<string, unknown>): AttemptSource {
  if (body.kind === 'practice' && isTopic(body.topic)) return { kind: body.kind, topic: body.topic };
  if (body.kind === 'mock' && isId(body.mockId)) return { kind: body.kind, mockId: body.mockId };
  if (body.kind === 'retry' && isId(body.attemptId)) return { kind: body.kind, attemptId: body.attemptId };
  throw new HttpError(400, 'Choose a valid practice topic or mock.');
}

export async function startAttempt(userId: string, source: AttemptSource) {
  const row = await withActor(userId, async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
    const [active] = await tx<AttemptRow[]>`
      select *, clock_timestamp() as server_time from prep.attempts where completed_at is null
    `;
    if (active) {
      if (source.kind === 'retry') throw new HttpError(409, 'Finish the current session before retrying mistakes.');
      if (source.kind === 'mock' && active.mock_revision_id !== source.mockId) {
        throw new HttpError(409, 'Finish the current session before starting this mock.');
      }
      return active;
    }

    let title: string;
    let minutes: number | null = null;
    let mockRevisionId: string | null = null;
    let questions: Question[];
    if (source.kind === 'practice') {
      const [topic] = await tx<{ name: string }[]>`select name from public.topics where id = ${source.topic}`;
      if (!topic) throw new HttpError(400, 'Unknown topic.');
      title = `${topic.name} অনুশীলন`;
      questions = await tx<Question[]>`
        select id, topic, prompt, options from prep.published_questions
        where topic = ${source.topic} order by random() limit 10
      `;
    } else if (source.kind === 'retry') {
      const previous = await readReview(tx, source.attemptId);
      title = 'ভুল প্রশ্নের অনুশীলন';
      questions = previous.mistakes.map(toQuestion);
      if (!questions.length) throw new HttpError(409, 'No missed questions to retry.');
    } else {
      const [mock] = await tx<{ id: string; title: string; minutes: number; question_count: number }[]>`
        select id, title, minutes, question_count from prep.published_mock_revisions where id = ${source.mockId}
      `;
      if (!mock) throw new HttpError(404, 'This mock is unavailable.');
      title = mock.title;
      minutes = mock.minutes;
      mockRevisionId = mock.id;
      questions = await tx<Question[]>`
        select id, topic, prompt, options from prep.published_mock_questions
        where mock_revision_id = ${mock.id} order by position
      `;
      if (questions.length !== mock.question_count) throw new HttpError(409, 'This mock is unavailable.');
    }
    if (!questions.length) throw new HttpError(404, 'There are no published questions for this topic.');
    const [created] = await tx<AttemptRow[]>`
      insert into prep.attempts (user_id, kind, title, questions, deadline, mock_revision_id)
      values (${userId}, ${source.kind === 'mock' ? 'mock' : 'practice'}, ${title}, ${tx.json(questions.map(toQuestion))},
        clock_timestamp() + make_interval(mins => ${minutes}::int), ${mockRevisionId})
      returning *, clock_timestamp() as server_time
    `;
    if (source.kind === 'retry') {
      await tx`select prep_private.capture_retry_keys(${created.id}, ${source.attemptId})`;
    } else {
      await tx`select prep_private.capture_attempt_keys(${created.id})`;
    }
    return created;
  });
  return publicAttempt(row);
}

export async function getAttempt(userId: string, id: string) {
  return withActor(userId, async (tx) => {
    const row = await lockAttempt(tx, id);
    return publicAttempt(await closeIfExpired(tx, row));
  });
}

async function lockAttempt(tx: postgres.TransactionSql, id: string) {
  const [row] = await tx<AttemptRow[]>`select * from prep.attempts where id = ${id} for update`;
  if (!row) throw new HttpError(404, 'Attempt not found.');
  const [clock] = await tx<{ server_time: Date; expired: boolean }[]>`
    with sample as materialized (select clock_timestamp() as server_time)
    select sample.server_time, coalesce(a.deadline <= sample.server_time, false) as expired
    from sample cross join prep.attempts a where a.id = ${id}
  `;
  return { ...row, ...clock };
}

function parseOperation(input: unknown): AnswerOperation {
  const { id, questionId, choice, expectedVersion } = (input ?? {}) as Partial<AnswerOperation>;
  if (!isId(id) || !isId(questionId) || !isChoice(choice) || (expectedVersion !== null && !isId(expectedVersion))) {
    throw new HttpError(400, 'Choose a valid answer operation.');
  }
  return { id: id.toLowerCase(), questionId: questionId.toLowerCase(), choice, expectedVersion: expectedVersion?.toLowerCase() ?? null };
}

export async function saveMockAnswer(userId: string, id: string, input: unknown): Promise<AnswerReceipt> {
  const operation = parseOperation(input);
  return withActor(userId, async (tx) => {
    let current = await lockAttempt(tx, id);
    if (current.kind !== 'mock' || !current.questions.some((question) => question.id === operation.questionId)) {
      throw new HttpError(400, 'Answer does not belong to this mock.');
    }
    const [receipt] = await tx<{ outcome: AnswerOutcome; question_id: string; choice: number; expected_version: string | null }[]>`
      select outcome, question_id, choice, expected_version from prep_private.answer_operations
      where attempt_id = ${id} and operation_id = ${operation.id}
    `;
    if (receipt) {
      if (receipt.question_id !== operation.questionId || receipt.choice !== operation.choice || receipt.expected_version !== operation.expectedVersion) {
        throw new HttpError(409, 'Operation ID already belongs to a different answer.');
      }
      return { attempt: publicAttempt(await closeIfExpired(tx, current)), outcome: receipt.outcome };
    }

    const version = current.answer_versions[operation.questionId] ?? null;
    const outcome: AnswerOutcome = current.expired ? 'late' : current.completed_at ? 'closed'
      : version !== operation.expectedVersion ? 'stale' : 'accepted';
    if (outcome === 'accepted') {
      const answers = { ...current.answers, [operation.questionId]: operation.choice };
      const versions = { ...current.answer_versions, [operation.questionId]: operation.id };
      await tx`update prep.attempts set answers = ${tx.json(answers)}, answer_versions = ${tx.json(versions)} where id = ${id}`;
      current = { ...current, answers, answer_versions: versions };
    }
    await tx`
      insert into prep_private.answer_operations (attempt_id, operation_id, question_id, choice, expected_version, outcome, received_at)
      values (${id}, ${operation.id}, ${operation.questionId}, ${operation.choice}, ${operation.expectedVersion}, ${outcome}, ${current.server_time})
    `;
    return { attempt: publicAttempt(await closeIfExpired(tx, current)), outcome };
  });
}

export async function saveAnswers(userId: string, id: string, input: Record<string, unknown>) {
  const entries = Object.entries(input);
  if (entries.length > 100 || entries.some(([key, value]) => !isId(key) || !isChoice(value))) {
    throw new HttpError(400, 'Choose valid answers.');
  }
  const row = await withActor(userId, async (tx) => {
    const [current] = await tx<AttemptRow[]>`
      select *, clock_timestamp() as server_time from prep.attempts where id = ${id} for update
    `;
    if (!current) throw new HttpError(404, 'Attempt not found.');
    if (current.kind === 'mock') throw new HttpError(409, 'Update the app to save timed mock answers.');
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

async function readReview(tx: postgres.TransactionSql, id: string) {
  const [row] = await tx<GradingRow[]>`
    select a.*, k.questions as grading from prep.attempts as a
    left join prep_private.attempt_keys as k on k.attempt_id = a.id
    where a.id = ${id}
  `;
  if (!row) throw new HttpError(404, 'Attempt not found.');
  return makeReview(row);
}

export async function finishAttempt(userId: string, id: string) {
  return withActor(userId, async (tx) => finalizeAttempt(tx, await lockAttempt(tx, id)));
}

async function finalizeAttempt(tx: postgres.TransactionSql, row: AttemptRow) {
  if (row.final_result) return row.final_result;
  if (!row.completed_at) {
    await tx`
      update prep.attempts set completed_at = least(${row.server_time}::timestamptz, coalesce(deadline, ${row.server_time}::timestamptz))
      where id = ${row.id}
    `;
  }
  // The key policy permits grading after marking completion in this same transaction.
  const result = await readReview(tx, row.id);
  await tx`update prep.attempts set final_result = ${tx.json(result)} where id = ${row.id}`;
  return result;
}

async function closeIfExpired(tx: postgres.TransactionSql, row: AttemptRow & { expired: boolean }) {
  if (!row.expired || row.completed_at) return row;
  const result = await finalizeAttempt(tx, row);
  return { ...row, completed_at: new Date(result.completedAt), final_result: result };
}

export async function reviewAttempt(userId: string, id: string) {
  return withActor(userId, async (tx) => {
    const row = await closeIfExpired(tx, await lockAttempt(tx, id));
    return readReview(tx, row.id);
  });
}

export async function progress(userId: string): Promise<Result[]> {
  return withActor(userId, async (tx) => {
    const [due] = await tx<{ id: string }[]>`
      select id from prep.attempts where completed_at is null and deadline <= clock_timestamp()
    `;
    if (due) await closeIfExpired(tx, await lockAttempt(tx, due.id));
    const rows = await tx<GradingRow[]>`
      select a.*, k.questions as grading from prep.attempts as a
      join prep_private.attempt_keys as k on k.attempt_id = a.id
      where a.completed_at is not null order by a.completed_at desc
    `;
    return rows.map((row) => {
      const { mistakes, questions, ...summary } = makeReview(row);
      void mistakes;
      void questions;
      return summary;
    });
  });
}
