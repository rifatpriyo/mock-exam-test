import process from 'node:process';
import { URL } from 'node:url';
import { portableFixture } from './portable-fixture.mjs';
import { seedPractice } from './practice-fixture.mjs';
import { nextServer } from './web-fixture.mjs';

const demo = process.argv.includes('--demo');
const config = await portableFixture({ authPort: demo ? 54331 : 0 });
let web;
try {
  await seedPractice(config, Number(process.env.PREP_ANDROID_MOCK_MINUTES ?? 5));
  web = await nextServer(config, { mentorFixture: demo || process.env.PREP_ANDROID_MENTOR_FIXTURE === '1', port: demo ? 54332 : 0 });
  const host = demo ? '127.0.0.1' : '10.0.2.2';
  process.stdout.write([
    `$env:EXPO_PUBLIC_SUPABASE_URL = 'http://${host}:${new URL(config.authUrl).port}'`,
    `$env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = '${config.publishableKey}'`,
    `$env:EXPO_PUBLIC_API_URL = 'http://${host}:${new URL(web.origin).port}'`,
    `$env:EXPO_PUBLIC_SITE_URL = '${web.origin}'`,
    '',
  ].join('\n'));
  await new Promise((resolve, reject) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
    web.next.once('exit', () => reject(new Error('The fixture backend stopped.')));
  });
} finally {
  web?.next.kill();
  await config.close();
}
