import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acknowledgeMockChoice, emptyMockReplay, pendingChoice, queueMockChoice } from '../src/mock-replay.ts';

const attempt = { answerVersions: { first: 'confirmed' } };

test('offline queue survives serialization and replays the original IDs and predecessors in order', () => {
  let replay = queueMockChoice(emptyMockReplay(), attempt, 'a', 'first', 0);
  replay = queueMockChoice(replay, attempt, 'b', 'second', 1);
  replay = queueMockChoice(replay, attempt, 'c', 'first', 2);
  const restored = JSON.parse(JSON.stringify(replay));
  assert.deepEqual(restored.operations.map(({ id, expectedVersion }) => [id, expectedVersion]), [
    ['a', 'confirmed'], ['b', null], ['c', 'a'],
  ]);
  assert.equal(pendingChoice(restored, 'first').choice, 2);
  assert.throws(() => acknowledgeMockChoice(restored, restored.operations[1], { outcome: 'accepted' }), /out of order/);
  const next = acknowledgeMockChoice(restored, restored.operations[0], { outcome: 'accepted' });
  assert.deepEqual(next.operations.map(({ id }) => id), ['b', 'c']);
  assert.equal(pendingChoice(next, 'first').choice, 2);
});

test('late choices and cross-device conflicts survive acknowledgement without changing the server answer', () => {
  let replay = queueMockChoice(emptyMockReplay(), attempt, 'local-first', 'first', 2);
  replay = queueMockChoice(replay, attempt, 'local-second', 'second', 3);
  const serverAnswers = { first: 0 };
  replay = acknowledgeMockChoice(replay, replay.operations[0], { outcome: 'stale', attempt: { answers: serverAnswers } });
  replay = acknowledgeMockChoice(replay, replay.operations[0], { outcome: 'late', attempt: { answers: serverAnswers } });
  assert.deepEqual(replay.operations, []);
  assert.deepEqual(replay.unscored, { first: { choice: 2, reason: 'stale' }, second: { choice: 3, reason: 'late' } });
  assert.deepEqual(serverAnswers, { first: 0 });
  replay = queueMockChoice(replay, { answerVersions: { first: 'other-device' } }, 'fresh', 'first', 1);
  assert.equal(replay.operations[0].expectedVersion, 'other-device');
  replay = acknowledgeMockChoice(replay, replay.operations[0], { outcome: 'accepted' });
  assert.deepEqual(replay.unscored, { second: { choice: 3, reason: 'late' } });
});
