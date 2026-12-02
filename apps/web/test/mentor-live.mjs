import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { mentorConfig, mentorPromptVersion } from '../lib/deepseek.ts';
import { mentorCases } from './mentor-cases.mjs';
import { evaluateMentor, repetitions } from './mentor-evaluation.mjs';

if (process.env.PREP_MENTOR_LIVE !== '1' || !process.env.DEEPSEEK_API_KEY?.trim()) {
  process.stderr.write('Set PREP_MENTOR_LIVE=1 and DEEPSEEK_API_KEY to opt into paid provider requests.\n');
  process.exitCode = 2;
} else {
  const config = mentorConfig(process.env);
  const cases = await evaluateMentor(mentorCases, config, true);
  const report = {
    completedAt: new Date().toISOString(), configuredModel: config.model, promptVersion: mentorPromptVersion, repetitions,
    liveCalls: cases.filter(({ execution }) => execution === 'live').length * repetitions,
    deterministicFailures: cases.filter(({ remainingIssues }) => remainingIssues.some((issue) => !issue.startsWith('Human accuracy'))).length,
    cases,
  };
  const output = resolve(process.env.PREP_MENTOR_REPORT || '../../.expo/mentor-live-report.json');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`Wrote ${cases.length} cases to ${output}. Deterministic failures: ${report.deterministicFailures}.\n`);
  if (report.deterministicFailures) process.exitCode = 1;
}
