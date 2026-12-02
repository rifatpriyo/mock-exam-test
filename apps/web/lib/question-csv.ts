import { isTopic, type AnswerKey } from '@bangla-mock-prep/domain';

export const difficulties = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof difficulties)[number];
export function isDifficulty(value: unknown): value is Difficulty {
  return difficulties.some((difficulty) => difficulty === value);
}

export type QuestionDraft = Omit<AnswerKey, 'id'> & { difficulty: Difficulty };
export const csvHeader = 'topic,prompt,option_a,option_b,option_c,option_d,correct,difficulty,explanation';
export const maxCsvBytes = 256_000;

type Row = { line: number; fields: string[] };
type Issue = { line: number; message: string };

function readRows(input: string) {
  const records: Row[] = [];
  const issues: Issue[] = [];
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let fields: string[] = [];
  let value = '';
  let line = 1;
  let start = 1;
  let quoted = false;
  let closed = false;

  function finishField() {
    fields.push(value.trim());
    value = '';
    closed = false;
  }
  function finishRow() {
    finishField();
    if (fields.some(Boolean) || fields.length > 1) records.push({ line: start, fields });
    fields = [];
  }
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else value += char;
    } else if (char === ',') {
      finishField();
    } else if (char === '\n') {
      finishRow();
      start = line + 1;
    } else if (char === '"' && !value && !closed) {
      quoted = true;
    } else if (char === '"' || closed) {
      if (!closed || char.trim()) issues.push({ line, message: 'CSV উদ্ধৃতি বা বিভাজক যাচাই করুন।' });
    } else {
      value += char;
    }
    if (char === '\n') line++;
    if (issues.length >= 30) break;
  }
  if (quoted) issues.push({ line: start, message: 'উদ্ধৃতি চিহ্নটি বন্ধ হয়নি।' });
  finishRow();
  return { records, issues };
}

export function previewQuestions(source: string): { rows: { line: number; draft: QuestionDraft }[]; issues: Issue[] } {
  const rows: { line: number; draft: QuestionDraft }[] = [];
  if (new TextEncoder().encode(source).length > maxCsvBytes) return { rows, issues: [{ line: 1, message: 'CSV ফাইল ২৫৬ কিলোবাইটের মধ্যে রাখুন।' }] };
  const { records, issues } = readRows(source);
  const header = records.shift();
  if (header?.fields.join(',') !== csvHeader) return { rows, issues: [...issues, { line: 1, message: 'CSV কলামের নাম ও ক্রম মিলিয়ে নিন।' }] };
  if (records.length < 1 || records.length > 200) return { rows, issues: [{ line: 1, message: 'একটি ব্যাচে ১–২০০টি প্রশ্ন দিন।' }] };
  for (const { line, fields } of records) {
    if (fields.length !== 9) { issues.push({ line, message: 'এই লাইনে ৯টি ঘর থাকতে হবে।' }); continue; }
    const [topic, prompt, a, b, c, d, answer, difficulty, explanation] = fields;
    const options: QuestionDraft['options'] = [a, b, c, d];
    const correct = ['A', 'B', 'C', 'D'].indexOf(answer.toUpperCase());
    const before = issues.length;
    if (!isTopic(topic)) issues.push({ line, message: 'বিষয় কোডটি বৈধ নয়।' });
    if (!prompt || prompt.length > 700 || !explanation || explanation.length > 1400) issues.push({ line, message: 'প্রশ্ন বা ব্যাখ্যার দৈর্ঘ্য যাচাই করুন।' });
    if (fields.some((value) => value.includes('\0'))) issues.push({ line, message: 'এই লাইনে অবৈধ অক্ষর রয়েছে।' });
    if (options.some((option) => !option || option.length > 250) || new Set(options).size !== 4) issues.push({ line, message: 'চারটি ভিন্ন উত্তর দিন।' });
    if (correct === -1) issues.push({ line, message: 'সঠিক উত্তরে A, B, C বা D দিন।' });
    if (!isDifficulty(difficulty)) issues.push({ line, message: 'কঠিনতার মান easy, medium বা hard দিন।' });
    if (issues.length === before && isTopic(topic) && isDifficulty(difficulty)) {
      rows.push({ line, draft: { topic, prompt, options, correct: correct as QuestionDraft['correct'], difficulty, explanation } });
    }
  }
  return { rows, issues };
}
