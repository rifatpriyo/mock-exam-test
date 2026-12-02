import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { portableFixture } from './portable-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

test('the local demo creates a new learner and immediately signs them in', async () => {
  const fixture = await portableFixture();
  const db = postgres(fixture.adminDb, { max: 1 });
  const auth = createClient(fixture.authUrl, fixture.publishableKey, { auth: { persistSession: false } }).auth;
  const email = 'new-learner@banglamock.test';
  const password = 'Throwaway-Demo-2026';
  let web;
  try {
    web = await nextServer(fixture);
    const weak = await auth.signUp({ email, password: 'short' });
    assert.equal(weak.error?.status, 422);
    assert.equal(weak.error?.message, 'weak_password');
    const signup = await auth.signUp({
      email: email.toUpperCase(), password, options: { emailRedirectTo: `${web.origin}/auth/confirmed` },
    });
    assert.equal(signup.error, null);
    assert.equal(signup.data.user.email, email);
    assert.ok(signup.data.session);

    const headers = { Authorization: `Bearer ${signup.data.session.access_token}` };
    const profile = await globalThis.fetch(`${web.origin}/api/learner/profile`, { headers });
    assert.equal(profile.status, 200);
    assert.deepEqual(await profile.json(), { displayName: '' });
    const progress = await globalThis.fetch(`${web.origin}/api/learner/progress`, { headers });
    assert.equal(progress.status, 200);
    assert.deepEqual(await progress.json(), []);
    const [{ count }] = await db`select count(*)::int from prep_private.staff_roles where user_id = ${signup.data.user.id}`;
    assert.equal(count, 0);

    const duplicate = await auth.signUp({ email, password: 'Other-Password-2026' });
    assert.equal(duplicate.error?.status, 422);
    assert.equal(duplicate.error?.message, 'user_already_exists');
    assert.equal(duplicate.data.session, null);
    const initialSession = await auth.signOut();
    assert.equal(initialSession.error, null);
    const wrong = await auth.signInWithPassword({ email, password: 'Other-Password-2026' });
    assert.equal(wrong.error?.status, 400);
    assert.equal(wrong.error?.message, 'invalid_credentials');
    const signedIn = await auth.signInWithPassword({ email, password });
    assert.equal(signedIn.error, null);
    assert.equal(signedIn.data.user.id, signup.data.user.id);
  } finally {
    web?.next.kill();
    await db.end();
    await fixture.close();
  }
});
