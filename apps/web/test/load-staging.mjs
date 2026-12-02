import assert from 'node:assert/strict';
import console from 'node:console';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import process from 'node:process';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
const env = process.env, origin = env.PREP_STAGING_API_URL;
assert.match(env.PREP_STAGING_RELEASE_COMMIT ?? '', /^[a-f0-9]{40}$/);
assert.ok(env.PREP_STAGE_SECRET?.startsWith('sb_secret_'), 'Set the staging server key in this process.');
assert.equal(origin, 'https://mock-exam-test.vercel.app');
assert.equal(env.PREP_STAGING_SUPABASE_URL, 'https://btmlwcojijrhazmqmtoc.supabase.co');
const health = await globalThis.fetch(origin + '/api/health', { redirect: 'error' });
assert.equal(health.status, 200);
assert.equal((await health.json()).environment, 'staging');
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const subject = () => createClient(env.PREP_STAGING_SUPABASE_URL, env.PREP_STAGING_PUBLISHABLE_KEY, opts).auth;
const admin = createClient(env.PREP_STAGING_SUPABASE_URL, env.PREP_STAGE_SECRET, opts).auth.admin;
const planned = 100, users = [], tokens = [], samples = [];
const report = { environment: 'staging', origin, commit: env.PREP_STAGING_RELEASE_COMMIT, concurrency: planned, startedAt: new Date().toISOString() };
const tag = randomBytes(4).toString('hex');
function summary(rows) {
  const sorted = rows.map(({ ms }) => ms).sort((a, b) => a - b);
  return {
    requests: rows.length, p95Ms: sorted.length ? Math.round(sorted[Math.ceil(0.95 * sorted.length) - 1]) : null,
    errors: rows.filter(({ status }) => status !== 200).length
  };
}
try {
  const password = randomBytes(24).toString('base64url');
  for (let start = 0; start < planned; start += 5) {
    const batch = await Promise.allSettled(Array.from({ length: 5 }, (_, offset) => (async () => {
      const email = 'bangla-prep-load-' + tag + '-' + (start + offset) + '@example.com';
      const created = await admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('create:' + (created.error?.code ?? created.error?.status ?? 'unknown'));
      users.push(created.data.user.id);
      for (let retry = 0; retry < 5; retry++) {
        const { data, error } = await subject().signInWithPassword({ email, password });
        if (data.session) return data.session.access_token;
        if (error?.status !== 429) throw new Error('login:' + (error?.code ?? error?.status ?? 'unknown'));
        await setTimeout(15000 * (retry + 1));
      }
      throw new Error('login:rate-limited');
    })()));
    for (const row of batch) if (row.status === 'fulfilled') tokens.push(row.value);
    const failure = batch.find(x => x.status === 'rejected');
    if (failure) throw failure.reason;
    if (tokens.length % 25 === 0) console.log('Authenticated synthetic learners: ' + tokens.length);
  }
  const catalog = await globalThis.fetch(origin + '/api/learner', { redirect: 'error', headers: { Authorization: 'Bearer ' + tokens[0] } });
  assert.equal(catalog.status, 200);
  const { mocks } = await catalog.json();
  const mock = mocks.find(x => x.title === env.PREP_STAGING_MOCK_TITLE);
  assert.ok(mock);
  async function request(token, step, path, method, body) {
    const started = globalThis.performance.now();
    let status = 0;
    try {
      const response = await globalThis.fetch(origin + '/api/learner/attempts' + path, {
        method, redirect: 'error', signal: globalThis.AbortSignal.timeout(45000),
        headers: { Authorization: 'Bearer ' + token, ...body && { 'content-type': 'application/json' } },
        body: body && JSON.stringify(body)
      });
      status = response.status;
      if (!response.ok) return null;
      return await response.json();
    } catch { return null; }
    finally { samples.push({ step, status, ms: globalThis.performance.now() - started }); }
  }
  const attempts = await Promise.all(tokens.map(async token => {
    const a = await request(token, 'start', '', 'POST', { kind: 'mock', mockId: mock.id });
    if (!a) return null;
    const path = '/' + a.id, id = randomUUID();
    const first = await request(token, 'autosave', path, 'PATCH', { operation: { id, questionId: a.questions[0].id, choice: 1, expectedVersion: null } });
    const second = first?.outcome === 'accepted' && await request(token, 'autosave', path, 'PATCH', { operation: { id: randomUUID(), questionId: a.questions[0].id, choice: 0, expectedVersion: id } });
    const result = await request(token, 'submit', path, 'POST');
    const repeat = await request(token, 'duplicate-submit', path, 'POST');
    return { a, result, repeat, saved: second?.outcome === 'accepted' };
  }));
  const graded = attempts.filter(x => x?.result);
  report.completed = graded.length;
  report.correctlyGraded = graded.filter(x => x.saved && x.result.correct === 1 && x.result.unanswered === 2).length;
  const duplicateResults = new Set(graded.filter(x => x.repeat && !isDeepStrictEqual(x.result, x.repeat)).map(x => x.a.id));
  report.duplicateResultCount = duplicateResults.size;
  report.duplicateRetriesVerified = graded.filter(x => x.repeat).length;
} catch (e) { report.preparationError = e.message; process.exitCode = 1; }
finally {
  report.provisioned = users.length; report.authenticated = tokens.length;
  report.overall = summary(samples);
  report.byStep = Object.fromEntries([...new Set(samples.map(x => x.step))].map(step => [step, summary(samples.filter(x => x.step === step))]));
  report.httpStatuses = Object.fromEntries([...new Set(samples.map(x => x.status))].map(status => [status, samples.filter(x => x.status === status).length]));
  report.errorRate = report.overall.requests ? report.overall.errors / report.overall.requests : null;
  report.cleaned = 0;
  for (let i = 0; i < users.length; i += 8) {
    const removed = await Promise.allSettled(users.slice(i, i + 8).map(id => admin.deleteUser(id)));
    report.cleaned += removed.filter(x => x.status === 'fulfilled' && !x.value.error).length;
  }
  report.finishedAt = new Date().toISOString();
  if (report.overall.errors || report.correctlyGraded !== planned || report.duplicateResultCount || report.duplicateRetriesVerified !== planned || report.cleaned !== report.provisioned) process.exitCode = 1;
  await mkdir('.expo/release', { recursive: true });
  await writeFile('.expo/release/load-hosted-staging.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
