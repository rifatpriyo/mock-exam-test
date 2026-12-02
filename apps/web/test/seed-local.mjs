import process from 'node:process';
import { seedLocal } from './local-fixtures.mjs';

try {
  const accounts = await seedLocal();
  process.stdout.write(`Ready: ${Object.values(accounts).map(({ email }) => email).join(', ')}\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
