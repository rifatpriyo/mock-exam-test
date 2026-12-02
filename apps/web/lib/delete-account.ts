import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { authConfig, transientAuthClient } from './auth';
import { currentStaffRole } from './editorial';
import { HttpError } from './http';

export async function deleteLearnerAccount(email: unknown, password: unknown, expectedUser?: string) {
  const config = authConfig();
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!config || !secret) throw new HttpError(503, 'Account deletion is temporarily unavailable.');
  if (typeof email !== 'string' || typeof password !== 'string' || email.length > 320 ||
      !email.trim() || !password || password.length > 256) throw new HttpError(400, 'Enter your email and password.');

  const client = transientAuthClient();
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error && (!error.status || error.status >= 500 || error.status === 429)) {
    throw new HttpError(503, 'Sign-in verification is temporarily unavailable.');
  }
  const user = data.user;
  if (error || !user || user.is_anonymous || (expectedUser && user.id !== expectedUser)) {
    if (data.session) await client.auth.signOut({ scope: 'local' });
    throw new HttpError(400, 'Check your email and password.');
  }
  try {
    if (await currentStaffRole(user.id)) throw new HttpError(403, 'Staff accounts must be handled by the operator.');
  } finally {
    await client.auth.signOut({ scope: 'local' });
  }
  const admin = createClient(config.url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: deletionError } = await admin.auth.admin.deleteUser(user.id, false);
  if (deletionError) {
    console.error('Learner account deletion failed', { status: deletionError.status, code: deletionError.code });
    throw new HttpError(503, 'Account deletion could not be completed. Contact support if this continues.');
  }
  return { deleted: true };
}
