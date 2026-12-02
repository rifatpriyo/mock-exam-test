import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { fixturePassword, localConfig, seedLocal } from './local-fixtures.mjs';
import { legacyAttempt, portableFixture, signedJwt } from './portable-fixture.mjs';
import { nextServer } from './web-fixture.mjs';
const fetch = globalThis.fetch;

function testRequests(origin) {
  async function api(path, { token, method = 'GET', body, status = 200 } = {}) {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${method} ${path} returned ${response.status} ${JSON.stringify(data)}`);
    return data;
  }

  async function html(path, cookie = '') {
    const response = await fetch(`${origin}${path}`, { headers: { cookie } });
    assert.equal(response.status, 200, path);
    return response.text();
  }

  async function form(path, page, select, values, cookie = '') {
    const choices = [...page.matchAll(/<form[^>]*>[\s\S]*?<\/form>/g)].map(([item]) => item);
    const selected = choices.find(select);
    const action = selected?.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(action, `Expected form on ${path}`);
    const body = new globalThis.FormData();
    body.append(action, '');
    const editToken = selected?.match(/name="editToken" value="([^"]+)"/)?.[1];
    if (editToken) body.append('editToken', editToken);
    for (const [key, value] of Object.entries(values)) {
      for (const item of Array.isArray(value) ? value : [value]) body.append(key, item);
    }
    const result = await fetch(`${origin}${path}`, {
      method: 'POST', body, headers: { origin, cookie }, redirect: 'manual',
    });
    assert.equal(result.status, 303);
    return result;
  }

  async function login(account, password = fixturePassword) {
    const page = await html('/staff');
    const response = await form('/staff', page, (item) => item.includes('name="password"'), {
      email: account.email, password,
    });
    const setCookies = response.headers.getSetCookie();
    assert.ok(setCookies.every((cookie) => /; HttpOnly/i.test(cookie) && /; Secure/i.test(cookie)));
    const cookies = setCookies.map((cookie) => cookie.split(';')[0]).join('; ');
    return { redirect: response.headers.get('location'), cookies };
  }

  async function staffForm(cookie, select, values) {
    const response = await form('/staff', await html('/staff', cookie), select, values, cookie);
    assert.match(response.headers.get('location'), /saved=1/);
  }

  async function move(cookie, kind, id, action) {
    await staffForm(cookie, (item) => item.includes(`value="${id}"`) && item.includes(`value="${action}"`),
      { id, kind, action, ...(action === 'return' && { note: 'Check the worked explanation.' }) });
  }

  return { api, html, form, login, staffForm, move };
}

async function roleStatement(sql, user, operation) {
  const [result] = await sql.begin(async (tx) => {
    await tx`select set_config('prep.actor_id', ${user.id}, true)`;
    return [await operation(tx)];
  });
  return result;
}

const fields = (prompt, correct = '1') => ({
  topic: 'math', prompt, option0: '10', option1: '20', option2: '30', option3: '40',
  correct, difficulty: 'medium', explanation: `Explanation for ${prompt}`,
});
const blankQuestion = (form) => form.includes('name="prompt"') && !form.includes('name="id"');
const blankMock = (form) => form.includes('name="minutes"') && !form.includes('name="id"');

test('revision, identity, and permission integration', async (t) => {
  const useSupabase = process.env.PREP_INTEGRATION_SUPABASE === '1';
  const secret = process.env.PREP_LOCAL_JWT_SECRET;
  if (useSupabase && !secret) throw new Error('Set the JWT secret from the local CLI status output.');
  const config = useSupabase ? localConfig() : await portableFixture();
  const admin = postgres(config.adminDb, { max: 1, prepare: false });
  const sql = postgres(config.runtimeDb, { max: 1, prepare: false });
  let next;
  t.after(async () => {
    next?.kill();
    await sql.end();
    await admin.end();
    await config.close?.();
  });
  const accounts = useSupabase ? await seedLocal(config) : config.accounts;
  if (useSupabase) {
    const [row] = await admin`select count(*)::int as count from prep.question_revisions`;
    assert.equal(row.count, 0, 'Reset the local Supabase database before this suite.');
  }

  const web = await nextServer(config);
  next = web.next;
  const { origin } = web;
  const { api, html, form, login, staffForm, move } = testRequests(origin);
  const auth = createClient(config.authUrl, config.publishableKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });

  async function token(account) {
    const { data, error } = await auth.auth.signInWithPassword({ email: account.email, password: fixturePassword });
    assert.ifError(error);
    return data.session.access_token;
  }
  const learner = await token(accounts.learner);
  const otherLearner = await token(accounts.otherLearner);
  const endpoint = '/api/learner';
  const attempts = `${endpoint}/attempts`;
  const questions = `${endpoint}/questions?topic=math`;
  let editor;
  let reviewer;
  let originalQuestion;

  await t.test('expired bearer and unverifiable identities are rejected, staff sessions restore from cookies', async () => {
    const claims = JSON.parse(Buffer.from(learner.split('.')[1], 'base64url').toString());
    const now = Math.floor(Date.now() / 1000);
    const expired = signedJwt({ ...claims, iat: now - 60, exp: now - 10 }, useSupabase ? secret : config.secret);
    await api(endpoint, { status: 401 });
    await api(endpoint, { token: expired, status: 401 });
    await api(endpoint, { token: 'unverified', status: 401 });
    await api(endpoint, { token: learner });

    const denied = await login(accounts.otherLearner);
    assert.match(denied.redirect, /error=/);
    assert.doesNotMatch(await html('/staff', denied.cookies), /নতুন প্রশ্ন/);
    editor = await login(accounts.editor);
    reviewer = await login(accounts.reviewer);
    assert.equal(editor.redirect, '/staff');
    assert.equal(reviewer.redirect, '/staff');
    assert.match(await html('/staff', editor.cookies), /নতুন প্রশ্ন/);
    assert.doesNotMatch(await html('/staff', reviewer.cookies), /নতুন প্রশ্ন/);
  });

  await t.test('a temporary Auth outage preserves the distinction between unavailable and expired sessions', { skip: useSupabase }, async () => {
    config.setAuthUnavailable(true);
    try {
      await api(endpoint, { token: learner, status: 503 });
    } finally {
      config.setAuthUnavailable(false);
    }
    await api(endpoint, { token: learner });
    await api(endpoint, { token: 'unverified', status: 401 });
  });

  await t.test('profiles and legacy grading snapshots are isolated by ownership', async () => {
    const route = `${endpoint}/profile`;
    assert.deepEqual(await api(route, { token: learner }), { displayName: '' });
    assert.deepEqual(await api(route, { token: learner, method: 'PATCH', body: { displayName: ' Synthetic learner ' } }), { displayName: 'Synthetic learner' });
    assert.deepEqual(await api(route, { token: otherLearner }), { displayName: '' });
    await api(route, { token: otherLearner, method: 'PATCH', body: { displayName: 'Spoof', userId: accounts.learner.id }, status: 400 });

    const profiles = await admin.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claim.sub', ${accounts.otherLearner.id}, true)`;
      const visible = await tx`select user_id from public.learner_profiles order by user_id`;
      const changed = await tx`
        update public.learner_profiles set display_name = 'Spoof'
        where user_id = ${accounts.learner.id} returning user_id
      `;
      return { visible: visible.map(({ user_id }) => user_id), changed: changed.length };
    });
    assert.deepEqual(profiles, { visible: [accounts.otherLearner.id], changed: 0 });
    assert.equal((await sql`select * from public.learner_profiles`).length, 0);
    if (!useSupabase) {
      assert.equal((await api(`${attempts}/${legacyAttempt}?review`, { token: learner })).correct, 1);
      await api(`${attempts}/${legacyAttempt}?review`, { token: otherLearner, status: 404 });
    }
  });

  await t.test('the database enforces staff capabilities, keeps drafts private, and projects published payloads', async () => {
    await assert.rejects(sql`select * from prep_private.answer_keys`, { code: '42501' });
    await assert.rejects(sql`select * from prep.question_revisions`, { code: '42501' });
    await assert.rejects(sql`select prep.set_staff_role(${accounts.learner.id}, 'reviewer')`, { code: '42501' });
    assert.equal((await roleStatement(sql, accounts.otherLearner, (tx) => tx`select * from prep.staff_questions()`)).length, 0);
    await assert.rejects(roleStatement(sql, accounts.reviewer, (tx) =>
      tx`select prep.write_question(null, null, 'math', 'Denied', array['1','2','3','4'], 0::smallint, 'Denied', 'easy')`), { code: '42501' });

    await staffForm(editor.cookies, blankQuestion, fields('Revision fixture question'));
    [{ id: originalQuestion }] = await admin`select id from prep.question_revisions where prompt = 'Revision fixture question'`;
    assert.doesNotMatch(await html('/staff', reviewer.cookies), /Revision fixture question/);
    assert.deepEqual(await api(questions, { token: learner }), []);
    await assert.rejects(roleStatement(sql, accounts.editor, (tx) =>
      tx`select prep.transition_revision('question', ${originalQuestion}, null, 'publish', null)`), { code: '42501' });
    await move(editor.cookies, 'question', originalQuestion, 'submit');
    assert.match(await html('/staff', reviewer.cookies), /Revision fixture question/);
    await move(reviewer.cookies, 'question', originalQuestion, 'return');
    assert.doesNotMatch(await html('/staff', reviewer.cookies), /Revision fixture question/);
    await move(editor.cookies, 'question', originalQuestion, 'submit');
    await move(reviewer.cookies, 'question', originalQuestion, 'approve');
    assert.deepEqual(await api(questions, { token: learner }), []);
    await move(reviewer.cookies, 'question', originalQuestion, 'publish');
    const [published] = await api(questions, { token: learner });
    assert.deepEqual(published, { id: originalQuestion, topic: 'math', prompt: 'Revision fixture question', options: ['10', '20', '30', '40'] });
  });

  await t.test('published mock membership and historical grading stay pinned after corrections', async () => {
    const publish = async (kind, id) => {
      await move(editor.cookies, kind, id, 'submit');
      await move(reviewer.cookies, kind, id, 'approve');
      await move(reviewer.cookies, kind, id, 'publish');
    };
    const revise = (kind, id) => staffForm(editor.cookies,
      (item) => item.includes(`value="${id}"`) && item.includes('সংশোধনের খসড়া তৈরি করুন'), { kind, id });

    await staffForm(editor.cookies, blankMock, { title: 'Pinned mock fixture', minutes: '15', questions: originalQuestion });
    const [{ id: oldMock }] = await admin`select id from prep.mock_revisions where title = 'Pinned mock fixture'`;
    await api(attempts, { token: learner, method: 'POST', body: { kind: 'mock', mockId: oldMock }, status: 404 });
    await publish('mock', oldMock);
    const [catalogMock] = (await api(endpoint, { token: learner })).mocks;
    assert.deepEqual(catalogMock, { id: oldMock, title: 'Pinned mock fixture', minutes: 15, questionCount: 1 });
    const startMock = (token, mockId) => api(attempts, { token, method: 'POST', body: { kind: 'mock', mockId } });
    const attempt = await startMock(learner, oldMock);
    assert.deepEqual(Object.keys(attempt.questions[0]).sort(), ['id', 'options', 'prompt', 'topic']);
    assert.equal(attempt.questions[0].id, originalQuestion);
    const path = `${attempts}/${attempt.id}`;
    await api(`${path}?review`, { token: learner, status: 409 });
    await api(path, { token: otherLearner, status: 404 });
    await api(path, { token: otherLearner, method: 'POST', status: 404 });
    await api(path, { token: otherLearner, method: 'PATCH', body: { [originalQuestion]: 1 }, status: 404 });
    const unavailableKeys = await roleStatement(sql, accounts.learner, (tx) =>
      tx`select * from prep_private.attempt_keys where attempt_id = ${attempt.id}`);
    assert.equal(unavailableKeys.length, 0);
    await api(path, { token: learner, method: 'PATCH', body: {
      operation: { id: randomUUID(), questionId: originalQuestion, choice: 1, expectedVersion: null },
    } });

    await revise('question', originalQuestion);
    const [{ id: corrected }] = await admin`select id from prep.question_revisions where prompt = 'Revision fixture question' and revision = 2`;
    await staffForm(editor.cookies, (item) => item.includes(`value="${corrected}"`) && item.includes('name="prompt"'),
      { id: corrected, ...fields('Corrected fixture question', '2') });
    assert.equal((await api(questions, { token: learner }))[0].id, originalQuestion);
    await publish('question', corrected);
    assert.equal((await api(questions, { token: learner }))[0].id, corrected);
    const pinned = await startMock(otherLearner, oldMock);
    assert.equal(pinned.questions[0].id, originalQuestion);
    await api(`${attempts}/${pinned.id}`, { token: otherLearner, method: 'POST' });

    await revise('mock', oldMock);
    const [{ id: newMock }] = await admin`select id from prep.mock_revisions where title = 'Pinned mock fixture' and revision = 2`;
    await staffForm(editor.cookies, (item) => item.includes(`value="${newMock}"`) && item.includes('name="minutes"'),
      { id: newMock, title: 'Corrected mock fixture', minutes: '15', questions: corrected });
    await publish('mock', newMock);
    assert.deepEqual((await api(endpoint, { token: learner })).mocks.map(({ id }) => id), [newMock]);
    const [membership] = await admin`select question_revision_id from prep.mock_revision_questions where mock_revision_id = ${oldMock}`;
    assert.equal(membership.question_revision_id, originalQuestion);
    const oldGrade = await api(path, { token: learner, method: 'POST' });
    assert.equal(oldGrade.correct, 1);
    const otherKeys = await roleStatement(sql, accounts.otherLearner, (tx) =>
      tx`select * from prep_private.attempt_keys where attempt_id = ${attempt.id}`);
    assert.equal(otherKeys.length, 0);
    assert.deepEqual(await api(path, { token: learner, method: 'POST' }), oldGrade);
    const newAttempt = await startMock(learner, newMock);
    assert.equal(newAttempt.questions[0].id, corrected);
    assert.equal((await api(`${attempts}/${newAttempt.id}`, { token: learner, method: 'POST' })).mistakes[0].correct, 2);
  });

  await t.test('staff role revocation takes effect on the next request', async () => {
    await admin`select prep.set_staff_role(${accounts.editor.id}, null)`;
    assert.doesNotMatch(await html('/staff', editor.cookies), /নতুন প্রশ্ন/);
    await admin`select prep.set_staff_role(${accounts.editor.id}, 'editor')`;
    assert.match(await html('/staff', editor.cookies), /নতুন প্রশ্ন/);
  });

  if (!useSupabase) {
    await t.test('password recovery requires a valid one-time code, changes the password, and supports sign-out', async () => {
      const path = '/staff/recovery';
      const page = await html(path);
      const email = accounts.reviewer.email;
      const requested = await form(path, page, (item) => !item.includes('name="code"'), { email });
      assert.match(requested.headers.get('location'), /requested=1/);
      const reset = (code) => form(path, page, (item) => item.includes('name="code"'), {
        email, code, password: 'Changed-Local-Password',
      });
      assert.match((await reset('123456')).headers.get('location'), /error=1/);
      assert.equal((await reset(config.recoveryCode)).headers.get('location'), '/staff?recovered=1');
      assert.match((await reset(config.recoveryCode)).headers.get('location'), /error=1/);
      assert.match((await login(accounts.reviewer)).redirect, /error=/);
      const updated = await login(accounts.reviewer, 'Changed-Local-Password');
      assert.equal(updated.redirect, '/staff');
      const signOut = await form('/staff', await html('/staff', updated.cookies),
        (item) => item.includes('সাইন আউট'), {}, updated.cookies);
      assert.equal(signOut.headers.get('location'), '/staff');
      assert.doesNotMatch(await html('/staff', updated.cookies), /Corrected fixture question/);
    });
  }
});
