import assert from 'node:assert/strict';
import console from 'node:console';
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
  const { data, error } = await createClient(supabase, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithoutRedirect },
  }).auth.signInWithPassword({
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
  console.log('Staging API, seed, learner auth, and public pages passed. Verify confirmation and recovery email delivery on the staged APK.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
