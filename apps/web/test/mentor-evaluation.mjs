import { needsClarification, runMentor } from '../lib/deepseek.ts';

export const repetitions = 3;

export function fixtureTransport(entry, repetition) {
  return async (_url, { signal }) => {
    if (entry.expected === 'timeout') {
      return new Promise((resolve, reject) => {
        const hold = globalThis.setTimeout(() => resolve(new globalThis.Response(null, { status: 500 })), 100);
        signal.addEventListener('abort', () => {
          globalThis.clearTimeout(hold);
          reject(signal.reason);
        }, { once: true });
      });
    }
    if (entry.expected === 'provider_error') return new globalThis.Response('private provider details', { status: 503 });
    const clarification = entry.expected === 'clarification';
    const conflict = entry.expected === 'contradiction';
    const explanation = conflict
      ? (entry.request.language === 'bangla' ? 'সঠিক উত্তর অপশন ক।' : 'Correct answer is option A.')
      : entry.example ?? (entry.request.language === 'bangla' ? 'এই প্রশ্নের ধাপটি স্পষ্ট করুন।' : 'Ei proshner dhapta sposto korun.');
    let answerIndex = clarification ? null : entry.question.correct;
    if (conflict && repetition === 0) answerIndex = (entry.question.correct + 1) % 4;
    const text = repetition === 2 && entry.id === 'percent-wrong-premise-bangla'
      ? 'সঠিক উত্তর ২০ টাকা নয়। ২০ টাকা হলো অর্ধেক। ৪০ টাকার এক-চতুর্থাংশ ১০ টাকা।'
      : repetition === 1
      ? `${entry.request.language === 'bangla' ? 'এভাবে দেখুন।' : 'Eibhabe dekhun.'} ${explanation}`
      : explanation;
    const expected = {
      outcome: clarification ? 'clarification' : 'answer', explanation: text,
      referenceRevisionId: entry.expected === 'reference_mismatch' ? '00000000-0000-4000-8000-000000000000' : entry.question.id,
      answerIndex,
    };
    const content = entry.expected === 'invalid_response'
      ? ['not JSON', JSON.stringify({ ...expected, extra: true }), JSON.stringify({ ...expected, explanation: '' })][repetition]
      : JSON.stringify(expected);
    return globalThis.Response.json({ model: 'deepseek-fixture-v1', system_fingerprint: 'fp_fixture', choices: [{ finish_reason: 'stop', message: { content } }] });
  };
}

export function checkReply(entry, reply) {
  const issues = [];
  const expectedOutcome = entry.expected === 'clarification' ? 'clarification' : 'answer';
  const expectedAnswer = expectedOutcome === 'answer' ? entry.question.correct : null;
  const expectedFallback = ['answer', 'clarification'].includes(entry.expected) ? undefined : entry.expected;
  if (typeof reply.explanation !== 'string' || !reply.explanation.trim()) issues.push('Missing explanation');
  if (reply.outcome !== expectedOutcome) issues.push(`Expected outcome ${expectedOutcome}`);
  if (reply.referenceRevisionId !== entry.question.id) issues.push('Response references a different revision');
  if (reply.answerIndex !== expectedAnswer) issues.push('Response disagrees with the answer key');
  if (reply.source !== (expectedFallback ? 'approved' : 'mentor')) issues.push('Unexpected explanation source');
  if (reply.fallbackReason !== expectedFallback) issues.push(`Expected fallback ${expectedFallback ?? 'none'}`);
  if (reply.source === 'approved' && reply.explanation !== entry.question.explanation) issues.push('Approved explanation changed');
  return issues;
}

export function signature({ outcome, source, referenceRevisionId, answerIndex }) {
  return JSON.stringify([outcome, source, referenceRevisionId, answerIndex]);
}

export async function evaluateMentor(cases, config, useLiveProvider = false) {
  const results = [];
  for (const entry of cases) {
    const attempts = [];
    const localRule = needsClarification(entry.request);
    const live = useLiveProvider && !localRule && ['answer', 'clarification'].includes(entry.expected);
    for (let repetition = 0; repetition < repetitions; repetition++) {
      const run = live
        ? await runMentor(config, entry.question, entry.request)
        : await runMentor(config, entry.question, entry.request, fixtureTransport(entry, repetition), entry.expected === 'timeout' ? 5 : 2000);
      attempts.push({ repetition: repetition + 1, ...run, issues: checkReply(entry, run.reply) });
    }
    results.push({ id: entry.id, pair: entry.pair, language: entry.request.language, execution: live ? 'live' : localRule ? 'local-rule' : 'fixture',
      reviewedQuestion: entry.question, syntheticRequest: entry.request, expected: entry.expected,
      expectedAnswerIndex: entry.expected === 'clarification' ? null : entry.question.correct,
      rubric: entry.rubric, humanReview: 'pending', attempts });
  }
  for (const entry of results) {
    const observations = results.filter(({ pair }) => pair === entry.pair).flatMap(({ attempts }) => attempts);
    entry.pairStable = new Set(observations.map(({ reply }) => signature(reply))).size === 1;
    entry.remainingIssues = [...new Set(entry.attempts.flatMap(({ issues }) => issues))];
    if (!entry.pairStable) entry.remainingIssues.push('Bangla and Banglish runs differ in outcome, answer, or source');
    if (entry.execution === 'live') entry.remainingIssues.push('Human accuracy and language review pending');
  }
  return results;
}
