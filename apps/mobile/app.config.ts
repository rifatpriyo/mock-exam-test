import type { ConfigContext, ExpoConfig } from 'expo/config';

export default function configure({ config }: ConfigContext): ExpoConfig {
  const target = process.env.APP_ENV ?? 'local';
  if (!['local', 'staging', 'production'].includes(target)) throw new Error('APP_ENV must be local, staging, or production.');
  const demo = process.env.PREP_DEMO_APK === '1';
  if (demo && target !== 'local') throw new Error('The demo APK is local only.');
  const projectId = process.env.EAS_PROJECT_ID?.trim() || config.extra?.eas?.projectId;
  const owner = process.env.EAS_PROJECT_OWNER?.trim() || config.owner;
  if (target !== 'local') {
    if (!projectId || !owner) throw new Error('Set EAS_PROJECT_ID and EAS_PROJECT_OWNER for the owned project.');
    if (!process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) throw new Error('Set the environment-specific publishable key.');
    for (const value of [process.env.EXPO_PUBLIC_API_URL, process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SITE_URL]) {
      if (!value || new URL(value).protocol !== 'https:') throw new Error('Set explicit HTTPS API, Supabase, and site URLs.');
    }
  }
  const suffix = demo ? '.local' : target === 'staging' ? '.staging' : '';
  return {
    ...config,
    slug: config.slug ?? 'bangla-mock-prep',
    name: `Bangla Mock Prep${demo ? ' Demo' : target === 'staging' ? ' Staging' : ''}`,
    owner,
    scheme: `banglamockprep${suffix}`,
    android: { ...config.android, package: `com.banglamockprep.app${suffix}` },
    extra: { ...config.extra, appEnvironment: target, authEmailFlowsEnabled: target !== 'staging', ...(projectId && { eas: { projectId } }) },
  };
}
