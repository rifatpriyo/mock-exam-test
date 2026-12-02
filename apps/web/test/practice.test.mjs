import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { fixturePassword } from './local-fixtures.mjs';
import { portableFixture } from './portable-fixture.mjs';
import { practiceQuestions, seedPractice } from './practice-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

test('signed-in practice records answers, reopens the same result and retries only missed questions', async (t) => {
  const config = await portableFixture();
  let web;
  t.after(async () => {
    web?.next.kill();
    await config.close();
  });
  const mockId = await seedPractice(config);
  web = await nextServer(config);
  async function signIn(account) {
    const client = createClient(config.authUrl, config.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await client.auth.signInWithPassword({ email: account.email, password: fixturePassword });
    assert.ifError(error);
    return data.session.access_token;
  }
  const learner = await signIn(config.accounts.learner);
  const otherLearner = await signIn(config.accounts.otherLearner);
  async function api(path, { token = learner, method = 'GET', body, status = 200 } = {}) {
    const response = await globalThis.fetch(`${web.origin}/api/learner${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
    return data;
  }

  const catalog = await api('');
  assert.equal(catalog.topics.math, 3);
  assert.deepEqual(catalog.mocks, [{ id: mockId, title: 'গণিত প্রস্তুতি মক', minutes: 5, questionCount: 3 }]);
  const attempt = await api('/attempts', { method: 'POST', body: { kind: 'practice', topic: 'math' } });
  assert.equal(attempt.deadline, null);
  assert.equal(attempt.questions.length, 3);
  for (const question of attempt.questions) assert.deepEqual(Object.keys(question).sort(), ['id', 'options', 'prompt', 'topic']);
  const [correct, wrong, skipped] = attempt.questions;
  const path = `/attempts/${attempt.id}`;
  await api(`${path}?review`, { status: 409 });
  await api(path, { token: otherLearner, status: 404 });
  const answers = { [correct.id]: 0, [wrong.id]: 1 };
  await api(path, { method: 'PATCH', body: answers });
  assert.deepEqual((await api(path)).answers, answers);

  const result = await api(path, { method: 'POST' });
  assert.equal(result.correct, 1);
  assert.equal(result.unanswered, 1);
  assert.deepEqual(result.questions.map(({ selected }) => selected), [0, 1, null]);
  assert.equal(result.questions[0].explanation, practiceQuestions.find(({ prompt }) => prompt === correct.prompt).explanation);
  const reopened = await signIn(config.accounts.learner);
  assert.deepEqual(await api(`${path}?review`, { token: reopened }), result);
  const entries = await api('/progress', { token: reopened });
  const session = entries.find(({ id }) => id === attempt.id);
  assert.deepEqual(session.byTopic, { math: { total: 3, answered: 2, correct: 1 } });
  assert.equal('questions' in session || 'mistakes' in session, false);
  assert.ok((await api('/progress', { token: otherLearner })).every(({ id }) => id !== attempt.id));

  const retry = { kind: 'retry', attemptId: attempt.id };
  await api('/attempts', { token: otherLearner, method: 'POST', body: retry, status: 404 });
  const retryAttempt = await api('/attempts', { method: 'POST', body: retry });
  assert.deepEqual(retryAttempt.questions, [wrong, skipped]);
  assert.deepEqual(retryAttempt.answers, {});
  await api('/attempts', { method: 'POST', body: retry, status: 409 });
  const retryPath = `/attempts/${retryAttempt.id}`;
  await api(retryPath, { method: 'PATCH', body: { [wrong.id]: 0, [skipped.id]: 0 } });
  const retryResult = await api(retryPath, { method: 'POST' });
  assert.equal(retryResult.correct, 2);
  assert.deepEqual(retryResult.mistakes, []);
});
