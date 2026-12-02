import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { fixturePassword } from './local-fixtures.mjs';
import { portableFixture } from './portable-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

test('deletion reauthenticates the disposable learner, preserves other accounts and cascades the learner data', async () => {
  const fixture = await portableFixture();
  const db = postgres(fixture.adminDb, { max: 1 });
  let web;
  try {
    web = await nextServer(fixture);
    const { learner, otherLearner, reviewer } = fixture.accounts;
    const auth = createClient(fixture.authUrl, fixture.publishableKey, { auth: { persistSession: false } });
    async function token(email) {
      const { data, error } = await auth.auth.signInWithPassword({ email, password: fixturePassword });
      assert.equal(error, null);
      return data.session.access_token;
    }
    const bearer = await token(learner.email);
    const other = await token(otherLearner.email);
    const staff = await token(reviewer.email);
    const request = (access, email, password, confirm = true) =>
      globalThis.fetch(`${web.origin}/api/learner/account`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, confirm }),
      });
    await db`insert into prep.mentor_usage (user_id, hour, requests) values (${learner.id}, now(), 1)`;
    assert.equal((await request(other, learner.email, fixturePassword)).status, 400);
    assert.equal((await request(bearer, learner.email, 'wrong-password')).status, 400);
    assert.equal((await request(bearer, learner.email, fixturePassword, false)).status, 400);
    assert.equal((await request(staff, reviewer.email, fixturePassword)).status, 403);
    const removed = await request(bearer, learner.email, fixturePassword);
    assert.equal(removed.status, 200);
    assert.deepEqual(await removed.json(), { deleted: true });
    for (const table of ['auth.users', 'public.learner_profiles', 'prep.attempts', 'prep.mentor_usage']) {
      const column = table === 'auth.users' ? 'id' : 'user_id';
      const [{ count }] = await db`select count(*)::int as count from ${db(table)} where ${db(column)} = ${learner.id}`;
      assert.equal(count, 0, table);
    }
    const profile = (access) => globalThis.fetch(`${web.origin}/api/learner/profile`, { headers: { Authorization: `Bearer ${access}` } });
    assert.equal((await profile(bearer)).status, 401);
    assert.equal((await profile(other)).status, 200);
    assert.ok((await auth.auth.signInWithPassword({ email: learner.email, password: fixturePassword })).error);
  } finally {
    web?.next.kill();
    await db.end();
    await fixture.close();
  }
});
