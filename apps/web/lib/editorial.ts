import {
  editorialTransitions, isChoice, isTopic,
  type AnswerKey, type EditorialStatus, type MockSummary,
} from '@bangla-mock-prep/domain';
import { withActor } from './db';
import { HttpError, isId } from './http';
import { isDifficulty, previewQuestions, type Difficulty, type QuestionDraft } from './question-csv';
import type postgres from 'postgres';

export type StaffRole = 'editor' | 'reviewer';
type RevisionDetails = { id: string; editToken: string; reviewNote: string | null; publisher: string | null; publishedAt: string | null };
type Stage = { status: EditorialStatus; revision: number; editable: boolean; revisable: boolean } & RevisionDetails;
export type StaffQuestion = AnswerKey & Stage & { difficulty: Difficulty };
export type StaffMock = Pick<MockSummary, 'id' | 'title' | 'minutes'> & Stage & { questionIds: string[] };
export const questionPageSize = 12;
type QuestionFilters = { search: string; topic: string; status: string; page: number };
type SelectableQuestion = Pick<StaffQuestion, 'id' | 'topic' | 'prompt' | 'options' | 'revision' | 'status'>;

export async function currentStaffRole(userId: string) {
  return withActor(userId, async (tx) => {
    const [result] = await tx<{ role: StaffRole | null }[]>`select prep.staff_role() as role`;
    return result.role;
  });
}

export async function editorialContent(userId: string, { search, topic, status, page }: QuestionFilters) {
  return withActor(userId, async (tx) => {
    const [bank] = await tx<{ questions: StaffQuestion[]; total: number; page: number }[]>`
      with matched as materialized (
        select q.*, d.difficulty, d.edit_token as "editToken", d.review_note as "reviewNote",
          d.publisher, d.published_at::text as "publishedAt", d.updated_at
        from prep.staff_questions() q
        join prep.staff_revision_details() d on d.kind = 'question' and d.id = q.id
        join public.topics t on t.id = q.topic
        where (${topic} = '' or q.topic = ${topic}) and (${status} = '' or q.status = ${status})
          and strpos(lower(concat_ws(' ', q.prompt, q.topic, t.name, q.status, d.difficulty,
            case q.status when 'draft' then 'খসড়া' when 'in_review' then 'যাচাই চলছে'
              when 'reviewed' then 'যাচাই হয়েছে' else 'প্রকাশিত' end,
            case d.difficulty when 'easy' then 'সহজ' when 'medium' then 'মাঝারি' else 'কঠিন' end
          )), lower(${search})) > 0
      ), counts as (select count(*)::int as total from matched),
      bounds as (select total, least(${page}::int, greatest(1, ceil(total::numeric / ${questionPageSize})::int)) as page from counts)
      select total, page, coalesce((
        select jsonb_agg(to_jsonb(r) - 'updated_at' order by r.updated_at desc, r.id)
        from (select * from matched order by updated_at desc, id
          limit ${questionPageSize} offset ((bounds.page - 1) * ${questionPageSize})) r
      ), '[]'::jsonb) as questions from bounds
    `;
    const selectable = await tx<SelectableQuestion[]>`
      select id, topic, prompt, options, revision, status from prep.staff_questions()
    `;
    const mocks = await tx<StaffMock[]>`
      select m.id, title, minutes, question_ids as "questionIds", status, revision, editable, revisable,
        d.edit_token as "editToken", d.review_note as "reviewNote", d.publisher,
        d.published_at::text as "publishedAt"
      from prep.staff_mocks() m join prep.staff_revision_details() d on d.kind = 'mock' and d.id = m.id
      order by d.updated_at desc, m.id
    `;
    const topics = await tx<{ id: string; name: string }[]>`select id, name from public.topics order by sort_order`;
    return { ...bank, selectable, mocks, topics };
  });
}

function revisionToken(form: FormData, id: string | null) {
  if (!id) return null;
  const token = form.get('editToken');
  if (!isId(token)) throw new HttpError(409, 'সংস্করণটি আবার খুলে চেষ্টা করুন।');
  return token;
}

