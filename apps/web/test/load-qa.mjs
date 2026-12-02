import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { availableParallelism, platform, release, totalmem } from 'node:os';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { isDeepStrictEqual } from 'node:util';
import postgres from 'postgres';
import { fixturePassword } from './local-fixtures.mjs';
import { portableFixture } from './portable-fixture.mjs';
import { seedPractice } from './practice-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

const concurrency = 100;
const learners = Array.from({ length: concurrency }, (_, index) => ({
  id: randomUUID(), email: `load-${index + 1}@banglamock.test`, role: null,
}));
const config = await portableFixture({ extraLearners: learners, collectStats: true });
const db = postgres(config.adminDb, { max: 1, prepare: false });
const runtime = postgres(config.runtimeDb, { max: 1, prepare: false });
const samples = [];
let web;

function recordStats(entries) {
  const sorted = entries.map(({ elapsed }) => elapsed).sort((a, b) => a - b);
  const round = (value) => Math.round(value * 100) / 100;
  return {
    requests: entries.length,
    errors: entries.filter(({ status }) => status !== 200).length,
    p95Ms: sorted.length ? round(sorted[Math.ceil(sorted.length * 0.95) - 1]) : null,
  };
}

try {
  const mockId = await seedPractice(config);
  web = await nextServer(config);
  const tokens = await Promise.all(learners.map(async ({ email }) => {
    const response = await globalThis.fetch(`${config.authUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: fixturePassword }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).access_token;
  }));
  await db`select pg_stat_statements_reset()`;

  async function send(token, step, path, method, body) {
    const start = globalThis.performance.now();
    let status = 0;
    try {
      const response = await globalThis.fetch(`${web.origin}/api/learner/attempts${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body), signal: globalThis.AbortSignal.timeout(30_000),
      });
      status = response.status;
      if (!response.ok) return null;
      return await response.json();
    } catch {
      status = 0;
      return null;
    } finally {
      samples.push({ step, status, elapsed: globalThis.performance.now() - start });
    }
  }

  const started = globalThis.performance.now();
  const completed = await Promise.all(tokens.map(async (token) => {
    const attempt = await send(token, 'start', '', 'POST', { kind: 'mock', mockId });
    if (!attempt) return null;
    const path = `/${attempt.id}`;
    const first = { id: randomUUID(), questionId: attempt.questions[0].id, choice: 1, expectedVersion: null };
    const second = { ...first, id: randomUUID(), choice: 0, expectedVersion: first.id };
    const a = await send(token, 'autosave', path, 'PATCH', { operation: first });
    const b = await send(token, 'autosave', path, 'PATCH', { operation: second });
    const result = await send(token, 'submit', path, 'POST');
    const retry = await send(token, 'retry-submit', path, 'POST');
    return {
      attemptId: attempt.id,
      scoresAgree: !!result && !!retry && isDeepStrictEqual(result, retry),
      correct: result?.id === attempt.id && result.correct === 1 && result.unanswered === 2,
      savesAccepted: a?.outcome === 'accepted' && b?.outcome === 'accepted' && b.attempt.answers[second.questionId] === 0,
    };
  }));
  const elapsedSeconds = (globalThis.performance.now() - started) / 1000;
  const learnerIds = learners.map(({ id }) => id);
  const [stored] = await db`
    with counts as (
      select user_id, count(*) as attempts, count(final_result) as results
      from prep.attempts where user_id = any(${learnerIds}::uuid[]) group by user_id
    )
    select coalesce(sum(attempts), 0)::int as attempts, coalesce(sum(results), 0)::int as results,
      coalesce(sum(greatest(results - 1, 0)), 0)::int as duplicates from counts
  `;
  const slowQueries = await db`
    select query, calls::int, round(mean_exec_time::numeric, 3)::float as mean_ms,
      round(max_exec_time::numeric, 3)::float as max_ms, round(total_exec_time::numeric, 3)::float as total_ms
    from pg_stat_statements where userid = 'prep_runtime'::regrole order by total_exec_time desc limit 10
  `;
  const indexes = await db`
    select schemaname, tablename, indexname, indexdef from pg_indexes
    where (schemaname, tablename) in (('prep','attempts'), ('prep_private','answer_operations'), ('prep_private','attempt_keys'))
    order by schemaname, tablename, indexname
  `;
  const plans = await runtime.begin(async (tx) => {
    await tx`select set_config('prep.actor_id', ${learners[0].id}, true)`;
    const active = await tx`explain (analyze, buffers, format json)
      select id from prep.attempts where completed_at is null`;
    const lock = await tx`explain (analyze, buffers, format json)
      select * from prep.attempts where id = ${completed[0]?.attemptId ?? randomUUID()} for update`;
    return { active: active[0]['QUERY PLAN'], lock: lock[0]['QUERY PLAN'] };
  });
  const [server] = await db`select current_setting('server_version') as postgres, current_setting('max_connections') as max_connections`;
  const totals = recordStats(samples);
  const report = {
    recordedAt: new Date().toISOString(),
    environment: { target: 'isolated local Next.js production build', auth: 'simulated Supabase Auth', node: process.version,
      os: `${platform()} ${release()}`, cores: availableParallelism(), memoryMiB: Math.round(totalmem() / 2 ** 20), ...server },
    concurrency, workload: 'one start, two autosaves on one question, one submit, one repeated submit per learner',
    elapsedSeconds: Number(elapsedSeconds.toFixed(2)), requestsPerSecond: Number((totals.requests / elapsedSeconds).toFixed(2)),
    ...totals, errorRate: totals.errors / totals.requests,
    endpoints: Object.fromEntries(['start', 'autosave', 'submit', 'retry-submit'].map((step) => [step, recordStats(samples.filter((entry) => entry.step === step))])),
    statusCounts: Object.fromEntries([...new Set(samples.map(({ status }) => status))]
      .map((status) => [status, samples.filter((entry) => entry.status === status).length])),
    stored, inconsistentRetryResults: completed.filter((result) => !result?.scoresAgree).length,
    learnersPassed: completed.filter((result) => result?.scoresAgree && result.correct && result.savesAccepted).length,
    slowQueries, indexes, plans,
  };
  const destination = resolve(process.env.PREP_LOAD_REPORT || '.expo/qa-load-local.json');
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`Load report: ${destination}\n${JSON.stringify({ requests: totals.requests, p95Ms: totals.p95Ms, errorRate: report.errorRate, stored, learnersPassed: report.learnersPassed })}\n`);
  if (report.learnersPassed !== concurrency || stored.results !== concurrency || stored.duplicates || totals.errors) process.exitCode = 1;
} finally {
  web?.next.kill();
  await runtime.end();
  await db.end();
  await config.close();
}
