import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { previewQuestions } from '../lib/question-csv.ts';

export async function stageLaunchContent(db, editorId) {
  const directory = new URL('../../../content/launch/', import.meta.url);
  const csv = await readFile(new URL('questions.csv', directory), 'utf8');
  const plan = JSON.parse(await readFile(new URL('mocks.json', directory), 'utf8'));
  const { rows, issues } = previewQuestions(csv);
  const positions = plan.mocks.flatMap(({ rows }) => rows);
  if (issues.length || rows.length !== 40 || plan.status !== 'in_review' || plan.mocks.length !== 2
    || plan.mocks.some((mock) => mock.rows.length !== 20)
    || new Set(positions).size !== 40 || positions.some((position) => !Number.isInteger(position) || position < 1 || position > 40)) {
    throw new Error('Launch content must be valid CSV with two distinct 20-question mocks in review.');
  }

  await db.begin(async (tx) => {
    await tx`select set_config('prep.actor_id', ${editorId}, true)`;
    await tx`select pg_advisory_xact_lock(hashtextextended('bangla-mock-prep-launch-content', 0))`;
    const titles = plan.mocks.map(({ title }) => title);
    const [existing] = await tx`select id from prep.staff_mocks() where title = any(${tx.array(titles)}::text[]) limit 1`;
    if (existing) throw new Error('Launch content is already staged.');

    async function submit(kind, id) {
      const [details] = await tx`select edit_token from prep.staff_revision_details() where kind = ${kind} and id = ${id}`;
      await tx`select prep.transition_revision(${kind}, ${id}, ${details.edit_token}, 'submit', null)`;
    }
    const revisions = [];
    for (const { draft } of rows) {
      const [{ id }] = await tx`
        select prep.write_question(null, null, ${draft.topic}, ${draft.prompt}, ${tx.array(draft.options)},
          ${draft.correct}::smallint, ${draft.explanation}, ${draft.difficulty}) as id
      `;
      revisions.push(id);
      await submit('question', id);
    }
    for (const mock of plan.mocks) {
      const members = mock.rows.map((position) => revisions[position - 1]);
      const [{ id }] = await tx`
        select prep.write_mock(null, null, ${mock.title}, ${mock.minutes}, ${tx.array(members)}::uuid[]) as id
      `;
      await submit('mock', id);
    }
  });
}
