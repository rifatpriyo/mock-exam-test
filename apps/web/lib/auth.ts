import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { HttpError } from './http';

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
  if (!authConfig()) return null;
  const auth = await staffClient();
  const { data: { user }, error } = await auth.auth.getUser();
  return !error && user?.app_metadata.role === 'staff' ? user : null;
}

export async function learnerId(request: Request) {
  const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Sign in to continue.');
  const config = authConfig();
  if (!config) throw new HttpError(503, 'Supabase Auth is not configured.');
  const auth = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: { user }, error } = await auth.auth.getUser(token);
  if (error || !user || user.is_anonymous) throw new HttpError(401, 'Sign in to continue.');
  return user.id;
}
