import { createHmac, randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';
import { isNewPassword } from '@bangla-mock-prep/domain';
import postgres from 'postgres';
import { fixtureAccounts, fixturePassword } from './local-fixtures.mjs';

export const legacyAttempt = '10000000-0000-4000-8000-000000000010';
const legacyQuestion = '10000000-0000-4000-8000-000000000011';
const host = '127.0.0.1';
const publicKey = 'local-publishable-integration-test';
const secretKey = 'local-secret-integration-test';
const recoveryCode = '819204';
const derivePassword = promisify(scrypt);

function passwordCheck(salt, proof) {
  return async (value) => typeof value === 'string' && Buffer.byteLength(value) <= 72
    && timingSafeEqual(proof, await derivePassword(value, salt, proof.length));
}

async function newPasswordCheck(password) {
  const salt = randomBytes(16);
  return passwordCheck(salt, await derivePassword(password, salt, 32));
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function signedJwt(claims, secret) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

export async function loopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, host, resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function createSchema(db, extraLearners) {
  await db.unsafe(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create role supabase_auth_admin nologin;
    create schema auth;
    create table auth.users (
      id uuid primary key, email text not null unique, raw_app_meta_data jsonb not null default '{}'
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
  `);
  async function insertAccount(account) {
    await db`insert into auth.users (id, email, raw_app_meta_data)
      values (${account.id}, ${account.email}, ${db.json(account.role === 'editor' ? { role: 'staff' } : {})})`;
  }
  await insertAccount(fixtureAccounts.learner);
  await insertAccount(fixtureAccounts.editor);

  const base = new URL('../../../supabase/migrations/', import.meta.url);
  const migrations = (await readdir(base)).filter((name) => name.endsWith('.sql')).sort();
  for (const [index, name] of migrations.entries()) {
    const sql = await readFile(new URL(name, base), 'utf8');
    await db.begin((tx) => tx.unsafe(sql));
    if (index === 0) await seedLegacyContent(db);
  }
  await insertAccount(fixtureAccounts.otherLearner);
  await insertAccount(fixtureAccounts.reviewer);
  if (extraLearners.length) {
    await db`insert into auth.users ${db(extraLearners.map(({ id, email }) => ({ id, email })), 'id', 'email')}`;
  }
  await db`alter role prep_runtime login password 'portable-runtime-only'`;
  await db`select prep.set_staff_role(${fixtureAccounts.reviewer.id}, 'reviewer')`;
}

async function seedLegacyContent(db) {
  await db`
    insert into prep.questions (id, topic, prompt, options, correct, explanation, status, published_at)
    values (${legacyQuestion}, 'bangla', 'Legacy current question', array['A','B','C','D'], 2, 'Current explanation', 'published', now())
  `;
  const snapshot = db.json([{
    id: legacyQuestion, topic: 'bangla', prompt: 'Historical question', options: ['A','B','C','D'],
    correct: 0, explanation: 'Historical explanation',
  }]);
  await db`
    insert into prep.attempts (id, user_id, kind, title, questions, answers, completed_at)
    values (${legacyAttempt}, ${fixtureAccounts.learner.id}, 'practice', 'Legacy snapshot',
      ${snapshot}, ${db.json({ [legacyQuestion]: 0 })}, now())
  `;
}

function authFixture(secret, accountMap, state, { createAccount, eraseAccount }) {
  const fixtureSalt = randomBytes(16);
  const fixturePasswordCheck = passwordCheck(fixtureSalt, scryptSync(fixturePassword, fixtureSalt, 32));
  function accountRecord({ id, email }, verifyPassword, userMetadata = {}) {
    return {
      id, email, verifyPassword, pendingCode: false,
      user: {
        id, email, aud: 'authenticated', role: 'authenticated',
        app_metadata: {}, user_metadata: userMetadata,
        is_anonymous: false, created_at: new Date().toISOString(),
      },
    };
  }
  const accounts = Object.entries(accountMap).map(([name, account]) => accountRecord(
    account, fixturePasswordCheck, name === 'otherLearner' ? { role: 'reviewer' } : {},
  ));
  const sessions = new Map();

  function issue(account, recovery = false) {
    const now = Math.floor(Date.now() / 1000);
    const sessionId = randomUUID();
    const refresh = randomUUID();
    sessions.set(sessionId, { account, refresh, recovery });
    const token = signedJwt({ sub: account.id, session_id: sessionId, iat: now, exp: now + 600, aud: 'authenticated' }, secret);
    return { access_token: token, refresh_token: refresh, token_type: 'bearer', expires_in: 600, user: account.user };
  }

  function sessionFor(token) {
    try {
      const parts = token.split('.');
      const signature = Buffer.from(parts[2], 'base64url');
      const expected = createHmac('sha256', secret).update(parts.slice(0, 2).join('.')).digest();
      if (parts.length !== 3 || !timingSafeEqual(signature, expected)) return null;
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      if (claims.exp <= Math.floor(Date.now() / 1000)) return null;
      const session = sessions.get(claims.session_id);
      return session?.account.id === claims.sub ? session : null;
    } catch {
      return null;
    }
  }

  async function handle(request, response) {
    const send = (status, value) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(value === undefined ? undefined : JSON.stringify(value));
    };
    const fail = (status, code) => send(status, { code, message: code });
    const path = new URL(request.url, `http://${host}`);
    if (path.pathname.startsWith('/auth/v1/admin/users/') && request.method === 'DELETE') {
      if (request.headers.apikey !== secretKey || request.headers.authorization !== `Bearer ${secretKey}`) return fail(401, 'invalid_api_key');
      const id = path.pathname.split('/').at(-1);
      const deleted = accounts.find((account) => account.id === id);
      if (!deleted) return fail(404, 'user_not_found');
      await eraseAccount(id);
      const index = accounts.indexOf(deleted);
      if (index >= 0) accounts.splice(index, 1);
      for (const [sessionId, value] of sessions) {
        if (value.account === deleted) sessions.delete(sessionId);
      }
      return send(200, { user: deleted.user });
    }
    if (request.headers.apikey !== publicKey) return fail(401, 'invalid_api_key');
    const token = request.headers.authorization?.split(' ')[1] ?? '';
    const session = sessionFor(token);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};

    if (path.pathname === '/auth/v1/signup' && request.method === 'POST') {
      const email = normalizeEmail(body.email);
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'email_address_invalid');
      if (typeof body.password !== 'string' || !isNewPassword(body.password)) return fail(422, 'weak_password');
      const account = accountRecord({ id: randomUUID(), email }, await newPasswordCheck(body.password));
      if (!await createAccount(account)) return fail(422, 'user_already_exists');
      accounts.push(account);
      return send(200, issue(account));
    }
    if (path.pathname === '/auth/v1/token' && path.searchParams.get('grant_type') === 'password') {
      const email = normalizeEmail(body.email);
      const account = accounts.find((entry) => entry.email === email);
      if (!account || !await account.verifyPassword(body.password) || !accounts.includes(account)) return fail(400, 'invalid_credentials');
      return send(200, issue(account));
    }
    if (path.pathname === '/auth/v1/token' && path.searchParams.get('grant_type') === 'refresh_token') {
      const old = [...sessions.entries()].find(([, value]) => value.refresh === body.refresh_token);
      if (!old) return fail(400, 'refresh_token_not_found');
      sessions.delete(old[0]);
      return send(200, issue(old[1].account, old[1].recovery));
    }
    if (path.pathname === '/auth/v1/recover') {
      const account = accounts.find(({ email }) => email === normalizeEmail(body.email));
      if (account) account.pendingCode = true;
      return send(200, {});
    }
    if (path.pathname === '/auth/v1/verify') {
      const account = accounts.find(({ email, pendingCode }) => pendingCode && email === normalizeEmail(body.email));
      if (!account || body.token !== recoveryCode || body.type !== 'recovery') return fail(403, 'otp_expired');
      account.pendingCode = false;
      return send(200, issue(account, true));
    }
    if (!session) return fail(401, 'bad_jwt');
    if (path.pathname === '/auth/v1/user' && request.method === 'GET' && state.unavailable) return fail(503, 'temporarily_unavailable');
    if (path.pathname === '/auth/v1/user' && request.method === 'GET') return send(200, session.account.user);
    if (path.pathname === '/auth/v1/user' && request.method === 'PUT' && session.recovery && body.password) {
      if (typeof body.password !== 'string' || !isNewPassword(body.password)) return fail(422, 'weak_password');
      session.account.verifyPassword = await newPasswordCheck(body.password);
      return send(200, session.account.user);
    }
    if (path.pathname === '/auth/v1/logout') {
      for (const [id, value] of sessions) {
        if (value === session || (path.searchParams.get('scope') === 'global' && value.account === session.account)) sessions.delete(id);
      }
      return send(204);
    }
    return fail(404, 'not_found');
  }

  return createServer((request, response) => {
    void handle(request, response).catch(() => {
      response.writeHead(500);
      response.end();
    });
  });
}

export async function portableFixture({ extraLearners = [], collectStats = false, authPort = 0 } = {}) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dbPort = await loopbackPort();
  const password = randomBytes(18).toString('hex');
  const cluster = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), 'banglamock-db-')),
    user: 'postgres', password, port: dbPort, persistent: false, authMethod: 'scram-sha-256',
    initdbFlags: ['--locale=C', '--encoding=UTF8'],
    postgresFlags: ['-h', host, ...(collectStats ? ['-c', 'shared_preload_libraries=pg_stat_statements'] : [])],
    onLog: () => undefined,
    onError: (error) => process.stderr.write(`PostgreSQL fixture: ${error}\n`),
  });
  const secret = randomBytes(32);
  const authState = { unavailable: false };
  const accounts = { ...fixtureAccounts, ...Object.fromEntries(extraLearners.map((account) => [account.email, account])) };
  const adminDb = `postgresql://postgres:${password}@${host}:${dbPort}/postgres`;
  const admin = postgres(adminDb, { max: 1, prepare: false, idle_timeout: 5, onnotice: () => undefined });
  const auth = authFixture(secret, accounts, authState, {
    async createAccount({ id, email }) {
      const [created] = await admin`insert into auth.users (id, email) values (${id}, ${email})
        on conflict (email) do nothing returning id`;
      return !!created;
    },
    async eraseAccount(id) {
      await admin`delete from auth.users where id = ${id}`;
    },
  });
  const runtimeDb = `postgresql://prep_runtime:portable-runtime-only@${host}:${dbPort}/postgres`;
  try {
    await cluster.initialise();
    await cluster.start();
    if (collectStats) await admin`create extension pg_stat_statements`;
    await createSchema(admin, extraLearners);
    await new Promise((resolve, reject) => auth.once('error', reject).listen(authPort, host, resolve));
    return {
      accounts, recoveryCode, secret, publishableKey: publicKey, secretKey,
      authUrl: `http://${host}:${auth.address().port}`,
      runtimeDb, adminDb,
      setAuthUnavailable(value) { authState.unavailable = value; },
      async close() {
        await new Promise((resolve) => auth.close(resolve));
        await admin.end();
        await cluster.stop();
      },
    };
  } catch (error) {
    auth.close();
    await admin.end().catch(() => undefined);
    await cluster.stop().catch(() => undefined);
    throw error;
  }
}