export async function writeQuestion(tx: postgres.TransactionSql, draft: QuestionDraft, id: string | null = null, token: string | null = null) {
  const [saved] = await tx<{ id: string }[]>`
    select prep.write_question(${id}, ${token}, ${draft.topic}, ${draft.prompt},
      ${tx.array(draft.options)}, ${draft.correct}::smallint, ${draft.explanation}, ${draft.difficulty}) as id
  `;
  return saved.id;
}

function field(form: FormData, key: string, max: number) {
  const raw = form.get(key);
  if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > max) {
    throw new HttpError(400, 'সব ঘর পূরণ করুন এবং লেখার দৈর্ঘ্য যাচাই করুন।');
  }
  return raw.trim();
}

function revisionId(form: FormData) {
  const id = form.get('id');
  if (id === null) return null;
  if (!isId(id)) throw new HttpError(400, 'সংস্করণটি পাওয়া যায়নি।');
  return id;
}

export async function saveQuestion(userId: string, form: FormData) {
  const id = revisionId(form);
  const topic = form.get('topic');
  const correctValue = form.get('correct');
  const correct = typeof correctValue === 'string' && /^[0-3]$/.test(correctValue) ? Number(correctValue) : null;
  const prompt = field(form, 'prompt', 700);
  const explanation = field(form, 'explanation', 1400);
  const options: QuestionDraft['options'] = [field(form, 'option0', 250), field(form, 'option1', 250), field(form, 'option2', 250), field(form, 'option3', 250)];
  const difficulty = form.get('difficulty');
  if (!isTopic(topic) || !isChoice(correct) || !isDifficulty(difficulty) || new Set(options).size !== 4) {
    throw new HttpError(400, 'বিষয়, চারটি ভিন্ন উত্তর ও সঠিক উত্তর বেছে নিন।');
  }
  await withActor(userId, async (tx) => {
    await writeQuestion(tx, { topic, prompt, options, correct, explanation, difficulty }, id, revisionToken(form, id));
  });
}

export async function saveMock(userId: string, form: FormData) {
  const id = revisionId(form);
  const title = field(form, 'title', 140);
  const minutes = Number(form.get('minutes'));
  const questionIds = form.getAll('questions');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180 || !questionIds.length ||
      questionIds.length > 100 || !questionIds.every(isId) || new Set(questionIds).size !== questionIds.length) {
    throw new HttpError(400, '১–১৮০ মিনিট সময় এবং ১–১০০টি প্রশ্ন বেছে নিন।');
  }
  await withActor(userId, async (tx) => {
    await tx`select prep.write_mock(${id}, ${revisionToken(form, id)}, ${title}, ${minutes}, ${tx.array(questionIds)}::uuid[])`;
  });
}

function target(form: FormData) {
  const kind = form.get('kind');
  const id = revisionId(form);
  if (!id || (kind !== 'question' && kind !== 'mock')) throw new HttpError(400, 'সংস্করণটি পাওয়া যায়নি।');
  return { kind, id };
}

export async function moveContent(userId: string, form: FormData) {
  const { kind, id } = target(form);
  const action = form.get('action');
  if (typeof action !== 'string' || !Object.hasOwn(editorialTransitions, action)) {
    throw new HttpError(400, 'একটি বৈধ পদক্ষেপ বেছে নিন।');
  }
  const note = action === 'return' ? field(form, 'note', 1000) : null;
  await withActor(userId, async (tx) => {
    await tx`select prep.transition_revision(${kind}, ${id}, ${revisionToken(form, id)}, ${action}, ${note})`;
  });
}

export async function reviseContent(userId: string, form: FormData) {
  const { kind, id } = target(form);
  await withActor(userId, async (tx) => {
    await tx`select prep.create_correction(${kind}, ${id})`;
  });
}

export async function importQuestions(userId: string, source: string) {
  const { rows, issues } = previewQuestions(source);
  if (issues.length) return { issues };
  await withActor(userId, async (tx) => {
    for (const { draft } of rows) await writeQuestion(tx, draft);
  });
  return { issues: [], imported: rows.length };
}
