import assert from 'node:assert/strict';
import { test } from 'node:test';
import postgres from 'postgres';
import { csvHeader, previewQuestions } from '../lib/question-csv.ts';
import { portableFixture } from './portable-fixture.mjs';
import { stageLaunchContent } from './launch-content.mjs';

test('CSV reports physical lines after quoted commas, escaped quotes and multiline explanations', () => {
  const input = `\uFEFF${csvHeader}\r\nmath,"A ""quoted"", question",1,2,3,4,A,easy,"First step.\r\nSecond step."\r\nmath,Invalid,1,2,3,4,Z,hard,Explanation`;
  const result = previewQuestions(input);
  assert.equal(result.rows[0].draft.prompt, 'A "quoted", question');
  assert.equal(result.rows[0].draft.explanation, 'First step.\nSecond step.');
  assert.deepEqual(result.issues.map(({ line }) => line), [4]);
});

test('stages both 20-question launch mocks and their bank without publishing', async () => {
  const fixture = await portableFixture();
  const admin = postgres(fixture.adminDb, { max: 1 });
  const runtime = postgres(fixture.runtimeDb, { max: 1 });
  try {
    await stageLaunchContent(runtime, fixture.accounts.editor.id);
    const questions = await admin`
      select topic, count(*)::int from prep.question_revisions where status = 'in_review' group by topic order by topic
    `;
    assert.deepEqual(questions.map(({ topic, count }) => [topic, count]), [['english', 14], ['math', 14], ['reasoning', 12]]);
    const mocks = await admin`
      select r.status, count(*)::int as count from prep.mock_revisions r
      join prep.mock_revision_questions q on q.mock_revision_id = r.id group by r.id
    `;
    assert.deepEqual(mocks.map(({ status, count }) => [status, count]), [['in_review', 20], ['in_review', 20]]);
    assert.equal((await runtime`select * from prep.published_mock_revisions`).length, 0);
    await assert.rejects(stageLaunchContent(runtime, fixture.accounts.editor.id), /already staged/);
  } finally {
    await Promise.all([admin.end(), runtime.end()]);
    await fixture.close();
  }
});
