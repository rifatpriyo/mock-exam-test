export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const target = process.env.APP_ENV ?? 'local';
  if (target === 'local') return;
  if (target !== 'staging' && target !== 'production') throw new Error('APP_ENV must be local, staging, or production.');
  for (const name of ['SUPABASE_URL', 'SITE_URL']) {
    const value = process.env[name];
    if (!value || new URL(value).protocol !== 'https:') throw new Error(`${name} must be explicit and HTTPS.`);
  }
  for (const name of ['DATABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) {
    if (!process.env[name]?.trim()) throw new Error(`Set ${name} for ${target}.`);
  }
  if (target === 'production' && !process.env.SUPPORT_EMAIL?.trim()) throw new Error('Set SUPPORT_EMAIL for production.');
}
