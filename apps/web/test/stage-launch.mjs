import process from 'node:process';
import postgres from 'postgres';
import { fixtureAccounts, localConfig } from './local-fixtures.mjs';
import { stageLaunchContent } from './launch-content.mjs';

try {
  const config = localConfig();
  const admin = postgres(config.adminDb, { max: 1 });
  const runtime = postgres(config.runtimeDb, { max: 1 });
  try {
    const [editor] = await admin`select id from auth.users where email = ${fixtureAccounts.editor.email}`;
    if (!editor) throw new Error('Run npm run db:seed first.');
    await stageLaunchContent(runtime, editor.id);
    process.stdout.write('Staged 40 questions and two 20-question mocks in review.\n');
  } finally {
    await Promise.all([admin.end(), runtime.end()]);
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
