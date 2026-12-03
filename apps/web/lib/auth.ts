import { createServerClient } from '@supabase/ssr';
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { currentStaffRole } from './editorial';
import { HttpError } from './http';

export function authEmailFlowsEnabled() {
  return process.env.APP_ENV !== 'staging';
}

export function authConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export async function staffClient(writeCookies = false) {
  const config = authConfig();
  if (!config) throw new HttpError(503, 'Supabase Auth is not configured.');
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (values) => {
        if (!writeCookies) return;
        for (const { name, value, options } of values) {
          store.set(name, value, { ...options, httpOnly: true, secure: process.env.NODE_ENV === 'production' });
        }
      },
    },
  });
}

export async function staffUser() {
  if (!authConfig() || !process.env.DATABASE_URL) return null;
  const auth = await staffClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user || user.is_anonymous) return null;
  const role = await currentStaffRole(user.id);
  return role ? { id: user.id, role } : null;
}

export function transientAuthClient() {
  const config = authConfig();
  if (!config) throw new HttpError(503, 'Supabase Auth is not configured.');
  return createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function learnerId(request: Request) {
  const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Sign in to continue.');
  const auth = transientAuthClient();
  const { data: { user }, error } = await auth.auth.getUser(token);
  if (error && (isAuthRetryableFetchError(error) || error.status === 429 || (error.status ?? 0) >= 500)) {
    throw new HttpError(503, 'Sign-in verification is temporarily unavailable. Try again.');
  }
  if (error || !user || user.is_anonymous) throw new HttpError(401, 'Sign in to continue.');
  return user.id;
}
