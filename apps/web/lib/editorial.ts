import {
  editorialTransitions, isChoice, isTopic,
  type AnswerKey, type EditorialAction, type EditorialStatus, type MockSummary,
} from '@bangla-mock-prep/domain';
import { database } from './db';
import { HttpError, isId } from './http';

export type StaffQuestion = AnswerKey & { status: EditorialStatus };
export type StaffMock = Pick<MockSummary, 'id' | 'title' | 'minutes'> & { questionIds: string[]; status: EditorialStatus };

export async function editorialContent() {
  const sql = database();
  const [questions, mocks] = await Promise.all([
    sql<StaffQuestion[]>`select id, topic, prompt, options, correct, explanation, status from prep.questions order by updated_at desc`,
    sql<StaffMock[]>`select id, title, minutes, question_ids as "questionIds", status from prep.mocks order by updated_at desc`,
  ]);
  return { questions, mocks };
}

function field(form: FormData, key: string, max: number) {
  const raw = form.get(key);
  if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > max) {
    throw new HttpError(400, 'সব ঘর পূরণ করুন এবং লেখার দৈর্ঘ্য যাচাই করুন।');
  }
  return raw.trim();
}

export async function saveQuestion(userId: string, form: FormData) {
  const sql = database();
  const id = form.get('id');
  const topic = form.get('topic');
  const correctValue = form.get('correct');
  const correct = typeof correctValue === 'string' && /^[0-3]$/.test(correctValue) ? Number(correctValue) : null;
  const prompt = field(form, 'prompt', 700);
  const explanation = field(form, 'explanation', 1400);
  const options = [0, 1, 2, 3].map((index) => field(form, `option${index}`, 250));
  if (!isTopic(topic) || !isChoice(correct) || new Set(options).size !== 4) {
    throw new HttpError(400, 'বিষয়, চারটি ভিন্ন উত্তর ও সঠিক উত্তর বেছে নিন।');
  }
  if (isId(id)) {
    const rows = await sql`
      update prep.questions set topic = ${topic}, prompt = ${prompt}, explanation = ${explanation},
        options = ${sql.array(options)}, correct = ${correct}, updated_by = ${userId}, updated_at = now()
      where id = ${id} and status = 'draft' returning id
    `;
    if (!rows.length) throw new HttpError(409, 'শুধু খসড়া সম্পাদনা করা যায়।');
    return;
  }
  if (id) throw new HttpError(400, 'প্রশ্নটি পাওয়া যায়নি।');
  await sql`
    insert into prep.questions (topic, prompt, options, correct, explanation, created_by, updated_by)
    values (${topic}, ${prompt}, ${sql.array(options)}, ${correct}, ${explanation}, ${userId}, ${userId})
  `;
}

export async function saveMock(userId: string, form: FormData) {
  const sql = database();
  const id = form.get('id');
  const title = field(form, 'title', 140);
  const minutes = Number(form.get('minutes'));
  const questionIds = form.getAll('questions');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180 || !questionIds.length ||
      questionIds.length > 100 || !questionIds.every(isId) || new Set(questionIds).size !== questionIds.length) {
    throw new HttpError(400, '১–১৮০ মিনিট সময় এবং ১–১০০টি প্রশ্ন বেছে নিন।');
  }
  await sql.begin(async (tx) => {
    const [published] = await tx<{ count: number }[]>`
      select count(*)::int as count from prep.questions
      where id = any(${tx.array(questionIds)}::uuid[]) and status = 'published'
    `;
    if (published.count !== questionIds.length) throw new HttpError(400, 'প্রকাশিত প্রশ্ন বেছে নিন।');
    if (isId(id)) {
      const rows = await tx`
        update prep.mocks set title = ${title}, minutes = ${minutes},
          question_ids = ${tx.array(questionIds)}::uuid[], updated_by = ${userId}, updated_at = now()
        where id = ${id} and status = 'draft' returning id
      `;
      if (!rows.length) throw new HttpError(409, 'শুধু খসড়া সম্পাদনা করা যায়।');
      return;
    }
    if (id) throw new HttpError(400, 'মকটি পাওয়া যায়নি।');
    await tx`
      insert into prep.mocks (title, minutes, question_ids, created_by, updated_by)
      values (${title}, ${minutes}, ${tx.array(questionIds)}::uuid[], ${userId}, ${userId})
    `;
  });
}

export async function moveContent(userId: string, form: FormData) {
  const sql = database();
  const id = form.get('id');
  const kind = form.get('kind');
  const action = form.get('action');
  if (!isId(id) || (kind !== 'question' && kind !== 'mock') ||
      typeof action !== 'string' || !Object.hasOwn(editorialTransitions, action)) {
    throw new HttpError(400, 'একটি বৈধ পদক্ষেপ বেছে নিন।');
  }
  const { from, to } = editorialTransitions[action as EditorialAction];
  const table = kind === 'question' ? 'questions' : 'mocks';
  const rows = await sql`
    update prep.${sql(table)} set status = ${to}, updated_by = ${userId}, updated_at = now(),
      published_at = case when ${to} = 'published' then now() else null end
    where id = ${id} and status = ${from} returning id
  `;
  if (!rows.length) throw new HttpError(409, 'অবস্থা বদলেছে। তালিকা থেকে আবার চেষ্টা করুন।');
}
