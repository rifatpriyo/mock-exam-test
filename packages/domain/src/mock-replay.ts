import type { AnswerOperation, AnswerReceipt, Attempt, Choice, MockReplay } from './index.ts';

export function emptyMockReplay(): MockReplay {
  return { operations: [], unscored: {} };
}

export function pendingChoice(replay: MockReplay, questionId: string) {
  for (let index = replay.operations.length - 1; index >= 0; index--) {
    const operation = replay.operations[index];
    if (operation.questionId === questionId) return operation;
  }
}

export function queueMockChoice(replay: MockReplay, attempt: Attempt, id: string, questionId: string, choice: Choice): MockReplay {
  const pending = pendingChoice(replay, questionId);
  const operation: AnswerOperation = {
    id, questionId, choice,
    expectedVersion: pending?.id ?? attempt.answerVersions?.[questionId] ?? null,
  };
  return { ...replay, operations: [...replay.operations, operation] };
}

export function acknowledgeMockChoice(replay: MockReplay, operation: AnswerOperation, receipt: AnswerReceipt): MockReplay {
  if (replay.operations[0]?.id !== operation.id) throw new Error('Answer acknowledgement is out of order.');
  const unscored = { ...replay.unscored };
  if (receipt.outcome === 'accepted') {
    delete unscored[operation.questionId];
  } else {
    unscored[operation.questionId] = { choice: operation.choice, reason: receipt.outcome };
  }
  return { ...replay, operations: replay.operations.slice(1), unscored };
}
