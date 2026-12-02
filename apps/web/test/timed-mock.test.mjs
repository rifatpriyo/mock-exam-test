import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { fixturePassword } from './local-fixtures.mjs';
import { portableFixture } from './portable-fixture.mjs';
import { seedPractice } from './practice-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

test('timed mock serializes device edits and finalization, and scores only answers accepted before expiry', async (t) => {
  const config = await portableFixture();
  const db = postgres(config.adminDb, { max: 1, prepare: false });
  let web;
  t.after(async () => {
    web?.next.kill();
    await db.end();
    await config.close();
  });
  const mockId = await seedPractice(config);
  web = await nextServer(config);
  async function device(email) {
    const auth = createClient(config.authUrl, config.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email, password: fixturePassword });
    assert.ifError(error);
    return async (path, method = 'GET', body, expected = 200, discardBody = false) => {
      const response = await globalThis.fetch(`${web.origin}/api/learner/attempts${path}`, {
        method,
        headers: { Authorization: `Bearer ${data.session.access_token}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
      });
      if (discardBody) {
        assert.equal(response.status, expected);
        await response.body.cancel();
        return;
      }
      const result = await response.json();
      assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
      return result;
    };
  }
  const [first, second, outsider] = await Promise.all([
    device(config.accounts.learner.email), device(config.accounts.learner.email), device(config.accounts.otherLearner.email),
  ]);
  const start = () => first('', 'POST', { kind: 'mock', mockId });
  const attempt = await start();
  const path = `/${attempt.id}`;
  assert.equal(attempt.mockRevisionId, mockId);
  assert.ok(attempt.deadline > attempt.serverTime);
  assert.ok(attempt.deadline - attempt.serverTime <= 300_000);
  assert.equal((await second(path)).deadline, attempt.deadline);
  assert.equal((await start()).id, attempt.id);
  const [a, b] = attempt.questions;
  const operation = (questionId, choice, expectedVersion = null) => ({ id: randomUUID(), questionId, choice, expectedVersion });
  const edit = operation(a.id, 1);
  await outsider(path, 'PATCH', { operation: edit }, 404);
  await first(path, 'PATCH', { [a.id]: 1 }, 409);
  const race = await Promise.all([
    first(path, 'PATCH', { operation: edit }),
    second(path, 'PATCH', { operation: operation(a.id, 2) }),
  ]);
  assert.deepEqual(race.map(({ outcome }) => outcome).sort(), ['accepted', 'stale']);
  const winner = race.find(({ outcome }) => outcome === 'accepted').attempt;
  const loser = race.find(({ outcome }) => outcome === 'stale').attempt;
  assert.deepEqual(loser.answers, winner.answers);
  assert.deepEqual(loser.answerVersions, winner.answerVersions);
  const dependingOnLosingEdit = operation(a.id, 3, randomUUID());
  assert.equal((await first(path, 'PATCH', { operation: dependingOnLosingEdit })).outcome, 'stale');
  const corrected = operation(a.id, 0, winner.answerVersions[a.id]);
  assert.equal((await first(path, 'PATCH', { operation: corrected })).outcome, 'accepted');
  const duplicate = await second(path, 'PATCH', { operation: corrected });
  assert.equal(duplicate.outcome, 'accepted');
  assert.equal(duplicate.attempt.answerVersions[a.id], corrected.id);
  await first(path, 'PATCH', { operation: { ...corrected, choice: 1 } }, 409);
  const submissions = await Promise.all([first(path, 'POST'), second(path, 'POST'), first(path, 'POST')]);
  for (const result of submissions) assert.deepEqual(result, submissions[0]);
  assert.equal(submissions[0].correct, 1);
  assert.equal(submissions[0].unanswered, 2);
  assert.equal((await first(path, 'PATCH', { operation: operation(b.id, 0) })).outcome, 'closed');
  assert.deepEqual((await db`select final_result from prep.attempts where id = ${attempt.id}`)[0].final_result, submissions[0]);

  const expires = await start();
  const expiryPath = `/${expires.id}`;
  const accepted = operation(a.id, 0);
  await first(expiryPath, 'PATCH', { operation: accepted });
  const [{ deadline }] = await db`
    update prep.attempts set deadline = clock_timestamp() - interval '1 second' where id = ${expires.id} returning deadline
  `;
  const tooLate = operation(a.id, 1, accepted.id);
  const skipped = operation(b.id, 0);
  const expired = await Promise.all([
    first(expiryPath, 'PATCH', { operation: tooLate }),
    second(expiryPath, 'POST'),
    second(`${expiryPath}?review`),
  ]);
  assert.equal(expired[0].outcome, 'late');
  assert.equal(expired[0].attempt.completedAt, deadline.getTime());
  assert.equal((await first(expiryPath, 'PATCH', { operation: skipped })).outcome, 'late');
  assert.equal((await first(expiryPath, 'PATCH', { operation: accepted })).outcome, 'accepted');
  assert.deepEqual(expired[1], expired[2]);
  assert.equal(expired[1].correct, 1);
  assert.equal(expired[1].questions.find(({ id }) => id === a.id).selected, 0);
  assert.equal(expired[1].questions.find(({ id }) => id === b.id).selected, null);
  assert.deepEqual(await first(expiryPath, 'POST'), expired[1]);
  const [late] = await db`select outcome, choice from prep_private.answer_operations where attempt_id = ${expires.id}
    and operation_id = ${tooLate.id}`;
  assert.deepEqual(late, { outcome: 'late', choice: 1 });

  const interrupted = await start();
  const interruptedPath = `/${interrupted.id}`;
  await first(interruptedPath, 'PATCH', { operation: operation(a.id, 0) });
  // Simulate the client losing the successful submission response before reading the result.
  await first(interruptedPath, 'POST', undefined, 200, true);
  const resumed = await second(`${interruptedPath}?review`);
  assert.equal(resumed.correct, 1);
  assert.deepEqual(await second(interruptedPath, 'POST'), resumed);
  const [frozen] = await db`select final_result from prep.attempts where id = ${interrupted.id}`;
  assert.deepEqual(frozen.final_result, resumed);
});
