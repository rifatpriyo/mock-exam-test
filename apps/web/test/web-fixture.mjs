import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';
import { loopbackPort } from './portable-fixture.mjs';

const require = createRequire(import.meta.url);

export async function nextServer(config, { mentorFixture = false, port = 0 } = {}) {
  port ||= await loopbackPort();
  const host = '127.0.0.1';
  const origin = `http://${host}:${port}`;
  const next = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', host, '-p', String(port)], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: {
      ...process.env, APP_ENV: 'local', NEXT_TELEMETRY_DISABLED: '1', SUPABASE_URL: config.authUrl,
      SUPABASE_PUBLISHABLE_KEY: config.publishableKey, DATABASE_URL: config.runtimeDb,
      SUPABASE_SECRET_KEY: config.secretKey ?? '',
      MENTOR_ENABLED: 'true',
      DEEPSEEK_API_KEY: mentorFixture ? 'synthetic-provider-test' : '', MENTOR_MODEL: '',
      ...(mentorFixture && { NODE_OPTIONS: `--import=${new URL('./mentor-provider-fixture.mjs', import.meta.url).href}` }),
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  try {
    for (let attempt = 0; attempt < 60 && next.exitCode === null; attempt++) {
      const health = await globalThis.fetch(`${origin}/api/health`).catch(() => null);
      if (health?.ok) return { next, origin };
      await setTimeout(200);
    }
    throw new Error('The Next.js test server did not start. Run npm run build:web first.');
  } catch (error) {
    next.kill();
    throw error;
  }
}
