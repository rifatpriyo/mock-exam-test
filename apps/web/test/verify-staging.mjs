import assert from 'node:assert/strict';
import console from 'node:console';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { URL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} for the authorized staging project.`);
  return value;
}
function origin(name) {
  const url = new URL(required(name));
  assert.equal(url.protocol, 'https:', name);
  assert.equal(url.href, `${url.origin}/`, `${name} must be an origin.`);
  return url.origin;
}

function fetchWithoutRedirect(input, init) {
  return globalThis.fetch(input, { ...init, redirect: 'error', signal: globalThis.AbortSignal.timeout(15_000) });
}

async function verifyBetaAuth(api, site, supabase, publishableKey, auth) {
  const response = await globalThis.fetch(`${site}/staff/recovery`, {
    redirect: 'manual', signal: globalThis.AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, 307);
  assert.equal(new URL(response.headers.get('location'), site).pathname, '/staff');

  const id = randomUUID();
  const credentials = { email: `bangla-prep-beta-${id}@example.com`, password: `Beta-${randomUUID()}` };
  const signup = await auth.signUp(credentials);
  assert.ok(!signup.error && signup.data.session, 'A new beta account must get an immediate session.');
  try {
    const recovery = await fetchWithoutRedirect(`${supabase}/auth/v1/recover`, {
      method: 'POST',
      headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: credentials.email }),
    });
    assert.equal(recovery.status, 403, 'Hosted Auth must reject recovery email.');
    assert.equal((await recovery.json()).msg, 'Authentication email is paused for this beta.');
    const signIn = await auth.signInWithPassword(credentials);
    assert.equal(signIn.data.user?.id, signup.data.user?.id, 'The new learner must be able to sign in again.');
  } finally {
    const deleted = await fetchWithoutRedirect(`${api}/api/learner/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${signup.data.session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, confirm: true }),
    });
    assert.equal(deleted.status, 200, 'Clean up the disposable beta learner.');
  }
  console.log('Immediate beta signup, sign-in, web and Supabase recovery rejection, and account deletion passed.');
}

try {
  const fromExpo = process.argv.includes('--from-expo');
  const api = origin(fromExpo ? 'EXPO_PUBLIC_API_URL' : 'PREP_STAGING_API_URL');
  const site = fromExpo ? origin('EXPO_PUBLIC_SITE_URL') : api;
  const supabase = origin(fromExpo ? 'EXPO_PUBLIC_SUPABASE_URL' : 'PREP_STAGING_SUPABASE_URL');
  const publishableKey = required(fromExpo ? 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY' : 'PREP_STAGING_PUBLISHABLE_KEY');
  if (process.env.PREP_PRODUCTION_API_URL) assert.notEqual(api, origin('PREP_PRODUCTION_API_URL'));
  if (process.env.PREP_PRODUCTION_SUPABASE_URL) assert.notEqual(supabase, origin('PREP_PRODUCTION_SUPABASE_URL'));
  const health = await fetchWithoutRedirect(`${api}/api/health`);
  assert.equal(health.status, 200);
  const status = await health.json();
  assert.equal(status.service, 'bangla-mock-prep');
  assert.equal(status.environment, 'staging');
  const { auth } = createClient(supabase, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithoutRedirect },
  });
  const { data, error } = await auth.signInWithPassword({
    email: required('PREP_STAGING_LEARNER_EMAIL'), password: required('PREP_STAGING_LEARNER_PASSWORD'),
  });
  if (error || !data.session) throw new Error('Staging learner sign-in failed.');
  const headers = { Authorization: `Bearer ${data.session.access_token}` };
  const catalog = await fetchWithoutRedirect(`${api}/api/learner`, { headers });
  assert.equal(catalog.status, 200);
  const payload = await catalog.json();
  assert.ok(payload.mocks.some(({ title, questionCount }) => title === required('PREP_STAGING_MOCK_TITLE') && questionCount > 0));
  const topic = process.env.PREP_STAGING_TOPIC ?? 'math';
  const bank = await fetchWithoutRedirect(`${api}/api/learner/questions?topic=${encodeURIComponent(topic)}`, { headers });
  assert.equal(bank.status, 200);
  const questions = await bank.json();
  assert.ok(questions.length > 0);
  for (const question of questions) assert.deepEqual(Object.keys(question).sort(), ['id', 'options', 'prompt', 'topic']);
  for (const path of ['/auth/confirmed', '/support', '/privacy', '/delete-account']) {
    assert.equal((await fetchWithoutRedirect(site + path)).status, 200, path);
  }
  console.log('Staging API, seed, learner auth, and public pages passed.');
  if (process.argv.includes('--public-beta')) await verifyBetaAuth(api, site, supabase, publishableKey, auth);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
