import process from 'node:process';
import { URL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';

export const fixtureAccounts = {
  learner: { id: '10000000-0000-4000-8000-000000000001', email: 'learner@banglamock.test', role: null },
  otherLearner: { id: '10000000-0000-4000-8000-000000000002', email: 'other-learner@banglamock.test', role: null },
  editor: { id: '10000000-0000-4000-8000-000000000003', email: 'editor@banglamock.test', role: 'editor' },
  reviewer: { id: '10000000-0000-4000-8000-000000000004', email: 'reviewer@banglamock.test', role: 'reviewer' },
};

export const fixturePassword = 'BanglaMock-Local-2026';
const runtimePassword = 'bangla-mock-local-runtime-only';

function loopback(value, name, protocols) {
  if (!value) throw new Error(`Set ${name} from the local Supabase CLI status output.`);
  const url = new URL(value);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || !protocols.includes(url.protocol)) {
    throw new Error(`${name} must point to a loopback service.`);
  }
  return url;
}

export function localConfig() {
  const url = loopback(process.env.PREP_LOCAL_AUTH_URL, 'PREP_LOCAL_AUTH_URL', ['http:', 'https:']);
  const adminDb = loopback(process.env.PREP_LOCAL_ADMIN_DB_URL, 'PREP_LOCAL_ADMIN_DB_URL', ['postgres:', 'postgresql:']);
  const adminKey = process.env.PREP_LOCAL_ADMIN_KEY;
  const publishableKey = process.env.PREP_LOCAL_PUBLISHABLE_KEY;
  if (!adminKey || !publishableKey) throw new Error('Set local Auth keys from the Supabase CLI status output.');
  const runtimeDb = new URL(adminDb);
  runtimeDb.username = 'prep_runtime';
  runtimeDb.password = runtimePassword;
  return { authUrl: url.origin, adminKey, publishableKey, adminDb: adminDb.href, runtimeDb: runtimeDb.href };
}

export async function seedLocal(config = localConfig()) {
  const auth = createClient(config.authUrl, config.adminKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth.admin;
  const sql = postgres(config.adminDb, { max: 1, prepare: false });
  const accounts = {};
  try {
    await sql`alter role prep_runtime login password 'bangla-mock-local-runtime-only'`;
    for (const [name, account] of Object.entries(fixtureAccounts)) {
      const [existing] = await sql`select id from auth.users where email = ${account.email}`;
      const attributes = {
        password: fixturePassword, email_confirm: true,
        user_metadata: name === 'otherLearner' ? { role: 'reviewer' } : {},
      };
      const { data, error } = existing
        ? await auth.updateUserById(existing.id, attributes)
        : await auth.createUser({ email: account.email, ...attributes });
      if (error || !data.user) throw new Error(`Could not provision the synthetic ${name} account.`);
      await sql`select prep.set_staff_role(${data.user.id}, ${account.role})`;
      accounts[name] = { ...account, id: data.user.id };
    }
    return accounts;
  } finally {
    await sql.end();
  }
}
