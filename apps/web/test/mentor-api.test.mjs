import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { fixturePassword } from './local-fixtures.mjs';
import { portableFixture } from './portable-fixture.mjs';
import { seedPractice } from './practice-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

test('mentor verifies attempt ownership and membership before inference, limits usage and records metadata only', async (t) => {
  const config = await portableFixture();
  const db = postgres(config.adminDb, { max: 1, prepare: false });
  let server;
  t.after(async () => {
    server?.next.kill();
    await db.end();
    await config.close();
  });
  const mockId = await seedPractice(config);
  server = await nextServer(config, { mentorFixture: true });
  async function login(account) {
    const auth = createClient(config.authUrl, config.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email: account.email, password: fixturePassword });
    assert.ifError(error);
    return data.session.access_token;
  }
  const learner = await login(config.accounts.learner);
  const stranger = await login(config.accounts.otherLearner);
  async function api(path, { token = learner, method = 'POST', body, status = 200 } = {}) {
    const response = await globalThis.fetch(`${server.origin}/api/learner/attempts${path}`, {
      method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(value)}`);
    return value;
  }
  const practice = await api('', { body: { kind: 'practice', topic: 'math' } });
  const questionId = practice.questions[0].id;
  const route = `/${practice.id}/mentor`;
  const body = { questionId, language: 'bangla' };
  await api(route, { token: '', body, status: 401 });
  await api(route, { body, status: 409 });
  await api(`/${practice.id}`, { method: 'PATCH', body: { [questionId]: 0 } });
  const reviewed = await api(`/${practice.id}`);
  await api(route, { token: stranger, body, status: 404 });
  await api(route, { body: { ...body, questionId: randomUUID() }, status: 404 });
  await api(route, { body: { ...body, message: 'ক'.repeat(361) }, status: 400 });
  assert.equal((await db`select count(*)::int as count from prep_private.mentor_events`)[0].count, 0);
  assert.equal((await db`select count(*)::int as count from prep.mentor_usage`)[0].count, 0);

  const first = await api(route, { body: { ...body, message: 'Why? mark@example.test 01712345678' } });
  assert.equal(first.source, 'mentor');
  assert.equal(first.referenceRevisionId, questionId);
  assert.equal(first.answerIndex, 0);
  const fallback = await api(route, { body: { ...body, message: 'force soft fallback' } });
  assert.equal(fallback.fallbackReason, 'provider_error');
  assert.equal(fallback.explanation, reviewed.questions.find(({ id }) => id === questionId).explanation);

  const mock = await api('', { body: { kind: 'mock', mockId } });
  const mockRevisionQuestion = mock.questions[0].id;
  await api(`/${mock.id}`);
  const mockRoute = `/${mock.id}/mentor`;
  const results = await Promise.all(Array.from({ length: 12 }, () => api(mockRoute, { body: { ...body, questionId: mockRevisionQuestion } })));
  assert.equal(results.filter(({ source }) => source === 'mentor').length, 8);
  assert.equal(results.filter(({ fallbackReason }) => fallbackReason === 'rate_limit').length, 4);

  const metrics = await db`select model, reported_model, fingerprint, prompt_version, latency_ms, outcome, fallback_reason
    from prep_private.mentor_events order by id`;
  assert.equal(metrics.length, 14);
  assert.equal(metrics[0].reported_model, 'deepseek-fixture-v1');
  assert.equal(metrics[0].fingerprint, 'fp_mentor_fixture');
  assert.ok(metrics.every(({ model, prompt_version, latency_ms }) => model === 'deepseek-flash' && prompt_version.startsWith('review-') && latency_ms >= 0));
  assert.equal((await db`select requests from prep.mentor_usage where user_id = ${config.accounts.learner.id}`)[0].requests, 10);
});
