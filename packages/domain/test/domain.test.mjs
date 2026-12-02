import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { editorialTransitions, gradeAttempt, isNewPassword, isRecoveryCode, sampleQuestions, secondsRemaining, summarizeProgress, toQuestion, weakestTopic } from '../src/index.ts';

test('unanswered and wrong questions appear in review and index zero scores correctly', () => {
  const [first, second, third] = sampleQuestions;
  const { correct, total, unanswered, mistakes, byTopic, questions } = gradeAttempt([first, second, third], {
    [first.id]: 0,
    [third.id]: 0,
  });
  assert.deepEqual({ correct, total, unanswered }, { correct: 1, total: 3, unanswered: 1 });
  assert.deepEqual(mistakes.map((question) => question.selected), [0, null]);
  assert.deepEqual(questions.map((question) => question.selected), [0, null, 0]);
  assert.deepEqual(byTopic, { bangla: { total: 2, answered: 1, correct: 0 }, math: { total: 1, answered: 1, correct: 1 } });
});

test('public questions omit keys and explanations', () => {
  assert.deepEqual(Object.keys(toQuestion(sampleQuestions[0])), ['id', 'topic', 'prompt', 'options']);
});

test('a restored deadline is rounded up and never negative', () => {
  assert.equal(secondsRemaining(3000, 2001), 1);
  assert.equal(secondsRemaining(3000, 3000), 0);
  assert.equal(secondsRemaining(3000, 4000), 0);
});

test('progress aggregates recorded answers across sessions and excludes skipped questions', () => {
  const first = gradeAttempt(sampleQuestions.slice(0, 1), { [sampleQuestions[0].id]: 1 });
  const second = gradeAttempt(sampleQuestions.slice(1, 4), { [sampleQuestions[2].id]: 1 });
  const mock = { id: 'mock-1', title: 'মক', kind: 'mock', completedAt: 100 };
  const practice = { ...mock, id: 'practice-1', kind: 'practice' };
  const summary = summarizeProgress([{ ...practice, ...first }, { ...mock, ...second }]);
  assert.deepEqual(summary, {
    attempts: 2,
    total: 4,
    correct: 1,
    answered: 2,
    accuracy: 50,
    byTopic: { bangla: { total: 2, answered: 1, correct: 1 }, math: { total: 2, answered: 1, correct: 0 } },
  });
  assert.equal(weakestTopic({ bangla: 2, math: 2, english: 2, reasoning: 0 }, summary.byTopic)?.id, 'math');
  assert.equal(weakestTopic({ bangla: 0, math: 0, english: 2, reasoning: 0 }, summary.byTopic), undefined);
  assert.equal(summarizeProgress([]).accuracy, 0);
});

test('older cached reviews recover per-topic omissions from their mistake list', () => {
  const result = gradeAttempt(sampleQuestions.slice(0, 2), { [sampleQuestions[0].id]: 1 });
  const legacy = { ...result, byTopic: { bangla: { total: 2, correct: 1 } } };
  assert.deepEqual(summarizeProgress([legacy]).byTopic, { bangla: { total: 2, answered: 1, correct: 1 } });
});

test('publishing requires reviewed content and returning sends it back to draft', () => {
  assert.deepEqual(editorialTransitions.publish, { from: 'reviewed', to: 'published' });
  assert.deepEqual(editorialTransitions.return, { from: 'in_review', to: 'draft' });
});

test('recovery validates code inputs and the UTF-8 password length', () => {
  assert.equal(isRecoveryCode('081924'), true);
  assert.equal(isRecoveryCode('81 924'), false);
  assert.equal(isNewPassword('1234567'), false);
  assert.equal(isNewPassword('আ'.repeat(24)), true);
  assert.equal(isNewPassword('আ'.repeat(25)), false);
});
