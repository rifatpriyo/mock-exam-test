export const topics = [
  { id: 'bangla', name: 'বাংলা', description: 'বানান ও ভাষার ব্যবহার' },
  { id: 'math', name: 'গণিত', description: 'শতকরা, অনুপাত ও গড়' },
  { id: 'english', name: 'ইংরেজি', description: 'ব্যাকরণ ও শব্দভান্ডার' },
  { id: 'reasoning', name: 'বিশ্লেষণী দক্ষতা', description: 'যুক্তি, ধারা ও সমস্যা সমাধান' },
] as const;

export type TopicId = (typeof topics)[number]['id'];
export type Choice = 0 | 1 | 2 | 3;
export type MentorLanguage = 'bangla' | 'banglish';
export const mentorMessageLimit = 360;
export type MentorRequest = { language: MentorLanguage; message?: string; previousMessage?: string };
export type MentorFallback = 'unconfigured' | 'rate_limit' | 'timeout' | 'provider_error' | 'invalid_response' | 'reference_mismatch' | 'contradiction';
export type MentorReply =
  | { outcome: 'answer'; explanation: string; referenceRevisionId: string; answerIndex: Choice; source: 'mentor' | 'approved'; fallbackReason?: MentorFallback }
  | { outcome: 'clarification'; explanation: string; referenceRevisionId: string; answerIndex: null; source: 'mentor' };
export type Answers = Partial<Record<string, Choice>>;
export type AnswerVersions = Partial<Record<string, string>>;
export type AnswerOperation = { id: string; questionId: string; choice: Choice; expectedVersion: string | null };
export type AnswerOutcome = 'accepted' | 'stale' | 'late' | 'closed';
export type UnscoredChoice = { choice: Choice; reason: Exclude<AnswerOutcome, 'accepted'> };
export type MockReplay = {
  operations: AnswerOperation[];
  unscored: Partial<Record<string, UnscoredChoice>>;
  submitRequested?: true;
};
export type Question = {
  id: string;
  topic: TopicId;
  prompt: string;
  options: [string, string, string, string];
};
export type AnswerKey = Question & { correct: Choice; explanation: string };
export type AttemptKind = 'practice' | 'mock';
export type AttemptSource = { kind: 'practice'; topic: TopicId } | { kind: 'mock'; mockId: string } | { kind: 'retry'; attemptId: string };
export type MockSummary = { id: string; title: string; minutes: number; questionCount: number };
export type Catalog = {
  topics: Record<TopicId, number>;
  mocks: MockSummary[];
  activeAttemptId: string | null;
  activeAttemptKind?: AttemptKind | null;
};
export type Attempt = {
  id: string;
  title: string;
  kind: AttemptKind;
  questions: Question[];
  answers: Answers;
  deadline: number | null;
  serverTime: number;
  completedAt: number | null;
  mockRevisionId?: string | null;
  answerVersions?: AnswerVersions;
};
export type AnswerReceipt = { attempt: Attempt; outcome: AnswerOutcome };
export type ReviewedQuestion = AnswerKey & { selected: Choice | null };
type TopicScore = { total: number; answered?: number; correct: number };
export type Result = {
  id: string;
  title: string;
  kind: AttemptKind;
  completedAt: number;
  total: number;
  correct: number;
  unanswered: number;
  byTopic: Partial<Record<TopicId, TopicScore>>;
};
export type Review = Result & { mistakes: ReviewedQuestion[]; questions?: ReviewedQuestion[] };

export function isTopic(value: unknown): value is TopicId {
  return topics.some((topic) => topic.id === value);
}

