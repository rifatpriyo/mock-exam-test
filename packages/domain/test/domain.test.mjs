import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { editorialTransitions, gradeAttempt, sampleQuestions, secondsRemaining, summarizeProgress, toQuestion } from '../src/index.ts';

test('unanswered and wrong questions appear in review and index zero scores correctly', () => {
  const [first, second, third] = sampleQuestions;
  const { correct, total, unanswered, mistakes, byTopic } = gradeAttempt([first, second, third], {
    [first.id]: 0,
    [third.id]: 0,
  });
  assert.deepEqual({ correct, total, unanswered }, { correct: 1, total: 3, unanswered: 1 });
  assert.deepEqual(mistakes.map((question) => question.selected), [0, null]);
  assert.deepEqual(byTopic, { bangla: { total: 2, correct: 0 }, math: { total: 1, correct: 1 } });
});

test('public questions omit keys and explanations', () => {
  assert.deepEqual(Object.keys(toQuestion(sampleQuestions[0])), ['id', 'topic', 'prompt', 'options']);
});

test('a restored deadline is rounded up and never negative', () => {
  assert.equal(secondsRemaining(3000, 2001), 1);
  assert.equal(secondsRemaining(3000, 3000), 0);
  assert.equal(secondsRemaining(3000, 4000), 0);
});

test('progress weights attempts by questions and aggregates across topics', () => {
  const first = gradeAttempt(sampleQuestions.slice(0, 1), { [sampleQuestions[0].id]: 1 });
  const second = gradeAttempt(sampleQuestions.slice(1, 4), {});
  const mock = { id: 'mock-1', title: 'মক', kind: 'mock', completedAt: 100 };
  const practice = { ...mock, id: 'practice-1', kind: 'practice' };
  assert.deepEqual(summarizeProgress([{ ...practice, ...first }, { ...mock, ...second }]), {
    attempts: 2,
    total: 4,
    correct: 1,
    accuracy: 25,
    byTopic: { bangla: { total: 2, correct: 1 }, math: { total: 2, correct: 0 } },
  });
  assert.equal(summarizeProgress([]).accuracy, 0);
});

test('publishing requires reviewed content and returning sends it back to draft', () => {
  assert.deepEqual(editorialTransitions.publish, { from: 'reviewed', to: 'published' });
  assert.deepEqual(editorialTransitions.return, { from: 'in_review', to: 'draft' });
});