export function isChoice(value: unknown): value is Choice {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export function toQuestion({ id, topic, prompt, options }: Question): Question {
  return { id, topic, prompt, options };
}

export function isRecoveryCode(value: string) {
  return /^\d{6,10}$/.test(value);
}

export function isNewPassword(value: string) {
  const characters = [...value];
  const bytes = characters.reduce((length, character) => {
    const code = character.codePointAt(0)!;
    return length + (code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4);
  }, 0);
  return characters.length >= 8 && bytes <= 72;
}

export function secondsRemaining(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function gradeAttempt(questions: AnswerKey[], answers: Answers) {
  const mistakes: ReviewedQuestion[] = [];
  const reviewed: ReviewedQuestion[] = [];
  const byTopic: Partial<Record<TopicId, Required<TopicScore>>> = {};
  let correct = 0;
  let unanswered = 0;

  for (const question of questions) {
    const answer = answers[question.id];
    const selected = isChoice(answer) ? answer : null;
    const item = { ...question, selected };
    reviewed.push(item);
    const topic = byTopic[question.topic] ??= { total: 0, answered: 0, correct: 0 };
    topic.total++;
    if (selected !== null) topic.answered++;
    if (selected === question.correct) {
      correct++;
      topic.correct++;
    } else {
      if (selected === null) unanswered++;
      mistakes.push(item);
    }
  }

  return { total: questions.length, correct, unanswered, byTopic, mistakes, questions: reviewed };
}

export function summarizeProgress(results: (Result | Review)[]) {
  const byTopic: Partial<Record<TopicId, Required<TopicScore>>> = {};
  let total = 0;
  let answered = 0;
  let correct = 0;

  for (const result of results) {
    total += result.total;
    answered += result.total - result.unanswered;
    correct += result.correct;
    for (const { id } of topics) {
      const counts = result.byTopic[id];
      if (!counts) continue;
      const combined = byTopic[id] ??= { total: 0, answered: 0, correct: 0 };
      combined.total += counts.total;
      // Earlier SQLite reviews have omissions in their mistake list rather than topic counts.
      const omissions = 'mistakes' in result
        ? result.mistakes.filter((item) => item.topic === id && item.selected === null).length
        : 0;
      combined.answered += counts.answered ?? counts.total - omissions;
      combined.correct += counts.correct;
    }
  }

  return { attempts: results.length, total, answered, correct, byTopic, accuracy: accuracy(correct, answered) };
}

export function weakestTopic(catalog: Catalog['topics'], byTopic: ReturnType<typeof summarizeProgress>['byTopic']) {
  return topics
    .filter(({ id }) => {
      const counts = byTopic[id];
      return catalog[id] > 0 && counts && counts.correct < counts.answered;
    })
    .sort((a, b) => {
      const left = byTopic[a.id]!;
      const right = byTopic[b.id]!;
      return left.correct / left.answered - right.correct / right.answered || right.answered - left.answered;
    })[0];
}
export function accuracy(correct: number, total: number): number {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}

export type EditorialStatus = 'draft' | 'in_review' | 'reviewed' | 'published';
export type EditorialAction = 'submit' | 'return' | 'approve' | 'publish';
export const editorialTransitions = {
  submit: { from: 'draft', to: 'in_review' },
  return: { from: 'in_review', to: 'draft' },
  approve: { from: 'in_review', to: 'reviewed' },
  publish: { from: 'reviewed', to: 'published' },
} as const satisfies Record<EditorialAction, { from: EditorialStatus; to: EditorialStatus }>;

export const sampleQuestions: AnswerKey[] = [
  {
    id: 'sample-bangla-1',
    topic: 'bangla',
    prompt: '“যিনি মাটির পাত্র তৈরি করেন” এর এক কথায় প্রকাশ কোনটি?',
    options: ['তাঁতি', 'কুমোর', 'কামার', 'মুচি'],
    correct: 1,
    explanation: 'মাটির পাত্র যিনি তৈরি করেন, তাঁকে কুমোর বলা হয়। তাঁতি কাপড় বোনেন, আর কামার ধাতুর কাজ করেন।',
  },
  {
    id: 'sample-bangla-2',
    topic: 'bangla',
    prompt: '“পরীক্ষার আগে নির্দেশনাগুলো ভালো করে পড়ো।” বাক্যে “আগে” কী বোঝায়?',
    options: ['কারণ', 'স্থান', 'সময়', 'পরিমাণ'],
    correct: 2,
    explanation: '“পরীক্ষার আগে” অংশটি কখন পড়তে হবে তা জানায়। তাই “আগে” এখানে সময় বোঝায়।',
  },
  {
    id: 'sample-math-1',
    topic: 'math',
    prompt: 'একটি বইয়ের দাম ৩২০ টাকা। ১৫% ছাড়ে বইটির দাম কত?',
    options: ['২৭২ টাকা', '২৮০ টাকা', '৩০৫ টাকা', '৩৬৮ টাকা'],
    correct: 0,
    explanation: 'ছাড় ৩২০ × ১৫ ÷ ১০০ = ৪৮ টাকা। তাই ছাড়ের পর দাম ৩২০ − ৪৮ = ২৭২ টাকা।',
  },
  {
    id: 'sample-math-2',
    topic: 'math',
    prompt: 'তিন দিনে নীলা ১৮, ২১ ও ২৪টি প্রশ্ন সমাধান করেছে। দিনে গড়ে কতটি প্রশ্ন সমাধান করেছে?',
    options: ['১৯টি', '২০টি', '২২টি', '২১টি'],
    correct: 3,
    explanation: 'মোট প্রশ্ন ১৮ + ২১ + ২৪ = ৬৩টি। ৩ দিন দিয়ে ভাগ করলে দৈনিক গড় ২১টি।',
  },
  {
    id: 'sample-english-1',
    topic: 'english',
    prompt: 'Choose the word that completes the sentence. Farah ___ the library every Friday.',
    options: ['visit', 'visits', 'visiting', 'have visited'],
    correct: 1,
    explanation: '“Every Friday” নিয়মিত অভ্যাস বোঝায়, তাই simple present হবে। Farah একবচন, তাই verb হবে “visits”।',
  },
  {
    id: 'sample-english-2',
    topic: 'english',
    prompt: 'Which word is closest in meaning to “brief” in “a brief meeting”?',
    options: ['Crowded', 'Formal', 'Short', 'Quiet'],
    correct: 2,
    explanation: 'এখানে “brief” মানে অল্প সময়ের। তাই “short” সবচেয়ে কাছের অর্থ বহন করে।',
  },
];

export const sampleMock: MockSummary = {
  id: 'sample-mock',
  title: 'মিশ্র মক পরীক্ষা',
  minutes: 5,
  questionCount: sampleQuestions.length,
};
